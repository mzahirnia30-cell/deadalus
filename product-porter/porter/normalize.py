"""Normalization: raw extracted fields -> canonical Product.

Handles Persian/Arabic digits, currency detection (تومان/ریال/$/€/£),
HTML -> clean text, category splitting, image absolutization and dedupe,
availability vocabulary, rating/review coercion.
"""

from __future__ import annotations

import re
from urllib.parse import urljoin

from .model import Product

_PERSIAN = str.maketrans("۰۱۲۳۴۵۶۷۸۹٠١٢٣٤٥٦٧٨٩", "01234567890123456789")
_NUM_RE = re.compile(r"[-+]?\d[\d,\u066c\u066b\u2019\s]*\.?\d*")

CURRENCY_TOKENS = [
    (r"تومان|toman|TOMAN", "TOMAN"),
    (r"ریال|rial|IRR", "IRR"),
    (r"€|EUR|یورو", "EUR"),
    (r"£|GBP", "GBP"),
    (r"\$|USD|دلار", "USD"),
]


def to_number(value) -> float | None:
    """Parse numbers from int/float/str, tolerant to Persian digits + separators."""
    if value is None or value == "":
        return None
    if isinstance(value, (int, float)):
        return float(value)
    s = str(value).translate(_PERSIAN)
    m = _NUM_RE.search(s)
    if not m:
        return None
    token = m.group(0)
    token = token.replace("\u066c", "").replace("\u2019", "").replace(",", "")
    token = token.replace(" ", "").replace("\u2013", "-")
    # strip trailing separators like "12."
    token = token.rstrip(",.")
    try:
        return float(token)
    except ValueError:
        return None


def detect_currency(*texts: str, default: str = "") -> str:
    blob = " ".join(t for t in texts if t)
    for pattern, code in CURRENCY_TOKENS:
        if re.search(pattern, blob, flags=re.I):
            return code
    return default


def html_to_text(value: str) -> str:
    if not value:
        return ""
    if "<" not in value:
        return re.sub(r"\s+", " ", value).strip()
    try:
        from lxml import html as lxml_html
        from lxml.html import tostring as _tostring

        fragment = lxml_html.fragment_fromstring(value, create_parent="div")
        for bad in fragment.xpath("//script|//style"):
            bad.getparent().remove(bad)
        text = fragment.text_content()
    except Exception:
        text = re.sub(r"<[^>]+>", " ", value)
    return re.sub(r"[ \t\r\f\v]+", " ", text).replace("\n\n", "\n").strip()


def split_categories(value) -> list[str]:
    if not value:
        return []
    if isinstance(value, (list, tuple)):
        out: list[str] = []
        for item in value:
            out.extend(split_categories(item))
        return out
    parts = re.split(r"\s*[»>|/›]\s*|\s+of\s+|\s*-\s*(?=[^\d])", str(value))
    seen, out = set(), []
    for p in parts:
        p = re.sub(r"\s+", " ", p).strip()
        if p and p.lower() not in seen:
            seen.add(p.lower())
            out.append(p)
    return out


def norm_availability(value) -> str:
    if not value:
        return ""
    s = str(value).strip().lower()
    s = s.rsplit("/", 1)[-1]
    # negative checks first: "ناموجود" contains "موجود", "unavailable" contains "available"
    if any(t in s for t in ("outofstock", "out of stock", "soldout", "sold out",
                            "ناموجود", "unavailable", "discontinued")):
        return "outofstock"
    if any(t in s for t in ("instock", "in stock", "موجود", "available")):
        return "instock"
    if s in ("preorder", "پیش‌فروش"):
        return "preorder"
    return ""


def clean_images(value, base_url: str) -> list[str]:
    if not value:
        return []
    items = value if isinstance(value, (list, tuple)) else [value]
    out: list[str] = []
    for item in items:
        if isinstance(item, dict):
            item = item.get("url") or item.get("src") or item.get("contentUrl") or ""
        if not isinstance(item, str) or not item.strip():
            continue
        url = urljoin(base_url, item.strip())
        if not url.startswith(("http://", "https://")):
            continue
        if url not in out:
            out.append(url)
    return out


def clean_title(value) -> str:
    return re.sub(r"\s+", " ", html_to_text(value or "")).strip()


def normalize(raw: dict, site_name: str, base_url: str, source_url: str,
              default_currency: str = "") -> Product:
    title = clean_title(raw.get("title", ""))
    price_text = raw.get("price")
    sale_text = raw.get("sale_price")
    price = to_number(price_text)
    sale = to_number(sale_text)
    if price is not None and sale is not None and sale >= price:
        price, sale = sale, price  # sale must be the lower one
    currency = (
        raw.get("currency")
        or detect_currency(
            str(price_text or ""), str(sale_text or ""), default=default_currency
        )
        or default_currency
    )
    description = html_to_text(raw.get("description", ""))
    short_description = (raw.get("short_description") or "").strip()
    if not short_description:
        # first paragraph of the description becomes the short one
        paras = [p.strip() for p in re.split(r"\n\s*\n", description) if p.strip()]
        short_description = paras[0] if paras else ""
    spec_rows = raw.get("spec_fields") or []
    if isinstance(spec_rows, dict):
        spec_rows = [{"name": k, "value": v} for k, v in spec_rows.items()]
    spec_rows = [r for r in spec_rows
                 if isinstance(r, dict) and r.get("name") and r.get("value")]
    if spec_rows and not short_description:
        from .extract import spec_short_description

        short_description = spec_short_description(spec_rows)
    rating = to_number(raw.get("rating"))
    reviews = to_number(raw.get("review_count"))
    attributes = raw.get("attributes") or {}
    if not isinstance(attributes, dict):
        attributes = {}

    return Product(
        source_site=site_name,
        source_url=source_url,
        source_sku=str(raw.get("sku") or "").strip(),
        title=title,
        brand=clean_title(raw.get("brand", "")),
        price=price,
        sale_price=sale,
        currency=currency,
        images=clean_images(raw.get("images"), base_url),
        description=description,
        short_description=short_description[:2000],
        categories=split_categories(raw.get("categories")),
        attributes={str(k): str(v) for k, v in attributes.items() if v not in (None, "")},
        spec_fields=spec_rows,
        availability=norm_availability(raw.get("availability")),
        rating=rating,
        review_count=int(reviews) if reviews is not None else None,
    )
