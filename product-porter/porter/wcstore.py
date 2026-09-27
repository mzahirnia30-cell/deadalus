"""Read any WooCommerce store through its public Store API.

Most Iranian shops (ours included) run WooCommerce, where
``/wp-json/wc/store/v1/products`` is public: name, price, images, categories,
sku — no auth, no HTML scraping. That makes a neighbouring store a first-class
price source for product-porter.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

STORE_API = "/wp-json/wc/store/v1/products"

# model tokens like ECAM310.80.SB, EC 685, BCO431.S, EXAM440.55, ETAM29.660
MODEL_RE = re.compile(
    r"\b([A-Za-z]{2,6}[\s-]?\d{2,4}(?:[.\-/][A-Za-z0-9]{1,4}){0,3})\b"
)


@dataclass
class StoreProduct:
    store: str = ""
    id: int = 0
    name: str = ""
    sku: str = ""
    price: float | None = None
    regular_price: float | None = None
    sale_price: float | None = None
    currency: str = ""
    permalink: str = ""
    categories: list[str] = field(default_factory=list)
    image: str = ""
    model: str = ""

    def to_row(self) -> dict:
        return {
            "id": self.id,
            "name": self.name,
            "sku": self.sku,
            "model": self.model,
            "price": self.price,
            "currency": self.currency,
            "permalink": self.permalink,
            "store": self.store,
        }


def normalize_model(token: str) -> str:
    """ECAM 310.80.SB -> ECAM310.80 | BCO431.S -> BCO431 | ec 685 -> EC685."""
    s = token.upper().replace(" ", "").replace("-", "").replace("/", ".")
    parts = s.split(".")
    while len(parts) > 1 and parts[-1].isalpha():
        parts.pop()
    return ".".join(parts)


def extract_models(title: str) -> list[str]:
    out: list[str] = []
    for m in MODEL_RE.finditer(title or ""):
        key = normalize_model(m.group(1))
        if key and key not in out:
            out.append(key)
    return out


def primary_model(title: str) -> str:
    models = extract_models(title)
    return models[0] if models else ""


def _num(value) -> float | None:
    if value in (None, ""):
        return None
    try:
        return float(value)
    except (TypeError, ValueError):
        return None


def parse_store_product(item: dict, store: str = "") -> StoreProduct:
    prices = item.get("prices") or {}
    try:
        minor = int(prices.get("currency_minor_unit") or 0)
    except (TypeError, ValueError):
        minor = 0
    scale = float(10 ** minor)

    def scaled(key: str) -> float | None:
        v = _num(prices.get(key))
        return None if v is None else v / scale

    images = item.get("images") or []
    first_image = ""
    if images and isinstance(images[0], dict):
        first_image = images[0].get("src") or ""
    cats = [c.get("name", "") for c in (item.get("categories") or [])
            if isinstance(c, dict) and c.get("name")]
    name = item.get("name") or ""
    return StoreProduct(
        store=store,
        id=int(item.get("id") or 0),
        name=name,
        sku=item.get("sku") or "",
        price=scaled("price"),
        regular_price=scaled("regular_price"),
        sale_price=scaled("sale_price"),
        currency=prices.get("currency_code") or "",
        permalink=item.get("permalink") or "",
        categories=cats,
        image=first_image,
        model=primary_model(name),
    )


def fetch_store_products(base_url: str, fetcher, store: str = "",
                         store_api: str = STORE_API, per_page: int = 100,
                         max_pages: int = 60, limit: int | None = None
                         ) -> tuple[list[StoreProduct], dict]:
    """Read a store's public catalog (paginated). Never raises for HTTP issues."""
    base = base_url.rstrip("/")
    out: list[StoreProduct] = []
    meta: dict = {"pages": 0, "total": None, "count": 0, "errors": []}
    page = 1
    while page <= max_pages:
        url = f"{base}{store_api}?per_page={per_page}&page={page}"
        try:
            resp = fetcher.get(url)
        except Exception as exc:  # network failure -> report, never crash
            meta["errors"].append(f"{url}: {exc}")
            break
        if resp.status == 400 and page > 1:
            break  # WooCommerce answers 400 past the last page
        if not resp.ok:
            meta["errors"].append(f"{url}: HTTP {resp.status}")
            break
        try:
            items = json.loads(resp.text)
        except json.JSONDecodeError:
            meta["errors"].append(f"{url}: invalid JSON")
            break
        if not isinstance(items, list) or not items:
            break
        meta["pages"] = page
        if meta["total"] is None:
            total = (resp.headers or {}).get("X-WP-Total")
            if total and str(total).strip().isdigit():
                meta["total"] = int(total)
        for item in items:
            if isinstance(item, dict) and item.get("name"):
                out.append(parse_store_product(item, store))
        if limit and len(out) >= limit:
            break
        if len(items) < per_page:
            break
        page += 1
    if limit:
        out = out[:limit]
    meta["count"] = len(out)
    return out, meta
