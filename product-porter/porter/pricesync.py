"""Price sync: mirror our catalog, build a market, compare, and (opt-in) update.

Read-only by default:

1. mirror our own store through the public Store API (``dest_products``)
2. read source stores the same way (adapter ``wc_store``; more adapters plug in)
3. match offers by normalized model token (``ECAM310.80``); fuzzy title match
   is a *review-only* fallback that is never auto-applied
4. policy ``median`` (default) over per-store prices + guards
   (``min_change_percent`` / ``max_change_percent`` / ``round_to``)
5. JSON + CSV report; ``--apply`` pushes ``regular_price`` only, and every
   change lands in the ``price_changes`` history table.
"""

from __future__ import annotations

import csv
import json
import re
import statistics
import time
from dataclasses import dataclass, replace
from pathlib import Path
from urllib.parse import urlparse

from .config import Config, PriceSyncCfg, wc_credentials
from .httpclient import RobotsCache
from .store import Store
from .wcimport import WCClient, WCError, fmt_price
from .wcstore import StoreProduct, extract_models, fetch_store_products

POLICIES = ("median", "match_min", "match_max", "undercut")

CSV_COLUMNS = (
    "dest_id", "dest_name", "model", "dest_price", "market_min", "market_median",
    "market_max", "market_stores", "offers", "sources", "target_price", "delta",
    "delta_percent", "action", "note", "match",
)

STOPWORDS = {
    "دلونگی", "دلونگي", "اسپرسو", "اسپرسوساز", "ساز", "اتوماتیک", "خودکار", "تمام",
    "مدل", "دستی", "قهوه", "قهوهساز", "و", "با", "ایران", "نمایندگی", "فروشگاه",
    "برند", "اصلی", "جدید", "the", "and", "with", "machine", "coffee", "espresso",
}


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _ts() -> str:
    return time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())


def store_origin(base_url: str) -> str:
    parts = urlparse(base_url or "")
    if not parts.scheme or not parts.netloc:
        return (base_url or "").rstrip("/")
    return f"{parts.scheme}://{parts.netloc}"


@dataclass
class Offer:
    store: str
    name: str
    price: float
    permalink: str = ""
    model: str = ""
    kind: str = "model"  # model | fuzzy


def build_market(source_products: list[StoreProduct]) -> dict[str, list[Offer]]:
    """model token -> offers (every model token found in a source title)."""
    market: dict[str, list[Offer]] = {}
    for p in source_products:
        if p.price is None or p.price <= 0:
            continue
        models = extract_models(p.name) or ([p.model] if p.model else [])
        for model in models:
            market.setdefault(model, []).append(
                Offer(store=p.store, name=p.name, price=p.price,
                      permalink=p.permalink, model=model))
    return market


def per_store_prices(offers: list[Offer]) -> list[float]:
    """Cheapest offer per store — the market view we actually price against."""
    cheapest: dict[str, float] = {}
    for o in offers:
        prev = cheapest.get(o.store)
        if prev is None or o.price < prev:
            cheapest[o.store] = o.price
    return list(cheapest.values())


def decide_base(offers: list[Offer], cfg: PriceSyncCfg) -> tuple[float, dict]:
    prices = per_store_prices(offers)
    lo, hi = min(prices), max(prices)
    mid = float(statistics.median(prices))
    if cfg.policy == "match_min":
        base = lo
    elif cfg.policy == "match_max":
        base = hi
    elif cfg.policy == "undercut":
        base = mid * (1 - cfg.undercut_percent / 100.0)
    else:  # median
        base = mid
    return base, {"min": lo, "median": mid, "max": hi,
                  "stores": len(prices), "offers": len(offers)}


def round_price(value: float, step: int) -> float:
    if not step or step <= 0:
        return float(round(value))
    return float(int(round(value / step)) * step)


def evaluate(dest_price: float | None, target: float, cfg: PriceSyncCfg
             ) -> tuple[str, str]:
    if not dest_price or dest_price <= 0 or target <= 0:
        return "blocked", "invalid price"
    delta = target - dest_price
    pct = delta / dest_price * 100.0
    if abs(pct) < cfg.min_change_percent:
        return "keep", f"within min_change_percent ({pct:+.2f}%)"
    if abs(pct) > cfg.max_change_percent:
        return "blocked", ("needs %+.1f%% > max_change_percent %s%%"
                           % (pct, cfg.max_change_percent))
    return "change", f"{pct:+.2f}%"


# ------------------------------------------------------ fuzzy review fallback

def _tokens(name: str) -> set[str]:
    words = re.findall(r"[A-Za-z0-9\u0600-\u06FF]+", (name or "").lower())
    return {w for w in words if w not in STOPWORDS and len(w) > 2}


def jaccard(a: set[str], b: set[str]) -> float:
    if not a or not b:
        return 0.0
    return len(a & b) / len(a | b)


