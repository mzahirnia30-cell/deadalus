"""WooCommerce destination: REST client, payload mapping, idempotent import.

Idempotency: every product gets a deterministic SKU (``porter-<site>-…``) and
``porter_source_url`` meta, so re-running never duplicates — updates win.
Dry-run computes a diff against the payload stored at last import.
"""

from __future__ import annotations

import json
import re
from html import escape

from .config import DestinationCfg
from .model import Product
from .store import Store


class WCError(RuntimeError):
    pass


# ------------------------------------------------------------------- client

def _requests_transport(method, url, *, params=None, json_body=None, auth=None,
                        headers=None, timeout=30, files=None):
    import requests

    resp = requests.request(
        method, url, params=params, json=json_body, auth=auth,
        headers=headers or {}, timeout=timeout, files=files,
    )
    try:
        data = resp.json()
    except ValueError:
        data = resp.text
    return resp.status_code, data


class WCClient:
    def __init__(self, base_url: str, key: str, secret: str, timeout: int = 30,
                 transport=None):
        """*base_url* points at the WC REST root, e.g. ``https://shop/wp-json/wc/v3``."""
        self.base_url = base_url.rstrip("/")
        self.auth = (key, secret) if key else None
        self.timeout = timeout
        self.transport = transport or _requests_transport
        self._categories: dict[str, int] | None = None

    def _req(self, method: str, path: str, params: dict | None = None,
             json_body: dict | None = None, files=None):
        url = f"{self.base_url}/{path.lstrip('/')}"
        status, data = self.transport(
            method, url, params=params, json_body=json_body, auth=self.auth,
            headers={"User-Agent": "product-porter/0.1"}, timeout=self.timeout,
            files=files,
        )
        if status >= 400:
            raise WCError(f"{method} {url} -> HTTP {status}: {json.dumps(data, ensure_ascii=False)[:400]}")
        return data

    # -- categories ---------------------------------------------------------

    def categories(self) -> dict[str, int]:
        if self._categories is not None:
            return self._categories
        out: dict[str, int] = {}
        page = 1
        while True:
            batch = self._req("GET", "products/categories",
                              params={"per_page": 100, "page": page})
            if not isinstance(batch, list) or not batch:
                break
            for cat in batch:
                if cat.get("name"):
                    out[cat["name"].lower()] = cat["id"]
            if len(batch) < 100:
                break
            page += 1
            if page > 50:
                break
        self._categories = out
        return out

    def ensure_category(self, name: str) -> int | None:
        cats = self.categories()
        key = name.lower()
        if key in cats:
            return cats[key]
        created = self._req("POST", "products/categories", json_body={"name": name})
        if isinstance(created, dict) and created.get("id"):
            cats[key] = created["id"]
            return created["id"]
        return None

    # -- products -----------------------------------------------------------

    def find_by_sku(self, sku: str) -> dict | None:
        rows = self._req("GET", "products", params={"sku": sku, "per_page": 10})
        if isinstance(rows, list) and rows:
            return rows[0]
        return None

    def get_product(self, wc_id: int) -> dict:
        return self._req("GET", f"products/{wc_id}")

    def create_product(self, payload: dict) -> dict:
        return self._req("POST", "products", json_body=payload)

    def update_product(self, wc_id: int, payload: dict) -> dict:
        return self._req("PUT", f"products/{wc_id}", json_body=payload)

    def batch(self, create: list[dict] | None = None,
              update: list[dict] | None = None) -> dict:
        body: dict = {}
        if create:
            body["create"] = create
        if update:
            body["update"] = update
        return self._req("POST", "products/batch", json_body=body)

    def upload_media(self, path: str, filename: str | None = None) -> str | None:
        import os

        name = filename or os.path.basename(path)
        with open(path, "rb") as fh:
            result = self._req(
                "POST", "media",
                files={"file": (name, fh, "application/octet-stream")},
                json_body={"title": name},
            )
        if isinstance(result, dict):
            return result.get("source_url")
        return None


# ------------------------------------------------------------------ mapping

def fmt_price(value) -> str:
    if value is None or value == "":
        return ""
    try:
        f = float(value)
    except (TypeError, ValueError):
        return str(value)
    if f.is_integer():
        return str(int(f))
    return f"{f:.2f}"


