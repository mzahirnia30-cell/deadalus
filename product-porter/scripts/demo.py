"""Offline end-to-end demo — no external network, no real store.

1. Serves the fixture shop (tests/fixtures/site) over HTTP on a free port.
2. Serves a fake WooCommerce REST API on another port (in-memory catalog).
3. Runs the full pipeline: plan → discover → extract → dry-run → apply →
   re-apply (idempotency) → price change → sync --apply.

Run:  python scripts/demo.py
"""

from __future__ import annotations

import base64
import functools
import http.server
import json
import shutil
import socket
import sys
import threading
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))
for _stream in (sys.stdout, sys.stderr):
    try:
        _stream.reconfigure(encoding="utf-8", errors="replace")
    except Exception:
        pass

from tests.fake_wc import FakeWCTransport          # noqa: E402

FIXTURE_SITE = ROOT / "tests" / "fixtures" / "site"
BUILD = ROOT / "build" / "demo"
SITE_DIR = BUILD / "site"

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


def free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class QuietSite(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


class FakeWCHandler(http.server.BaseHTTPRequestHandler):
    transport: FakeWCTransport = None  # set by main

    def log_message(self, *args):
        pass

    def _auth(self):
        header = self.headers.get("Authorization", "")
        if header.startswith("Basic "):
            try:
                raw = base64.b64decode(header[6:]).decode()
                user, _, secret = raw.partition(":")
                return (user, secret)
            except Exception:
                return None
        return None

    def _handle(self, method: str) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else b""
        json_body = None
        if body:
            try:
                json_body = json.loads(body)
            except json.JSONDecodeError:
                json_body = None
        params = {}
        if "?" in self.path:
            self.path, _, query = self.path.partition("?")
            for pair in query.split("&"):
                if "=" in pair:
                    k, _, v = pair.partition("=")
                    params[k] = v
        url = f"http://wc.test{self.path}"
        status, data = self.transport(
            method, url, params=params, json_body=json_body,
            auth=self._auth(), headers={}, timeout=30, files=None,
        )
        payload = json.dumps(data, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(payload)))
        self.end_headers()
        self.wfile.write(payload)

    def do_GET(self):
        self._handle("GET")

    def do_POST(self):
        self._handle("POST")

    def do_PUT(self):
        self._handle("PUT")


def start_servers():
    site_port = free_port()
    wc_port = free_port()

    site_handler = functools.partial(QuietSite, directory=str(SITE_DIR))
    site_httpd = http.server.ThreadingHTTPServer(("127.0.0.1", site_port), site_handler)

    FakeWCHandler.transport = FakeWCTransport()
    wc_httpd = http.server.ThreadingHTTPServer(("127.0.0.1", wc_port), FakeWCHandler)

    for httpd in (site_httpd, wc_httpd):
        threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return site_httpd, wc_httpd, f"http://127.0.0.1:{site_port}", f"http://127.0.0.1:{wc_port}"


def write_demo_config(site_url: str, wc_url: str) -> Path:
    config = {
        "sites": {
            "fixture": {
                "base_url": site_url,
                "default_currency": "TOMAN",
                "rate_limit_seconds": 0,
                "respect_robots": True,
                "discovery": {
                    "mode": "sitemap",
                    "sitemap_url": "/sitemap.xml",
                    "include": r"p-.*\.html",
                    "max_pages": 10,
                    "max_urls": 100,
                },
            }
        },
        "destination": {
            "base_url": wc_url,
            "key": "ck_demo",
            "secret": "cs_demo",
            "image_mode": "remote",
            "product_status": "draft",
            "batch_size": 20,
            "timeout_seconds": 10,
        },
        "images": {"dir": "data/images"},
        "store_path": "data/porter.db",
        "reports_dir": "reports",
        "profiles_dir": "profiles",
        "llm": {"enabled": False},
    }
    path = BUILD / "config.json"
    path.write_text(json.dumps(config, ensure_ascii=False, indent=2), encoding="utf-8")
    return path


def step(title: str, payload: dict, keys: tuple = ()) -> None:
    print(f"\n== {title}")
    view = {k: payload[k] for k in keys if k in payload} if keys else payload
    print(json.dumps(view, ensure_ascii=False, indent=2)[:1500])


