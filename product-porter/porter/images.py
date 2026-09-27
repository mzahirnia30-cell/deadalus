"""Image downloading with content-hash deduplication."""

from __future__ import annotations

import hashlib
import mimetypes
import re
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlparse

from .httpclient import FetchError

_EXT_BY_TYPE = {
    "image/jpeg": ".jpg",
    "image/jpg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
    "image/gif": ".gif",
    "image/avif": ".avif",
    "image/svg+xml": ".svg",
}


@dataclass
class ImageRef:
    url: str
    path: str
    sha1: str
    size: int
    deduped: bool = False  # True when bytes matched an existing file


def _ext_for(url: str, content_type: str) -> str:
    for t, ext in _EXT_BY_TYPE.items():
        if content_type.lower().startswith(t):
            return ext
    path = urlparse(url).path
    suffix = Path(path).suffix.lower()
    if suffix in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".svg"):
        return ".jpg" if suffix == ".jpeg" else suffix
    guessed, _ = mimetypes.guess_types(path)
    if guessed and guessed.startswith("image/"):
        return _EXT_BY_TYPE.get(guessed, "")
    return ".jpg"


class ImageStore:
    """Downloads images into *dir*, deduplicating identical bytes by sha1."""

    def __init__(self, directory: Path, fetcher, max_bytes: int = 15 * 1024 * 1024):
        self.dir = Path(directory)
        self.dir.mkdir(parents=True, exist_ok=True)
        self.fetcher = fetcher
        self.max_bytes = max_bytes
        self._by_hash: dict[str, str] = {}   # sha1 -> path
        self._by_url: dict[str, ImageRef] = {}
        self.downloaded = 0
        self.deduped = 0
        self.failed = 0
        # index existing files so cross-run dedupe still works
        for p in self.dir.glob("*"):
            if p.is_file():
                h = hashlib.sha1(p.read_bytes()).hexdigest()
                self._by_hash.setdefault(h, str(p))

    def ensure(self, url: str) -> ImageRef | None:
        if not url:
            return None
        if url in self._by_url:
            return self._by_url[url]
        try:
            resp = self.fetcher.get(url)
        except FetchError:
            self.failed += 1
            return None
        if not resp.ok or not resp.content:
            self.failed += 1
            return None
        content_type = resp.headers.get("Content-Type", "")
        url_ext = Path(urlparse(url).path).suffix.lower()
        url_looks_image = url_ext in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".avif", ".svg")
        if (content_type and not url_looks_image
                and not content_type.lower().startswith(
                    ("image/", "application/octet-stream", "text/plain"))):
            self.failed += 1
            return None
        if len(resp.content) > self.max_bytes:
            self.failed += 1
            return None
        sha1 = hashlib.sha1(resp.content).hexdigest()
        existing = self._by_hash.get(sha1)
        if existing:
            self.deduped += 1
            ref = ImageRef(url=url, path=existing, sha1=sha1, size=len(resp.content), deduped=True)
        else:
            ext = _ext_for(url, content_type or "")
            path = self.dir / f"{sha1}{ext}"
            path.write_bytes(resp.content)
            self._by_hash[sha1] = str(path)
            self.downloaded += 1
            ref = ImageRef(url=url, path=str(path), sha1=sha1, size=len(resp.content))
        self._by_url[url] = ref
        return ref

    def stats(self) -> dict:
        return {
            "downloaded": self.downloaded,
            "deduped": self.deduped,
            "failed": self.failed,
        }