def attrs_table(attributes: dict) -> str:
    if not attributes:
        return ""
    rows = "".join(
        f"<tr><td style='padding:4px 8px;border:1px solid #ddd'>{escape(str(k))}</td>"
        f"<td style='padding:4px 8px;border:1px solid #ddd'>{escape(str(v))}</td></tr>"
        for k, v in attributes.items()
    )
    return f"<h3>ویژگی‌ها</h3><table style='border-collapse:collapse'>{rows}</table>"


def spec_short_html(product: Product) -> str:
    """Destination-shaped spec HTML (``product-fields-item`` blocks).

    The theme renders ``short_description`` as the spec list, so this is the
    primary carrier — not a fallback. Prebuilt HTML (from the spectable tier)
    wins; otherwise it is rebuilt from ordered ``spec_fields`` / attributes.
    """
    if product.short_description and "product-fields-item" in product.short_description:
        return product.short_description
    rows = list(product.spec_fields or []) or [
        {"name": k, "value": v} for k, v in (product.attributes or {}).items()
    ]
    if rows:
        from .extract import spec_short_description

        return spec_short_description(rows)
    return product.short_description or ""


def inline_attributes(product: Product) -> list[dict]:
    """Real WooCommerce ``attributes`` payload (visible, non-variation).

    Inline ``options`` need no pre-created global attribute; the REST layer
    stores them on the product and the bridge plugin renders the spec table.
    """
    out: list[dict] = []
    for k, v in (product.attributes or {}).items():
        name, value = str(k).strip(), str(v).strip()
        if not name or not value:
            continue
        out.append({"name": name, "visible": True, "variation": False,
                    "options": [value]})
    return out


def model_tag(product: Product) -> str:
    from .wcstore import extract_models

    models = extract_models(product.title or "")
    return models[0] if models else ""


def map_product(product: Product, cfg: DestinationCfg,
                category_ids: dict[str, int] | None = None,
                image_srcs: list[str] | None = None) -> dict:
    """Canonical Product -> WC REST product payload (full-spec)."""
    category_ids = category_ids or {}
    categories = []
    for name in product.categories:
        cid = category_ids.get(name.lower())
        if cid:
            categories.append({"id": cid})

    description = product.description or ""
    if product.attributes and "ویژگی‌ها" not in description:
        description = (description + "\n" + attrs_table(product.attributes)).strip()

    srcs = image_srcs if image_srcs is not None else product.images
    price = product.price if product.price is not None else product.sale_price

    meta = [
        {"key": "porter_source_url", "value": product.source_url},
        {"key": "porter_site", "value": product.source_site},
        {"key": "porter_content_hash", "value": product.content_hash()},
        {"key": "porter_currency", "value": product.currency},
    ]
    if product.rating is not None:
        meta.append({"key": "porter_rating", "value": str(product.rating)})
    if product.review_count is not None:
        meta.append({"key": "porter_review_count", "value": str(product.review_count)})
    for k, v in (product.attributes or {}).items():
        meta.append({"key": f"porter_attr_{re.sub(r'[^\w]+', '_', str(k))[:40]}",
                     "value": str(v)})

    if product.spec_fields:
        meta.append({"key": "porter_spec",
                     "value": json.dumps(product.spec_fields, ensure_ascii=False)[:4000]})

    tags = [{"name": model_tag(product)}] if model_tag(product) else []

    return {
        "name": product.title,
        "type": "simple",
        "status": cfg.product_status,
        "sku": product.wc_sku(),
        "description": description,
        "short_description": spec_short_html(product),
        "categories": categories,
        "tags": tags,
        "attributes": inline_attributes(product),
        "regular_price": fmt_price(price),
        "sale_price": fmt_price(product.sale_price) if product.sale_price is not None else "",
        "stock_status": "outofstock" if product.availability == "outofstock" else "instock",
        "manage_stock": False,
        "images": [{"src": s} for s in srcs],
        "meta_data": meta,
    }


DIFF_FIELDS = (
    "name", "regular_price", "sale_price", "stock_status", "status",
    "description", "short_description", "attributes", "tags", "images",
)


def _meta_map(payload: dict) -> dict:
    out = {}
    for m in payload.get("meta_data") or []:
        key = str(m.get("key", ""))
        if key.startswith("porter_"):
            out[key] = str(m.get("value", ""))
    return out


def _norm_attrs(attrs) -> list[tuple[str, tuple[str, ...]]]:
    """Attributes order-insensitively: [(name, options...)] sorted by name."""
    out = []
    for a in attrs or []:
        if not isinstance(a, dict) or not a.get("name"):
            continue
        opts = a.get("options") or []
        out.append((str(a["name"]), tuple(sorted(str(o) for o in opts))))
    return sorted(out)


