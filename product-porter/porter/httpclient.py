"""HTTP layer: rate-limited fetcher, robots cache, fake fetcher for tests.

Everything that talks to the network goes through a ``Fetcher`` so tests and
the offline demo can inject fixtures.
"""

from __future__ import annotations

import gzip
import time
import urllib.robotparser
from dataclasses import dataclass, field
from urllib.parse import urlparse, urljoin

DEFAULT_UA = "product-porter/0.1 (+https://github.com/local/product-porter)"


class FetchError(RuntimeError):
    """Network-level failure after retries."""


@dataclass
class Response:
    url: str
    status: int
    text: str = ""
    content: bytes = b""
    headers: dict = field(default_factory=dict)

    @property
    def ok(self) -> bool:
        return 200 <= self.status < 300


def _decode(content: bytes, headers: dict) -> str:
    charset = "utf-8"
    ct = headers.get("Content-Type", "") or ""
    if "charset=" in ct:
        charset = ct.split("charset=")[-1].split(";")[0].strip() or "utf-8"
    try:
        return content.decode(charset, errors="replace")
    except LookupError:
        return content.decode("utf-8", errors="replace")


class RequestsFetcher:
    """GET-only fetcher with per-host rate limiting and retry/backoff."""

    RETRY_STATUSES = {429, 500, 502, 503, 504}

    def __init__(
        self,
        rate_limit: float = 0.5,
        timeout: float = 20.0,
        max_retries: int = 3,
        user_agent: str = DEFAULT_UA,
        default_headers: dict | None = None,
        session=None,
        sleep=time.sleep,
    ):
        if session is None:
            import requests

            session = requests.Session()
        self.session = session
        self.rate_limit = rate_limit
        self.timeout = timeout
        self.max_retries = max_retries
        self.user_agent = user_agent
        self.default_headers = dict(default_headers or {})
        self._last_hit: dict[str, float] = {}
        self._sleep = sleep

    def _throttle(self, url: str) -> None:
        host = urlparse(url).netloc
        if self.rate_limit <= 0:
            return
        now = time.monotonic()
        prev = self._last_hit.get(host)
        if prev is not None:
            wait = self.rate_limit - (now - prev)
            if wait > 0:
                self._sleep(wait)
        self._last_hit[host] = time.monotonic()

    def get(self, url: str, headers: dict | None = None) -> Response:
        hdrs = {"User-Agent": self.user_agent, **self.default_headers, **(headers or {})}
        last_err: Exception | None = None
        for attempt in range(self.max_retries + 1):
            self._throttle(url)
            try:
                resp = self.session.get(url, headers=hdrs, timeout=self.timeout)
            except Exception as exc:  # network errors: retry with backoff
                last_err = exc
                if attempt < self.max_retries:
                    self._sleep(1.5 * (attempt + 1))
                    continue
                raise FetchError(f"GET {url} failed: {exc}") from exc
            if resp.status_code in self.RETRY_STATUSES and attempt < self.max_retries:
                retry_after = resp.headers.get("Retry-After")
                try:
                    delay = float(retry_after) if retry_after else 1.5 * (attempt + 1)
                except ValueError:
                    delay = 1.5 * (attempt + 1)
                self._sleep(min(delay, 30.0))
                continue
            content = resp.content or b""
            if content[:2] == b"\x1f\x8b":  # gzip
                try:
                    content = gzip.decompress(content)
                except OSError:
                    pass
            hdr = {k: v for k, v in resp.headers.items()}
            return Response(
                url=str(resp.url),
                status=resp.status_code,
                content=content,
                text=_decode(content, hdr),
                headers=hdr,
            )
        raise FetchError(f"GET {url} failed: {last_err}")


class FakeFetcher:
    """Routes URL prefixes to canned responses. Records every requested URL."""

    def __init__(self, routes: dict[str, tuple[int, bytes | str]] | None = None):
        self.routes: dict[str, tuple[int, bytes | str]] = dict(routes or {})
        self.requests: list[str] = []

    def add(self, prefix: str, body: str | bytes, status: int = 200) -> None:
        self.routes[prefix] = (status, body)

    def get(self, url: str, headers: dict | None = None) -> Response:
        self.requests.append(url)
        for prefix, (status, body) in self.routes.items():
            if url.startswith(prefix):
                content = body.encode("utf-8") if isinstance(body, str) else body
                return Response(
                    url=url,
                    status=status,
                    content=content,
                    text=_decode(content, {"Content-Type": "text/html; charset=utf-8"}),
                    headers={"Content-Type": "text/html; charset=utf-8"},
                )
        return Response(url=url, status=404, text="", content=b"")


class RobotsCache:
    """robots.txt per origin; failures are permissive (fail-open)."""

    def __init__(self, fetcher, user_agent: str = DEFAULT_UA):
        self.fetcher = fetcher
        self.user_agent = user_agent
        self._parsers: dict[str, urllib.robotparser.RobotFileParser | None] = {}

    def _parser(self, origin: str):
        if origin in self._parsers:
            return self._parsers[origin]
        rp = urllib.robotparser.RobotFileParser()
        try:
            resp = self.fetcher.get(urljoin(origin + "/", "robots.txt"))
            if resp.status >= 500:
                self._parsers[origin] = None  # fail open
                return None
            if resp.status == 404:
                rp.parse([])  # allow all
            elif resp.status != 200:
                rp.parse([])
            else:
                rp.parse(resp.text.splitlines())
        except FetchError:
            rp = None
        self._parsers[origin] = rp
        return rp

    def allowed(self, url: str) -> bool:
        origin = "{0.scheme}://{0.netloc}".format(urlparse(url))
        rp = self._parser(origin)
        if rp is None:
            return True
        try:
            return bool(rp.can_fetch(self.user_agent, url))
        except Exception:
            return True
