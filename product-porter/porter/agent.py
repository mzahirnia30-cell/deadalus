"""The agent loop: plan -> discover -> extract -> dry-run -> apply -> sync.

Every run produces a JSON + CSV report under ``reports/`` and a row in the
``runs`` table; selector observations are folded back into profiles so the
next run extracts more fields with fewer issues.
"""

from __future__ import annotations

import csv
import json
import time
from pathlib import Path

from . import discovery, extract, normalize, profiles
from .config import Config, wc_credentials
from .httpclient import FetchError, RequestsFetcher, RobotsCache
from .images import ImageStore
from .store import Store
from .wcimport import Importer, WCClient, WCError


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


def _ts() -> str:
    return time.strftime("%Y%m%dT%H%M%SZ", time.gmtime())


CSV_COLUMNS = (
    "source_url", "title", "price", "sale_price", "currency",
    "action", "status", "missing", "sku", "wc_id", "errors",
)


class Agent:
    def __init__(self, cfg: Config, fetcher=None, store: Store | None = None,
                 client: WCClient | None = None, image_store: ImageStore | None = None):
        self.cfg = cfg
        self._fetcher_override = fetcher
        self.store = store or Store(cfg.store_path)
        self._fetchers: dict[str, RequestsFetcher] = {}
        self._robots: dict[str, RobotsCache | None] = {}
        self.client = client
        self._image_store = image_store
        cfg.images_dir.mkdir(parents=True, exist_ok=True)

    # ------------------------------------------------------------ plumbing

    def fetcher_for(self, site_name: str):
        if self._fetcher_override is not None:
            return self._fetcher_override
        if site_name not in self._fetchers:
            site = self.cfg.site(site_name)
            self._fetchers[site_name] = RequestsFetcher(
                rate_limit=site.rate_limit_seconds,
                default_headers=site.headers,
            )
        return self._fetchers[site_name]

    def robots_for(self, site_name: str) -> RobotsCache | None:
        site = self.cfg.site(site_name)
        if not site.respect_robots:
            return None
        if site_name not in self._robots:
            self._robots[site_name] = RobotsCache(self.fetcher_for(site_name))
        return self._robots[site_name]

    def image_store(self) -> ImageStore:
        if self._image_store is None:
            self._image_store = ImageStore(
                self.cfg.images_dir, self.fetcher_any(), self.cfg.images_max_bytes
            )
        return self._image_store

    def fetcher_any(self):
        if self._fetcher_override is not None:
            return self._fetcher_override
        # default fetcher for images (generic rate limit)
        if "__any__" not in self._fetchers:
            self._fetchers["__any__"] = RequestsFetcher(rate_limit=0.5)
        return self._fetchers["__any__"]

    def wc_client(self) -> WCClient:
        if self.client is not None:
            return self.client
        base, key, secret = wc_credentials(self.cfg)
        if not base or not key or not secret:
            raise WCError(
                "WooCommerce credentials missing — set WC_URL / WC_KEY / WC_SECRET "
                "or destination.base_url + keys in config"
            )
        api = base.rstrip("/") + "/wp-json/wc/v3"
        self.client = WCClient(api, key, secret,
                               timeout=self.cfg.destination.timeout_seconds)
        return self.client

    def profile(self, site_name: str) -> dict:
        return profiles.load_profile(self.cfg.profiles_dir, site_name)

    def _record(self, kind: str, site: str, started: str, ok: bool,
                summary: dict, report_dir: Path | None = None) -> None:
        self.store.record_run(kind, site, started, ok, summary,
                              str(report_dir) if report_dir else "")

    def write_report(self, kind: str, site: str, report: dict) -> Path:
        out = Path(self.cfg.reports_dir) / f"{_ts()}_{kind}_{site}"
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
                    row["missing"] = ", ".join(item.get("missing") or [])
                    row["wc_id"] = item.get("wc_id", "")
                    row["errors"] = "; ".join(item.get("errors") or [])
                    writer.writerow(row)
        return out

    # -------------------------------------------------------------- plan

    def plan(self, site_name: str) -> dict:
        site = self.cfg.site(site_name)
        counts = self.store.counts(site_name).get(site_name, {})
        discovered = counts.get("discovered", 0)
        extracted = counts.get("extracted", 0) + counts.get("review", 0)
        imported = counts.get("imported", 0)
        profile = self.profile(site_name)
        steps = [
            {"step": 1, "name": "discover", "cmd": f"python -m porter discover {site_name}",
             "detail": f"mode={site.discovery.mode}, include={site.discovery.include or '(all)'}"},
            {"step": 2, "name": "extract", "cmd": f"python -m porter extract {site_name}",
             "detail": "jsonld -> embedded -> selectors -> llm; learns profiles"},
            {"step": 3, "name": "dry-run", "cmd": f"python -m porter dry-run {site_name}",
             "detail": "local diff vs last import; no API calls"},
            {"step": 4, "name": "apply", "cmd": f"python -m porter import {site_name} --apply",
             "detail": "batch upsert into WooCommerce (idempotent by SKU)"},
            {"step": 5, "name": "sync", "cmd": f"python -m porter sync-prices {site_name}",
             "detail": "incremental price/availability refresh (cron-able)"},
        ]
        return {
            "site": site_name,
            "base_url": site.base_url,
            "discovery_mode": site.discovery.mode,
            "counts": counts,
            "ready_to_import": extracted,
            "already_imported": imported,
            "profile": {
                "selectors": {k: v for k, v in profile["selectors"].items() if v},
                "confidence": {k: v for k, v in profile["confidence"].items() if v is not None},
                "unreliable": profiles.unreliable_fields(profile),
            },
            "steps": steps,
        }

    # ----------------------------------------------------------- discover

    def discover(self, site_name: str, limit: int | None = None) -> dict:
        site = self.cfg.site(site_name)
        started = _now()
        fetcher = self.fetcher_for(site_name)
        robots = self.robots_for(site_name)
        result = discovery.discover(fetcher, site, robots, limit)
        new, existing = self.store.upsert_urls(site_name, result.urls)
        summary = {**result.summary(), "new": new, "existing": existing}
        ok = not result.errors
        self._record("discover", site_name, started, ok, summary)
        return {"kind": "discover", "site": site_name, "ok": ok, **summary}

    # ----------------------------------------------------------- extract

    def extract_products(self, site_name: str, limit: int | None = None,
                         download_images: bool = True) -> dict:
        site = self.cfg.site(site_name)
        started = _now()
        fetcher = self.fetcher_for(site_name)
        profile = self.profile(site_name)
        rows = self.store.list_products(
            site_name, statuses=("discovered", "review", "failed"), limit=limit)
        summary = {
            "kind": "extract", "site": site_name,
            "pages": len(rows), "ok": 0, "review": 0, "failed": 0,
            "field_coverage": {}, "tiers": {}, "images": {},
            "unreliable_selectors": [], "errors": [],
        }
        coverage_hits: dict[str, int] = {f: 0 for f in
                                         ("title", "price", "images", "description", "brand",
                                          "categories", "availability", "rating")}
        tier_counts: dict[str, int] = {}
        img_store = self.image_store() if download_images else None

        for row in rows:
            url = row["source_url"]
            try:
                resp = fetcher.get(url)
            except FetchError as exc:
                self.store.set_status(site_name, url, "failed")
                self.store.add_issue(site_name, url, f"fetch failed: {exc}")
                summary["failed"] += 1
                summary["errors"].append(f"{url}: {exc}")
                continue
            if not resp.ok:
                self.store.set_status(site_name, url, "failed")
                self.store.add_issue(site_name, url, f"HTTP {resp.status}")
                summary["failed"] += 1
                summary["errors"].append(f"{url}: HTTP {resp.status}")
                continue

            ex = extract.extract(resp.text, url=url, profile=profile,
                                 llm_cfg=self.cfg.llm)
            product = normalize.normalize(
                ex.fields, site_name, site.base_url, url, site.default_currency)

            # learn: fold selector hit/miss back into the profile
            for field, hit in ex.selector_stats.items():
                profiles.observe(profile, field, hit)

            if not product.title and row.get("data"):
                # never wipe good data with a failed extraction
                self.store.add_issue(site_name, url, "extraction lost title — kept old data")
                summary["failed"] += 1
                continue

            missing = product.missing_fields()
            status = "extracted" if not missing else "review"
            if row.get("status") == "imported":
                status = "imported"  # keep import state; sync diffs later
            self.store.save_extraction(site_name, url, product, ex.sources, status=status)
            for f in missing:
                self.store.add_issue(site_name, url, f"missing field: {f}")
            for issue in ex.issues:
                self.store.add_issue(site_name, url, issue)

            # images: download + hash-dedupe (kept locally; remote URL goes to WC)
            if img_store is not None:
                for img in product.images:
                    ref = img_store.ensure(img)
                    if ref:
                        self.store.add_image(img, ref.sha1, ref.path, ref.size)

            summary["ok"] += 1
            if missing:
                summary["review"] += 1
            for f in coverage_hits:
                if getattr(product, f) not in (None, "", [], {}):
                    coverage_hits[f] += 1
            for tier in ex.sources.values():
                tier_counts[tier] = tier_counts.get(tier, 0) + 1

        total = summary["ok"] or 1
        summary["field_coverage"] = {
            k: round(v * 100 / total, 1) for k, v in coverage_hits.items()
        }
        summary["tiers"] = tier_counts
        summary["images"] = img_store.stats() if img_store else {}
        summary["unreliable_selectors"] = profiles.unreliable_fields(profile)
        profiles.save_profile(self.cfg.profiles_dir, profile)
        ok = summary["failed"] == 0
        report_dir = self.write_report("extract", site_name, summary)
        summary["report"] = str(report_dir)
        self._record("extract", site_name, started, ok, summary, report_dir)
        return summary

    # ----------------------------------------------------------- import

    def _import_rows(self, site_name: str, limit: int | None) -> list[dict]:
        return self.store.import_ready(site_name, limit=limit)

    def dry_run(self, site_name: str, limit: int | None = None) -> dict:
        self.cfg.site(site_name)
        started = _now()
        rows = self._import_rows(site_name, limit)
        importer = Importer(None, self.store, self.cfg.destination)
        report = importer.run(rows, apply=False)
        report.update({"kind": "dry-run", "site": site_name, "rows": len(rows)})
        report_dir = self.write_report("dry-run", site_name, report)
        report["report"] = str(report_dir)
        self._record("dry-run", site_name, started, True, report, report_dir)
        return report

    def apply_import(self, site_name: str, limit: int | None = None) -> dict:
        self.cfg.site(site_name)
        started = _now()
        rows = self._import_rows(site_name, limit)
        client = self.wc_client()
        upload = self.cfg.destination.image_mode == "upload"
        importer = Importer(client, self.store, self.cfg.destination,
                            upload_images=upload)
        report = importer.run(rows, apply=True)
        report.update({"kind": "import", "site": site_name, "rows": len(rows)})
        ok = report["done"]["failed"] == 0
        report_dir = self.write_report("import", site_name, report)
        report["report"] = str(report_dir)
        self._record("import", site_name, started, ok, report, report_dir)
        return report

    # ------------------------------------------------------------- sync

    def sync_prices(self, site_name: str, limit: int | None = None,
                    apply: bool = False) -> dict:
        site = self.cfg.site(site_name)
        started = _now()
        fetcher = self.fetcher_for(site_name)
        profile = self.profile(site_name)
        rows = self.store.list_products(site_name, statuses=("imported",), limit=limit)
        report = {
            "kind": "sync-prices", "site": site_name, "checked": len(rows),
            "changed": 0, "unchanged": 0, "failed": 0, "changes": [], "errors": [],
        }
        changed_rows: list[dict] = []
        for row in rows:
            url = row["source_url"]
            try:
                resp = fetcher.get(url)
                if not resp.ok:
                    raise FetchError(f"HTTP {resp.status}")
                ex = extract.extract(resp.text, url=url, profile=profile,
                                     llm_cfg=self.cfg.llm)
                new = normalize.normalize(
                    ex.fields, site_name, site.base_url, url, site.default_currency)
            except FetchError as exc:
                report["failed"] += 1
                report["errors"].append(f"{url}: {exc}")
                continue
            old = self.store.product_from_row(row)
            old_price = old.effective_price()
            new_price = new.effective_price()
            if old_price != new_price or old.availability != new.availability:
                report["changed"] += 1
                report["changes"].append({
                    "source_url": url, "title": new.title or old.title,
                    "old_price": old_price, "new_price": new_price,
                    "old_availability": old.availability,
                    "new_availability": new.availability,
                })
                # keep identity, refresh volatile fields
                new.source_sku = old.source_sku or new.source_sku
                self.store.save_extraction(site_name, url, new, ex.sources,
                                           status="imported")
                changed_rows.append(self.store.get(site_name, url))
            else:
                report["unchanged"] += 1
        profiles.save_profile(self.cfg.profiles_dir, profile)

        if apply and changed_rows:
            client = self.wc_client()
            importer = Importer(client, self.store, self.cfg.destination,
                                upload_images=self.cfg.destination.image_mode == "upload")
            applied = importer.run(changed_rows, apply=True)
            report["applied"] = applied["done"]
            report["errors"].extend(applied["errors"])

        report_dir = self.write_report("sync-prices", site_name, report)
        report["report"] = str(report_dir)
        self._record("sync-prices", site_name, started,
                     report["failed"] == 0, report, report_dir)
        return report