def fuzzy_offers(dest: StoreProduct, source_products: list[StoreProduct],
                 threshold: float) -> list[Offer]:
    """Best title-similarity offers. Review-only: never auto-applied."""
    if not dest.name or threshold <= 0:
        return []
    dest_tokens = _tokens(dest.name)
    if not dest_tokens:
        return []
    scored: list[tuple[float, StoreProduct]] = []
    for p in source_products:
        if p.price is None or p.price <= 0:
            continue
        score = jaccard(dest_tokens, _tokens(p.name))
        if score >= threshold:
            scored.append((score, p))
    scored.sort(key=lambda t: t[0], reverse=True)
    return [Offer(store=p.store, name=p.name, price=p.price,
                  permalink=p.permalink, model=p.model, kind="fuzzy")
            for _, p in scored[:3]]


# --------------------------------------------------------------------- plan

def _blank_item(dest: StoreProduct, model: str) -> dict:
    return {
        "dest_id": dest.id, "dest_name": dest.name, "model": model,
        "dest_price": dest.price, "currency": dest.currency,
        "permalink": dest.permalink, "match": "none",
        "market_min": None, "market_median": None, "market_max": None,
        "market_stores": 0, "offers": 0, "sources": [],
        "target_price": None, "delta": None, "delta_percent": None,
        "action": "no_source", "note": "",
    }


def build_items(dest_products: list[StoreProduct],
                market: dict[str, list[Offer]],
                source_products: list[StoreProduct],
                cfg: PriceSyncCfg, fuzzy: bool = True) -> tuple[list[dict], dict]:
    items: list[dict] = []
    stats = {"dest": len(dest_products), "matched": 0, "change": 0, "keep": 0,
             "blocked": 0, "no_source": 0, "no_model": 0, "review": 0,
             "multi_source": 0}
    for dest in dest_products:
        models = extract_models(dest.name) or ([dest.model] if dest.model else [])
        offers = [o for m in models for o in market.get(m, [])]
        match_kind = "model" if offers else "none"
        if not offers and fuzzy:
            offers = fuzzy_offers(dest, source_products, cfg.fuzzy_threshold)
            match_kind = "fuzzy" if offers else "none"
        item = _blank_item(dest, dest.model or (models[0] if models else ""))

        if not offers:
            if not models:
                item["action"] = "no_model"
                item["note"] = "no model token in title"
                stats["no_model"] += 1
            else:
                item["action"] = "no_source"
                item["note"] = "no offer for this model"
                stats["no_source"] += 1
            items.append(item)
            continue

        item["match"] = match_kind
        base, info = decide_base(offers, cfg)
        target = round_price(base, cfg.round_to)
        action, note = evaluate(dest.price, target, cfg)
        if match_kind == "fuzzy" and action in ("change", "blocked"):
            action = "review"
            note = (note + " | fuzzy match — review manually").strip(" |")
        item.update({
            "market_min": info["min"], "market_median": info["median"],
            "market_max": info["max"], "market_stores": info["stores"],
            "offers": info["offers"], "sources": sorted({o.store for o in offers}),
            "target_price": target,
            "delta": None if not dest.price else target - dest.price,
            "delta_percent": (None if not dest.price else
                              (target - dest.price) / dest.price * 100.0),
            "action": action, "note": note,
        })
        stats["matched"] += 1
        if info["stores"] >= 2:
            stats["multi_source"] += 1
        stats[action] = stats.get(action, 0) + 1
        items.append(item)
    return items, stats


# --------------------------------------------------------------------- apply

def _client_from_cfg(cfg: Config, client: WCClient | None) -> WCClient:
    if client is not None:
        return client
    base, key, secret = wc_credentials(cfg)
    if not base or not key or not secret:
        raise WCError(
            "WooCommerce credentials missing — put WC_URL / WC_KEY / WC_SECRET "
            "in product-porter/.env (never in config.json)"
        )
    return WCClient(base.rstrip("/") + "/wp-json/wc/v3", key, secret,
                    timeout=cfg.destination.timeout_seconds)


def apply_items(cfg: Config, store: Store, items: list[dict], report: dict,
                client: WCClient | None = None,
                max_apply: int | None = None) -> dict:
    """Push target prices. Only ``regular_price`` is ever written.

    ``max_apply`` caps how many products one run may touch (safety for the first
    real run); the rest stay in the report as deferred.
    """
    wc = _client_from_cfg(cfg, client)
    done = {"changed": 0, "failed": 0, "deferred": 0}
    planned = [item for item in items if item["action"] == "change"]
    if max_apply is not None:
        cap = max(0, int(max_apply))
        for item in planned[cap:]:
            item["applied"] = False
            item["note"] = (item.get("note") or "") + " | deferred by max_apply"
            done["deferred"] += 1
        planned = planned[:cap]
    for item in planned:
        try:
            wc.update_product(int(item["dest_id"]),
                              {"regular_price": fmt_price(item["target_price"])})
        except WCError as exc:
            item["applied"] = False
            done["failed"] += 1
            report["errors"].append(f"update {item['dest_id']}: {exc}")
            continue
        item["applied"] = True
        done["changed"] += 1
        store.record_price_change(
            dest_id=int(item["dest_id"]), model=item.get("model", ""),
            old_price=item.get("dest_price"), new_price=item.get("target_price"),
            market_median=item.get("market_median"),
            sources=item.get("sources") or [], applied=1,
            note=item.get("note", ""))
    report["applied"] = done
    return done