def diff_payload(old: dict, new: dict) -> dict:
    out = {}
    for f in DIFF_FIELDS:
        o, n = old.get(f), new.get(f)
        if f == "description":
            o = (o or "")[:300]
            n = (n or "")[:300]
        elif f == "short_description":
            o = (o or "")[:500]
            n = (n or "")[:500]
        elif f == "categories":
            # ids are resolved at import time; compare shape, not resolved ids
            o = len(o or [])
            n = len(n or [])
        elif f == "attributes":
            o, n = _norm_attrs(o), _norm_attrs(n)
        elif f == "tags":
            o = sorted(str(t.get("name") or t) for t in (o or []) if t)
            n = sorted(str(t.get("name") or t) for t in (n or []) if t)
        elif f == "images":
            # count + emptiness: uploaded media URLs differ from source URLs
            o_l, n_l = o or [], n or []
            if len(o_l) == len(n_l) and bool(o_l) == bool(n_l):
                continue
            o, n = len(o_l), len(n_l)
        if o != n:
            out[f] = {"old": old.get(f), "new": new.get(f)}
    om, nm = _meta_map(old), _meta_map(new)
    if om != nm:
        out["meta"] = {"old": om, "new": nm}
    return out


# ----------------------------------------------------------------- importer

class Importer:
    def __init__(self, client: WCClient | None, store: Store, cfg: DestinationCfg,
                 upload_images: bool = False):
        self.client = client
        self.store = store
        self.cfg = cfg
        self.upload_images = upload_images

    # -- planning (works without network: diff vs stored payload) -----------

    def plan(self, rows: list[dict]) -> list[dict]:
        actions = []
        for row in rows:
            product = self.store.product_from_row(row)
            if not product.title:
                actions.append({"row": row, "product": product, "action": "skip",
                                "reason": "no title"})
                continue
            last = json.loads(row["last_payload"] or "{}")
            if row.get("wc_id") and last:
                changes = diff_payload(last, self._payload_for(product, {}))
                action = "update" if changes else "unchanged"
                actions.append({"row": row, "product": product,
                                "action": action, "diff": changes})
            else:
                actions.append({"row": row, "product": product, "action": "create",
                                "diff": {}})
        return actions

    def _payload_for(self, product: Product, category_ids: dict[str, int],
                     image_srcs: list[str] | None = None) -> dict:
        return map_product(product, self.cfg, category_ids, image_srcs)

    def _resolve_images(self, product: Product, report: dict) -> list[str] | None:
        if not self.upload_images or not self.client:
            return None
        srcs = []
        for url in product.images:
            local = self.store.image_seen(url)
            try:
                uploaded = self.client.upload_media(local) if local else None
            except WCError as exc:
                report["errors"].append(f"media upload failed: {exc}")
                uploaded = None
            srcs.append(uploaded or url)
        return srcs

    # -- apply ---------------------------------------------------------------

    def run(self, rows: list[dict], apply: bool) -> dict:
        report = {
            "apply": apply,
            "planned": {"create": 0, "update": 0, "unchanged": 0, "skip": 0},
            "done": {"created": 0, "updated": 0, "unchanged": 0, "failed": 0},
            "created_ids": [], "updated_ids": [],
            "errors": [], "diffs": [], "items": [],
        }
        actions = self.plan(rows)
        creates: list[tuple[dict, Product, dict]] = []
        updates: list[tuple[dict, Product, dict, int]] = []

        for act in actions:
            product: Product = act["product"]
            row = act["row"]
            report["planned"][act["action"]] += 1
            item = {
                "source_url": product.source_url,
                "title": product.title,
                "price": product.price,
                "sale_price": product.sale_price,
                "currency": product.currency,
                "action": act["action"],
                "missing": product.missing_fields(),
                "sku": product.wc_sku(),
            }
            if act["action"] == "skip":
                item["reason"] = act["reason"]
                report["done"]["failed"] += 1
                report["errors"].append(f"skip {product.source_url}: {act['reason']}")
            elif act["action"] == "unchanged":
                report["done"]["unchanged"] += 1
            elif not apply:
                item["diff"] = act.get("diff", {})
                if act.get("diff"):
                    report["diffs"].append(
                        {"source_url": product.source_url, "diff": act["diff"]})
            report["items"].append(item)
            if not apply:
                continue
            if act["action"] == "create":
                creates.append((row, product, {}))
            elif act["action"] == "update":
                updates.append((row, product, act.get("diff", {}), row["wc_id"]))

        if not apply:
            report["dry_run_note"] = "no API calls made (dry-run)"
            return report

        assert self.client is not None, "apply requires a WooCommerce client"
        category_ids: dict[str, int] = {}
        try:
            category_ids = self.client.categories()
        except WCError as exc:
            report["errors"].append(f"categories list failed: {exc}")

        # reconcile creates that actually already exist in WC (by sku)
        still_create: list[tuple[dict, Product, dict]] = []
        for row, product, _ in creates:
            try:
                found = self.client.find_by_sku(product.wc_sku())
            except WCError as exc:
                report["errors"].append(f"sku lookup failed: {exc}")
                found = None
            if found and found.get("id"):
                updates.append((row, product, {}, int(found["id"])))
                report["planned"]["create"] -= 1
                report["planned"]["update"] += 1
            else:
                still_create.append((row, product, {}))
        creates = still_create

        # create batches
        for chunk in _chunks(creates, self.cfg.batch_size):
            payloads = []
            keep = []
            for row, product, _ in chunk:
                img_srcs = self._resolve_images(product, report)
                payloads.append(self._payload_for(product, category_ids, img_srcs))
                keep.append((row, product))
            try:
                resp = self.client.batch(create=payloads)
                created = resp.get("create") if isinstance(resp, dict) else None
                if not isinstance(created, list):
                    raise WCError(f"unexpected batch response: {resp}")
                for (row, product), payload, item in zip(keep, payloads, created):
                    if isinstance(item, dict) and item.get("id"):
                        self.store.set_import(
                            product.source_site, product.source_url,
                            int(item["id"]), payload)
                        report["done"]["created"] += 1
                        report["created_ids"].append(int(item["id"]))
                    else:
                        report["done"]["failed"] += 1
                        report["errors"].append(
                            f"create {product.source_url}: {json.dumps(item, ensure_ascii=False)[:200]}")
            except WCError as exc:
                # fallback: one by one
                for row, product in keep:
                    try:
                        img_srcs = self._resolve_images(product, report)
                        payload = self._payload_for(product, category_ids, img_srcs)
                        made = self.client.create_product(payload)
                        self.store.set_import(
                            product.source_site, product.source_url,
                            int(made["id"]), payload)
                        report["done"]["created"] += 1
                        report["created_ids"].append(int(made["id"]))
                    except WCError as exc2:
                        report["done"]["failed"] += 1
                        report["errors"].append(f"create {product.source_url}: {exc2}")
                if not keep:
                    report["errors"].append(str(exc))

        # update batches
        for chunk in _chunks(updates, self.cfg.batch_size):
            payloads = []
            keep = []
            for row, product, _, wc_id in chunk:
                img_srcs = self._resolve_images(product, report)
                payload = self._payload_for(product, category_ids, img_srcs)
                payload["id"] = wc_id
                payloads.append(payload)
                keep.append((row, product, wc_id))
            try:
                resp = self.client.batch(update=payloads)
                updated = resp.get("update") if isinstance(resp, dict) else None
                if not isinstance(updated, list):
                    raise WCError(f"unexpected batch response: {resp}")
                for (row, product, wc_id), payload, item in zip(keep, payloads, updated):
                    if isinstance(item, dict) and item.get("id"):
                        self.store.set_import(
                            product.source_site, product.source_url,
                            int(item["id"]), payload)
                        report["done"]["updated"] += 1
                        report["updated_ids"].append(int(item["id"]))
                    else:
                        report["done"]["failed"] += 1
                        report["errors"].append(
                            f"update {product.source_url}: {json.dumps(item, ensure_ascii=False)[:200]}")
            except WCError:
                for row, product, wc_id in keep:
                    try:
                        img_srcs = self._resolve_images(product, report)
                        payload = self._payload_for(product, category_ids, img_srcs)
                        payload["id"] = wc_id
                        made = self.client.update_product(wc_id, payload)
                        self.store.set_import(
                            product.source_site, product.source_url,
                            int(made.get("id", wc_id)), payload)
                        report["done"]["updated"] += 1
                        report["updated_ids"].append(int(made.get("id", wc_id)))
                    except WCError as exc2:
                        report["done"]["failed"] += 1
                        report["errors"].append(f"update {product.source_url}: {exc2}")

        return report


def _chunks(items: list, size: int):
    size = max(1, int(size or 20))
    for i in range(0, len(items), size):
        yield items[i:i + size]
