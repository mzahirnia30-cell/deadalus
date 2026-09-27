"""Shared test fixtures: fixture site fetcher, isolated config, agent."""

from __future__ import annotations

import json
import sys
from pathlib import Path
from urllib.parse import urlparse

import pytest

ROOT = Path(__file__).resolve().parent.parent
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from porter.agent import Agent                      # noqa: E402
from porter.config import load_config               # noqa: E402
from porter.httpclient import Response              # noqa: E402
from porter import profiles                         # noqa: E402
from porter.store import Store                      # noqa: E402

FIXTURE_SITE = Path(__file__).parent / "fixtures" / "site"

CT = {
    ".html": "text/html; charset=utf-8",
    ".xml": "application/xml; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
    ".jpg": "image/jpeg",
    ".png": "image/png",
}


class FixtureFetcher:
    """Serves the fixture site from disk; records every requested URL."""

    def __init__(self, root: Path = FIXTURE_SITE):
        self.root = root
        self.requests: list[str] = []

    def get(self, url: str, headers: dict | None = None) -> Response:
        self.requests.append(url)
        path = urlparse(url).path.lstrip("/")
        file = self.root / (path or "index.html")
        if file.is_dir():
            file = file / "index.html"
        if not file.exists() or not file.is_file():
            return Response(url=url, status=404, text="", content=b"")
        content = file.read_bytes()
        ct = CT.get(file.suffix.lower(), "application/octet-stream")
        text = (content.decode("utf-8", errors="replace")
                if file.suffix.lower() in (".html", ".xml", ".txt") else "")
        return Response(url=url, status=200, content=content, text=text,
                        headers={"Content-Type": ct})


DEMO_SELECTORS = {
    "title": "h1.p-title",
    "price": ".p-price",
    "sale_price": ".p-compare",
    "images": "img.p-img",
    "description": ".p-desc",
    "categories": ".crumbs",
    "availability": ".p-stock",
    "brand": ".p-brand",
}


def write_config(tmp_path: Path, include: str = r"p-.*\.html",
                 mode: str = "sitemap", extra: dict | None = None) -> Path:
    data = {
        "sites": {
            "demo": {
                "base_url": "http://fixture.test",
                "default_currency": "TOMAN",
                "rate_limit_seconds": 0,
                "respect_robots": True,
                "discovery": {
                    "mode": mode,
                    "sitemap_url": "/sitemap.xml",
                    "include": include,
                    "listing_urls": ["/listing.html"],
                    "next_pattern": "",
                    "max_pages": 10,
                    "max_urls": 100,
                    "urls": [],
                },
            }
        },
        "destination": {
            "base_url": "http://wc.test",
            "image_mode": "remote",
            "product_status": "draft",
            "batch_size": 20,
            "timeout_seconds": 10,
        },
        "images": {"dir": "data/images", "max_bytes": 1048576},
        "store_path": "data/porter.db",
        "reports_dir": "reports",
        "profiles_dir": "profiles",
        "llm": {"enabled": False},
    }
    if extra:
        data.update(extra)
    path = tmp_path / "config.json"
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


@pytest.fixture
def cfg(tmp_path):
    return load_config(write_config(tmp_path))


@pytest.fixture
def fetcher():
    return FixtureFetcher()


@pytest.fixture
def store(cfg):
    return Store(cfg.store_path)


@pytest.fixture
def agent(cfg, fetcher, store):
    return Agent(cfg, fetcher=fetcher, store=store)


@pytest.fixture
def demo_profile(cfg):
    prof = profiles.load_profile(cfg.profiles_dir, "demo")
    for field, sel in DEMO_SELECTORS.items():
        profiles.set_selector(prof, field, sel)
    profiles.save_profile(cfg.profiles_dir, prof)
    return prof
