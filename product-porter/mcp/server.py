"""product-porter MCP server: porter tools for Kilo/OpenCode agents.

Read-only tools answer from the local SQLite mirror + reports; ``import_apply``
and ``price_apply`` need WC credentials and stay capped like the CLI.
"""

from __future__ import annotations

import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from mcp.server.fastmcp import FastMCP  # noqa: E402

from porter.config import load_config, wc_credentials  # noqa: E402
from porter.httpclient import RequestsFetcher  # noqa: E402
from porter.store import Store  # noqa: E402
from porter.wcstore import extract_models  # noqa: E402

mcp = FastMCP("product-porter", log_level="INFO")


def _cfg():
    return load_config(None)


@mcp.tool()
def porter_status() -> dict:
    """Catalog counts by site+status and the last run of each kind."""
    cfg = _cfg()
    store = Store(cfg.store_path)
    try:
        counts: dict = {}
        for row in store.db.execute(
                "SELECT source_site, status, COUNT(*) c FROM products"
                " GROUP BY source_site, status").fetchall():
            counts.setdefault(row[0], {})[row[1]] = row[2]
        kinds = ("discover", "extract", "dry-run", "import", "sync-prices", "price-sync")
        last = {k: store.last_run(k) for k in kinds}
        dest = store.db.execute("SELECT COUNT(*) FROM dest_products").fetchone()[0]
        return {"counts": counts, "dest_products": dest, "last_runs": last,
                "destination": cfg.destination.base_url,
                "price_sources": cfg.price_sync.sources,
                "policy": cfg.price_sync.policy}
    finally:
        store.close()


@mcp.tool()
def porter_extract_models(title: str) -> dict:
    """Normalize DeLonghi model tokens in a title (ECAM310.80.SB -> ECAM310.80)."""
    return {"models": extract_models(title or ""),
            "primary": extract_models(title or "")[:1]}


@mcp.tool()
def porter_price_report(limit: int = 20) -> dict:
    """Latest price-sync report summary (read-only, from local history)."""
    cfg = _cfg()
    store = Store(cfg.store_path)
    try:
        last = store.last_run("price-sync")
        changes = store.price_changes(limit=max(1, min(int(limit or 20), 100)))
        return {"last_run": last, "recent_changes": changes}
    finally:
        store.close()


@mcp.tool()
def porter_dry_run(site: str, limit: int = 5) -> dict:
    """Plan discover->extract->diff for a site without any API write."""
    from porter.agent import Agent

    cfg = _cfg()
    agent = Agent(cfg, fetcher=RequestsFetcher(rate_limit=0))
    return agent.dry_run(site, limit=limit)


@mcp.tool()
def porter_price_dry_run(limit: int = 10, policy: str | None = None) -> dict:
    """Market comparison dry-run (no writes); returns the items table."""
    from porter import pricesync

    cfg = _cfg()
    report = pricesync.run(cfg, RequestsFetcher(rate_limit=0.5), apply=False,
                           limit=limit, policy=policy or None)
    return {"stats": report["stats"], "items": report["items"][:50],
            "report": report["report"]}


@mcp.tool()
def porter_import_apply(site: str, limit: int = 3) -> dict:
    """REAL WRITE: import dry-run-planned products (capped, needs WC creds)."""
    from porter.agent import Agent

    cfg = _cfg()
    base, key, secret = wc_credentials(cfg)
    if not key or not secret:
        return {"error": "WC credentials missing (WC_KEY/WC_SECRET in product-porter/.env)"}
    agent = Agent(cfg)
    return agent.apply_import(site, limit=min(int(limit or 3), 10))


@mcp.tool()
def porter_price_apply(max_apply: int = 3) -> dict:
    """REAL WRITE: push market prices (regular_price only, capped)."""
    from porter import pricesync

    cfg = _cfg()
    base, key, secret = wc_credentials(cfg)
    if not key or not secret:
        return {"error": "WC credentials missing (WC_KEY/WC_SECRET in product-porter/.env)"}
    return pricesync.run(cfg, RequestsFetcher(rate_limit=0.5), apply=True,
                         max_apply=min(int(max_apply or 3), 10))


@mcp.tool()
def porter_enrich_spec(title: str, spec_json: str = "", description: str = "") -> dict:
    """Normalize a spec via the Kilo gateway (cached per spec hash)."""
    import json
    import sqlite3

    from porter import kilo

    try:
        spec = json.loads(spec_json or "[]")
    except ValueError:
        return {"error": "spec_json is not valid JSON"}
    cfg = _cfg()
    db = sqlite3.connect(cfg.store_path)
    try:
        enriched, from_cache = kilo.cached_enrichment(
            db, title or "", spec if isinstance(spec, list) else [],
            description or "", cfg.llm)
    finally:
        db.close()
    return {"enriched": enriched, "from_cache": from_cache,
            "llm_enabled": bool(cfg.llm.enabled)}


def main() -> None:
    mcp.run()


if __name__ == "__main__":
    main()
