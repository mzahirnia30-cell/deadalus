"""Discovery: find product URLs on a source site (sitemap / listing / static)."""

from __future__ import annotations

import gzip
import re
from dataclasses import dataclass, field
from urllib.parse import urljoin, urlparse, urlunparse

from .config import SiteCfg
from .httpclient import FetchError, RobotsCache


@dataclass
class DiscoveryResult:
    urls: list[str] = field(default_factory=list)
    errors: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def summary(self) -> dict:
        return {
            "found": len(self.urls),
            "errors": len(self.errors),
            "notes": self.notes,
            "error_list": self.errors[:10],
        }


def clean_url(url: str) -> str:
    """Drop fragment and normalize (keeps query — some stores need it)."""
    parts = urlparse(url)
    return urlunparse((parts.scheme, parts.netloc, parts.path, parts.params, parts.query, ""))


def _join(base: str, href: str) -> str:
    return clean_url(urljoin(base, href.strip()))


def _matches(url: str, pattern: str) -> bool:
    if not pattern:
        return True
    return re.search(pattern, url) is not None


def _xml_locs(xml_text: str) -> tuple[list[str], bool]:
    """Return (locations, is_index) for a sitemap/urlset document."""
    locs = re.findall(r"<loc>\s*([^<]+?)\s*</loc>", xml_text, flags=re.I)
    is_index = bool(re.search(r"<sitemapindex", xml_text, flags=re.I))
    return locs, is_index


def discover_sitemap(fetcher, site: SiteCfg, robots: RobotsCache | None,
                     result: DiscoveryResult, limit: int | None = None) -> None:
    d = site.discovery
    base = site.base_url
    sitemap_url = urljoin(base + "/", d.sitemap_url.lstrip("/")) if d.sitemap_url.startswith("/") else d.sitemap_url
    seen_index: set[str] = set()
    queue = [sitemap_url]
    urls: list[str] = []

    while queue:
        sm_url = queue.pop(0)
        if sm_url in seen_index:
            continue
        seen_index.add(sm_url)
        if robots and not robots.allowed(sm_url):
            result.notes.append(f"robots disallows sitemap {sm_url}")
            continue
        try:
            resp = fetcher.get(sm_url)
        except FetchError as exc:
            result.errors.append(str(exc))
            continue
        if not resp.ok:
            result.errors.append(f"{sm_url} -> HTTP {resp.status}")
            continue
        locs, is_index = _xml_locs(resp.text)
        if is_index:
            for loc in locs[:50]:
                queue.append(_join(sm_url, loc))
            continue
        for loc in locs:
            url = _join(sm_url, loc)
            if not _matches(url, d.include) or (d.exclude and _matches(url, d.exclude)):
                continue
            urls.append(url)
            if limit and len(urls) >= limit:
                break
        if limit and len(urls) >= limit:
            break

    _push(result, urls, robots, limit, "sitemap")


_HREF_RE = re.compile(r"""href\s*=\s*["']([^"']+)["']""", flags=re.I)


def discover_listing(fetcher, site: SiteCfg, robots: RobotsCache | None,
                     result: DiscoveryResult, limit: int | None = None) -> None:
    d = site.discovery
    if not d.listing_urls:
        result.errors.append("discovery.listing_urls is empty for listing mode")
        return
    seeds = [urljoin(site.base_url + "/", u) if u.startswith("/") or "://" not in u
             else u for u in d.listing_urls]
    page_queue = list(seeds)
    seen_pages: set[str] = set()
    urls: list[str] = []

    while page_queue and len(seen_pages) < d.max_pages:
        page_url = page_queue.pop(0)
        if page_url in seen_pages:
            continue
        seen_pages.add(page_url)
        if robots and not robots.allowed(page_url):
            result.notes.append(f"robots disallows listing page {page_url}")
            continue
        try:
            resp = fetcher.get(page_url)
        except FetchError as exc:
            result.errors.append(str(exc))
            continue
        if not resp.ok:
            result.errors.append(f"{page_url} -> HTTP {resp.status}")
            continue
        hrefs = _HREF_RE.findall(resp.text)
        for href in hrefs:
            url = _join(page_url, href)
            if not _matches(url, d.include) or (d.exclude and _matches(url, d.exclude)):
                continue
            if url not in urls:
                urls.append(url)
            if limit and len(urls) >= limit:
                break
        # pagination: rel=next or configured regex
        next_href = None
        m = re.search(r'<link[^>]+rel=["\']next["\'][^>]*href=["\']([^"\']+)["\']',
                      resp.text, flags=re.I)
        if m:
            next_href = m.group(1)
        elif d.next_pattern:
            m = re.search(d.next_pattern, resp.text, flags=re.I)
            if m:
                next_href = m.group(1) if m.lastindex else m.group(0)
        if next_href:
            nxt = _join(page_url, next_href)
            if nxt not in seen_pages:
                page_queue.append(nxt)
        if limit and len(urls) >= limit:
            break

    _push(result, urls, robots, limit, "listing")


def _push(result: DiscoveryResult, urls: list[str], robots: RobotsCache | None,
          limit: int | None, source: str) -> None:
    kept: list[str] = []
    seen: set[str] = set()
    for url in urls:
        if url in seen:
            continue
        if robots and not robots.allowed(url):
            continue
        seen.add(url)
        kept.append(url)
    if limit:
        kept = kept[:limit]
    result.urls.extend(kept)
    result.notes.append(f"{source}: {len(kept)} urls")


def discover(fetcher, site: SiteCfg, robots: RobotsCache | None = None,
             limit: int | None = None) -> DiscoveryResult:
    result = DiscoveryResult()
    mode = site.discovery.mode
    if mode == "sitemap":
        discover_sitemap(fetcher, site, robots, result, limit)
    elif mode == "listing":
        discover_listing(fetcher, site, robots, result, limit)
    elif mode == "urls":
        urls = [_join(site.base_url + "/", u) if "://" not in u else clean_url(u)
                for u in site.discovery.urls]
        _push(result, urls, robots, limit, "static")
    else:
        result.errors.append(f"unknown discovery mode: {mode!r}")
    if limit:
        result.urls = result.urls[:limit]
    return result