def main() -> int:
    if BUILD.exists():
        shutil.rmtree(BUILD)
    BUILD.mkdir(parents=True, exist_ok=True)
    shutil.copytree(FIXTURE_SITE, SITE_DIR)

    site_httpd, wc_httpd, site_url, wc_url = start_servers()
    config_path = write_demo_config(site_url, wc_url)
    print(f"fixture shop : {site_url}")
    print(f"fake woocommerce: {wc_url}")

    from porter.agent import Agent
    from porter import profiles
    from porter.config import load_config

    cfg = load_config(config_path)
    prof = profiles.load_profile(cfg.profiles_dir, "fixture")
    for field, sel in DEMO_SELECTORS.items():
        profiles.set_selector(prof, field, sel)
    profiles.save_profile(cfg.profiles_dir, prof)

    agent = Agent(cfg)
    failures: list[str] = []

    def expect(cond: bool, msg: str) -> None:
        print(("  ✔ " if cond else "  ✘ ") + msg)
        if not cond:
            failures.append(msg)

    # 1. plan
    plan = agent.plan("fixture")
    step("plan", plan, ("site", "discovery_mode", "counts"))
    expect(len(plan["steps"]) == 5, "plan lists 5 steps")

    # 2. discover
    disc = agent.discover("fixture")
    step("discover", disc, ("found", "new", "existing", "errors"))
    expect(disc["found"] == 3, "discovered 3 product urls (listings filtered out)")

    # 3. extract
    ext = agent.extract_products("fixture")
    step("extract", ext, ("ok", "review", "failed", "field_coverage", "tiers", "images"))
    expect(ext["ok"] == 3, "extracted 3 products")
    expect(ext["field_coverage"]["title"] == 100.0, "title coverage 100%")
    expect(ext["images"]["downloaded"] == 5, "downloaded 5 images (hash-deduped store)")

    # 4. dry-run — must not touch the destination
    dry = agent.dry_run("fixture")
    step("dry-run", dry, ("planned", "apply", "rows"))
    expect(dry["planned"]["create"] == 3, "dry-run plans 3 creates")
    expect(len(FakeWCHandler.transport.calls) == 0, "dry-run made 0 API calls")

    # 5. apply
    first = agent.apply_import("fixture")
    step("import (first run)", first, ("planned", "done", "created_ids"))
    expect(first["done"]["created"] == 3, "first import created 3 products")
    expect(len(FakeWCHandler.transport.products) == 3, "destination holds 3 products")

    # 6. re-apply — idempotent
    second = agent.apply_import("fixture")
    step("import (second run)", second, ("planned", "done"))
    expect(second["done"]["unchanged"] == 3, "second import: all 3 unchanged")
    expect(len(FakeWCHandler.transport.products) == 3, "still 3 products (no dupes)")

    # 7. source price changes -> sync --apply
    page = SITE_DIR / "p-jsonld.html"
    page.write_text(
        page.read_text(encoding="utf-8").replace('"price": "1299000"',
                                                  '"price": "1399000"'),
        encoding="utf-8")
    sync = agent.sync_prices("fixture", apply=True)
    step("sync-prices", sync, ("checked", "changed", "applied", "changes"))
    expect(sync["changed"] == 1, "sync detected 1 price change")
    expect(sync.get("applied", {}).get("updated") == 1, "change pushed to WC")
    updated = [p for p in FakeWCHandler.transport.products.values()
               if p.get("regular_price") == "1399000"]
    expect(len(updated) == 1, "destination now shows the new price 1399000")

    # 8. reports + profile learning on disk
    reports = sorted(p.name for p in cfg.reports_dir.iterdir())
    print(f"\nreports: {reports}")
    expect(len(reports) >= 4, "report folders written")
    learned = profiles.load_profile(cfg.profiles_dir, "fixture")
    expect(learned["samples"]["title"]["hits"] >= 1, "selector confidence being learned")

    counts = agent.store.counts().get("fixture", {})
    print(f"\nfinal catalog state: {json.dumps(counts, ensure_ascii=False)}")

    site_httpd.shutdown()
    wc_httpd.shutdown()
    if failures:
        print(f"\nDEMO FAILED ({len(failures)}):")
        for f in failures:
            print(f"  - {f}")
        return 1
    print("\nDEMO PASSED ✔  (discover → extract → dry-run → import → sync)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