# ------------------------------------------------------------------- reports

def _write_report(cfg: Config, report: dict) -> Path:
    out = Path(cfg.reports_dir) / f"{_ts()}_price-sync_destination"
    out.mkdir(parents=True, exist_ok=True)
    (out / "report.json").write_text(
        json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    items = report.get("items") or []
    if items:
        with open(out / "report.csv", "w", newline="", encoding="utf-8-sig") as fh:
            writer = csv.DictWriter(fh, fieldnames=CSV_COLUMNS, extrasaction="ignore")
            writer.writeheader()
            for item in items:
                row = dict(item)
                row["sources"] = ", ".join(item.get("sources") or [])
                writer.writerow(row)
    return out


def _adapter_wc_store(site, fetcher, robots=None):
    """WooCommerce Store API (public: no keys, no scraping)."""
    return fetch_store_products(site.base_url, fetcher, store=site.name)


def _adapter_technolife(site, fetcher, robots=None):
    """Product-page JSON-LD (see porter.technolife)."""
    from .technolife import fetch_products

    return fetch_products(site, fetcher, robots=robots)


ADAPTERS = {"wc_store": _adapter_wc_store, "technolife": _adapter_technolife}


def collect_market(cfg: Config, fetcher, source_names: list[str], robots=None
                   ) -> tuple[list[StoreProduct], dict]:
    """Read every configured source. Unknown adapters are reported, not fatal."""
    products: list[StoreProduct] = []
    meta: dict = {}
    for name in source_names:
        site = cfg.site(name)
        mode = site.discovery.mode
        adapter = ADAPTERS.get(mode)
        if adapter is None:
            meta[name] = {"skipped": f"adapter '{mode}' is not supported "
                                     f"(available: {', '.join(sorted(ADAPTERS))})"}
            continue
        site_robots = robots if getattr(site, "respect_robots", True) else None
        try:
            found, m = adapter(site, fetcher, site_robots)
        except Exception as exc:            # one bad source must not kill the run
            meta[name] = {"errors": [f"{type(exc).__name__}: {exc}"]}
            continue
        meta[name] = m
        products.extend(found)
    return products, meta


def run(cfg: Config, fetcher, apply: bool = False, limit: int | None = None,
        policy: str | None = None, sources: list[str] | None = None,
        store: Store | None = None, client: WCClient | None = None,
        fuzzy: bool = True, max_apply: int | None = None) -> dict:
    started = _now()
    store = store or Store(cfg.store_path)
    pcfg: PriceSyncCfg = cfg.price_sync
    if policy:
        pcfg = replace(pcfg, policy=policy)

    dest_products, dest_meta = fetch_store_products(
        store_origin(cfg.destination.base_url), fetcher,
        store="__destination__", limit=limit)
    store.save_dest_products([p.to_row() for p in dest_products])

    source_names = sources if sources is not None else pcfg.sources
    robots = RobotsCache(fetcher)
    source_products, source_meta = collect_market(cfg, fetcher, source_names,
                                                  robots=robots)
    market = build_market(source_products)
    items, stats = build_items(dest_products, market, source_products, pcfg,
                              fuzzy=fuzzy)

    report = {
        "kind": "price-sync", "policy": pcfg.policy, "apply": bool(apply),
        "max_apply": max_apply,
        "started_at": started, "finished_at": _now(),
        "guards": {"min_change_percent": pcfg.min_change_percent,
                   "max_change_percent": pcfg.max_change_percent,
                   "round_to": pcfg.round_to,
                   "undercut_percent": pcfg.undercut_percent},
        "mirror": dest_meta, "sources": source_meta,
        "market_models": len(market), "source_products": len(source_products),
        "stats": stats, "errors": [], "items": items,
    }
    if apply:
        try:
            apply_items(cfg, store, items, report, client=client,
                        max_apply=max_apply)
        except WCError as exc:
            report["errors"].append(str(exc))
    report_dir = _write_report(cfg, report)
    report["report"] = str(report_dir)
    store.record_run("price-sync", "__destination__", started,
                     not report["errors"],
                     {"policy": pcfg.policy, "apply": bool(apply), **stats},
                     str(report_dir))
    return report
