"""Tiered product extraction: JSON-LD -> embedded JSON -> spec tables -> selectors -> LLM.

Each tier fills the fields it can; the first tier to produce a non-empty value
wins for that field. Selector statistics are recorded on *every* run (even when
a higher tier won) so profiles keep learning.

The spec-table tier reads structured spec blocks that JSON-LD never carries:
WooCommerce ``shop_attributes`` tables, the destination's ``product-fields-item``
div blocks, Elementor/Woodmart feature lists and ``<dl>`` definition lists.
Rows become ordered ``spec_fields`` ([{name, value}]) plus a merged ``attributes``
dict, and the destination short-description HTML is rebuilt from them.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass, field

from . import css
from .normalize import html_to_text

TIERS = ("jsonld", "embedded", "spectable", "selectors", "llm")

SINGLE_FIELDS = (
    "title", "price", "sale_price", "description", "short_description", "categories",
    "brand", "availability", "rating", "review_count", "sku", "currency",
)


@dataclass
class Extraction:
    fields: dict = field(default_factory=dict)
    sources: dict = field(default_factory=dict)      # field -> tier
    selector_stats: dict = field(default_factory=dict)  # field -> bool
    issues: list[str] = field(default_factory=list)

    def filled(self) -> dict:
        return {k: v for k, v in self.fields.items() if v not in (None, "", [], {})}


# ---------------------------------------------------------------- JSON-LD tier

def _parse_json_blocks(tree) -> list:
    out = []
    for node in tree.xpath('//script[contains(@type,"ld+json")]'):
        text = (node.text or "").strip()
        if not text:
            continue
        try:
            data = json.loads(text)
        except json.JSONDecodeError:
            start, end = text.find("{"), text.rfind("}")
            if start >= 0 and end > start:
                try:
                    data = json.loads(text[start:end + 1])
                except json.JSONDecodeError:
                    continue
            else:
                continue
        out.extend(data if isinstance(data, list) else [data])
    # expand @graph
    expanded = []
    for obj in out:
        if isinstance(obj, dict) and isinstance(obj.get("@graph"), list):
            expanded.extend(obj["@graph"])
        expanded.append(obj)
    return [o for o in expanded if isinstance(o, dict)]


def _is_product(obj: dict) -> bool:
    t = obj.get("@type", "")
    types = t if isinstance(t, list) else [t]
    return any(str(x).lower().endswith("product") for x in types)


def _brand(value) -> str:
    if isinstance(value, str):
        return value
    if isinstance(value, dict):
        return str(value.get("name") or "")
    if isinstance(value, list) and value:
        return _brand(value[0])
    return ""


def _image_list(value) -> list[str]:
    if not value:
        return []
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        url = value.get("url") or value.get("contentUrl") or value.get("thumbnail") or ""
        return [url] if url else []
    if isinstance(value, list):
        out: list[str] = []
        for item in value:
            out.extend(_image_list(item))
        return out
    return []


def _offer_fields(offers) -> dict:
    if isinstance(offers, dict) and isinstance(offers.get("offers"), (dict, list)):
        inner = offers["offers"]
        if isinstance(inner, dict):
            offers = inner
        elif inner:
            offers = inner[0] if isinstance(inner[0], dict) else None
    if isinstance(offers, list):
        offers = next((o for o in offers if isinstance(o, dict)), None)
    if not isinstance(offers, dict):
        return {}
    out = {}
    if offers.get("price") is not None:
        out["price"] = offers["price"]
    elif offers.get("lowPrice") is not None:
        out["price"] = offers["lowPrice"]
    if offers.get("highPrice") is not None and "price" in out:
        try:
            if float(str(offers["highPrice"]).replace(",", "")) > float(str(out["price"]).replace(",", "")):
                out["sale_price"] = out["price"]
                out["price"] = offers["highPrice"]
        except (TypeError, ValueError):
            pass
    if offers.get("priceCurrency"):
        out["currency"] = offers["priceCurrency"]
    if offers.get("availability"):
        out["availability"] = str(offers["availability"])
    return out


def from_jsonld(tree) -> dict:
    for obj in _parse_json_blocks(tree):
        if not _is_product(obj):
            continue
        out: dict = {
            "title": obj.get("name") or "",
            "brand": _brand(obj.get("brand")),
            "images": _image_list(obj.get("image")),
            "description": obj.get("description") or "",
            "categories": obj.get("category") or "",
            "sku": obj.get("sku") or obj.get("gtin13") or obj.get("mpn") or "",
        }
        out.update(_offer_fields(obj.get("offers")))
        rating = obj.get("aggregateRating") or {}
        if isinstance(rating, dict):
            out["rating"] = rating.get("ratingValue")
            out["review_count"] = (
                rating.get("reviewCount")
                or rating.get("ratingCount")
                or rating.get("userRatingCount")
            )
        attrs = {}
        for prop in obj.get("additionalProperty") or []:
            if isinstance(prop, dict) and prop.get("name"):
                attrs[str(prop["name"])] = str(prop.get("value", ""))
        if attrs:
            out["attributes"] = attrs
        if any(out.get(k) not in (None, "", []) for k in ("title", "price", "images")):
            return out
    return {}


# ----------------------------------------------------------- embedded JSON tier

_TITLE_KEYS = ("title", "name", "productName", "productTitle")
_PRICE_KEYS = ("price", "currentPrice", "salePrice", "finalPrice", "sellingPrice", "amount")
_REGULAR_KEYS = ("compareAtPrice", "oldPrice", "regularPrice", "listPrice", "wasPrice")
_IMAGE_KEYS = ("images", "image", "gallery", "imageUrls", "media")
_DESC_KEYS = ("description", "shortDescription", "summary", "details")
_BRAND_KEYS = ("brand", "vendor", "manufacturer")
_CAT_KEYS = ("category", "categories", "breadcrumb")
_AVAIL_KEYS = ("availability", "stockStatus", "inventoryQuantity", "inStock")
_RATING_KEYS = ("rating", "averageRating", "score", "rate")
_REVIEW_KEYS = ("reviewCount", "reviewsCount", "ratingCount", "totalReviews")


def _first(d: dict, keys) -> object:
    for k in keys:
        if k in d and d[k] not in (None, "", [], {}):
            return d[k]
    return None


def _score(d: dict) -> int:
    if not isinstance(d, dict):
        return -1
    score = 0
    if _first(d, _TITLE_KEYS) is not None:
        score += 3
    if _first(d, _PRICE_KEYS) is not None:
        score += 3
    if _first(d, _IMAGE_KEYS) is not None:
        score += 2
    for keys, pts in ((_DESC_KEYS, 1), (_BRAND_KEYS, 1), (_CAT_KEYS, 1),
                      (_AVAIL_KEYS, 1), (_RATING_KEYS, 1), (_REVIEW_KEYS, 1)):
        if _first(d, keys) is not None:
            score += pts
    if any(k in d for k in ("sku", "article", "productId")):
        score += 1
    return score


def _as_brand(value) -> str:
    if isinstance(value, dict):
        return str(value.get("name") or value.get("title") or "")
    if isinstance(value, list):
        return _as_brand(value[0]) if value else ""
    return str(value) if value else ""


def _as_images(value) -> list[str]:
    if isinstance(value, str):
        return [value]
    if isinstance(value, dict):
        url = value.get("url") or value.get("src") or value.get("large") or value.get("original")
        return [url] if url else []
    if isinstance(value, list):
        out: list[str] = []
        for v in value:
            out.extend(_as_images(v))
        return out
    return []


def _as_text(value) -> str:
    if isinstance(value, (dict, list)):
        return ""
    return str(value or "")


def _map_embedded(d: dict) -> dict:
    out: dict = {}
    title = _first(d, _TITLE_KEYS)
    if title is not None and not isinstance(title, (dict, list)):
        out["title"] = title
    current = _first(d, _PRICE_KEYS)
    regular = _first(d, _REGULAR_KEYS)
    if current is not None:
        cur_n, reg_n = current, regular
        try:
            if regular is not None and float(str(regular).replace(",", "")) > float(str(current).replace(",", "")):
                out["price"] = regular
                out["sale_price"] = current
            else:
                out["price"] = current
                if regular is not None:
                    out["sale_price"] = regular
        except (TypeError, ValueError):
            out["price"] = current
    images = _first(d, _IMAGE_KEYS)
    if images is not None:
        out["images"] = _as_images(images)
    desc = _first(d, _DESC_KEYS)
    if desc is not None:
        out["description"] = _as_text(desc)
    brand = _first(d, _BRAND_KEYS)
    if brand is not None:
        out["brand"] = _as_brand(brand)
    cats = _first(d, _CAT_KEYS)
    if cats is not None:
        out["categories"] = cats
    avail = _first(d, _AVAIL_KEYS)
    if avail is not None:
        if isinstance(avail, bool):
            out["availability"] = "instock" if avail else "outofstock"
        else:
            out["availability"] = avail
    rating = _first(d, _RATING_KEYS)
    if isinstance(rating, dict):
        rating = rating.get("value") or rating.get("average")
    out["rating"] = rating
    reviews = _first(d, _REVIEW_KEYS)
    out["review_count"] = reviews
    out["sku"] = d.get("sku") or d.get("article") or d.get("productId") or ""
    cur = _first(d, ("currency", "currencyCode", "priceCurrency"))
    if isinstance(cur, str):
        out["currency"] = cur
    attrs = d.get("attributes") or d.get("specs") or d.get("properties")
    if isinstance(attrs, dict):
        out["attributes"] = attrs
    return out


def from_embedded(tree) -> dict:
    scripts = tree.xpath('//script[@id="__NEXT_DATA__" or contains(@type,"application/json")]')
    best: dict = {}
    best_score = 0
    scanned = 0
    for node in scripts:
        text = (node.text or "").strip()
        if not text or len(text) > 5_000_000:
            continue
        try:
            data = json.loads(text)
        except json.JSONDecodeError:
            continue
        stack = [data]
        while stack and scanned < 20000:
            cur = stack.pop()
            scanned += 1
            if isinstance(cur, dict):
                s = _score(cur)
                if s > best_score:
                    best_score, best = s, cur
                stack.extend(cur.values())
            elif isinstance(cur, list):
                stack.extend(cur)
    if best_score >= 5:
        return _map_embedded(best)
    return {}


# ---------------------------------------------------------- spec-table tier

# Row-shaped selectors, tried in order. Each match yields (name, value) text.
_SPEC_ROW_XPATHS = (
    # WooCommerce default attributes table
    '//table[contains(@class,"shop_attributes")]//tr',
    # destination theme spec blocks (see wp-plugin/kilo-spec-bridge/SITE-MAP.md)
    '//*[contains(@class,"product-fields-item")]',
    # generic definition lists
    '//dl',
    # two-column spec tables (first cell = name, second = value)
    '//table[contains(@class,"spec") or contains(@class,"attribute")'
    ' or contains(@class,"feature") or contains(@class,"characteristic")]//tr',
)


def _clean_cell(text: str) -> str:
    return re.sub(r"\s+", " ", html_to_text(text or "")).strip()


def _row_from_tr(tr) -> tuple[str, str] | None:
    cells = tr.xpath('./th|./td')
    if len(cells) < 2:
        return None
    name = _clean_cell(cells[0].text_content())
    value = _clean_cell(" ".join(c.text_content() for c in cells[1:]))
    if not name or not value or len(name) > 120 or len(value) > 500:
        return None
    return name, value


def _row_from_fields_item(node) -> tuple[str, str] | None:
    name_el = node.xpath('.//*[contains(@class,"product-fields-item-name")]')
    value_el = node.xpath('.//*[contains(@class,"product-fields-item-value")]')
    if name_el and value_el:
        name = _clean_cell(name_el[0].text_content())
        value = _clean_cell(value_el[0].text_content())
        if name and value and len(name) <= 120 and len(value) <= 500:
            return name, value
    return None


def _rows_from_dl(dl) -> list[tuple[str, str]]:
    out: list[tuple[str, str]] = []
    dts = dl.xpath('./dt')
    dds = dl.xpath('./dd')
    for dt, dd in zip(dts, dds):
        name, value = _clean_cell(dt.text_content()), _clean_cell(dd.text_content())
        if name and value and len(name) <= 120 and len(value) <= 500:
            out.append((name, value))
    return out


def spec_rows(tree) -> list[tuple[str, str]]:
    """Ordered, deduped (name, value) spec rows from every known block shape."""
    out: list[tuple[str, str]] = []
    seen: set[str] = set()
    for xpath in _SPEC_ROW_XPATHS:
        try:
            nodes = tree.xpath(xpath)
        except Exception:
            continue
        for node in nodes:
            tag = (getattr(node, "tag", "") or "").lower()
            if "product-fields-item" in (node.get("class") or ""):
                row = _row_from_fields_item(node)
                rows = [row] if row else []
            elif tag == "dl":
                rows = _rows_from_dl(node)
            else:
                row = _row_from_tr(node)
                rows = [row] if row else []
            for row in rows:
                if row is None:
                    continue
                key = row[0].lower()
                if key not in seen:
                    seen.add(key)
                    out.append(row)
    return out


def spec_short_description(rows: list[tuple[str, str]] | list[dict]) -> str:
    """Rebuild the destination's ``product-fields-item`` spec HTML from rows."""
    from html import escape as _escape

    norm: list[tuple[str, str]] = []
    for r in rows or []:
        if isinstance(r, dict):
            name, value = str(r.get("name") or ""), str(r.get("value") or "")
        else:
            name, value = str(r[0]), str(r[1])
        if name.strip() and value.strip():
            norm.append((name.strip(), value.strip()))
    parts = [
        '<div class="product-fields-item">'
        f'<div class="product-fields-item-name">{_escape(n)}</div>'
        f'<div class="product-fields-item-value">{_escape(v)}</div>'
        "</div>"
        for n, v in norm
    ]
    return "\n".join(parts)


def from_spectable(tree) -> dict:
    rows = spec_rows(tree)
    if not rows:
        return {}
    return {
        "spec_fields": [{"name": n, "value": v} for n, v in rows],
        "attributes": {n: v for n, v in rows},
        "short_description": spec_short_description(rows),
    }


# ------------------------------------------------------------- selector tier

def _node_value(node, attr: str, multi: bool = False):
    def one(n) -> str:
        if attr:
            return (n.get(attr) or "").strip()
        # attribute preference for media-ish nodes, text otherwise
        for a in ("src", "data-src", "content", "href"):
            if n.get(a):
                v = n.get(a)
                if n.tag == "source" and n.get("srcset"):
                    v = n.get("srcset").split(",")[0].strip().split(" ")[0]
                return v.strip()
        if n.get("srcset"):
            return n.get("srcset").split(",")[0].strip().split(" ")[0]
        return (n.text_content() or "").strip()

    if multi:
        return [v for v in (one(n) for n in node) if v]
    if not node:
        return ""
    return one(node[0])


def from_selectors(tree, profile: dict) -> tuple[dict, dict, list]:
    fields: dict = {}
    stats: dict = {}
    issues: list[str] = []
    selectors = profile.get("selectors") or {}
    attr_hints = profile.get("attr_hints") or {}
    for name, selector in selectors.items():
        if not selector:
            continue
        try:
            nodes = css.select(tree, selector)
        except Exception as exc:
            stats[name] = False
            issues.append(f"selector[{name}] error: {exc}")
            continue
        stats[name] = bool(nodes)
        if not nodes:
            continue
        if name == "images":
            fields["images"] = _node_value(nodes, attr_hints.get(name, "src"), multi=True)
        elif name == "review_count":
            fields["review_count"] = _node_value(nodes, attr_hints.get(name, ""))
        else:
            fields[name] = _node_value(nodes, attr_hints.get(name, ""))
    return fields, stats, issues


# ------------------------------------------------------------------ LLM tier

LLM_SYSTEM = (
    "You extract product data from e-commerce pages. "
    "Reply ONLY with a JSON object using these optional keys: "
    "title, price, sale_price, currency, brand, description, categories, "
    "availability, rating, review_count, sku, images. "
    "Prices are plain numbers. No markdown."
)


def from_llm(html_text: str, missing: list[str], cfg) -> dict:
    if cfg is None or not getattr(cfg, "enabled", False) or not getattr(cfg, "base_url", ""):
        return {}
    if not missing:
        return {}
    try:
        import requests
    except ImportError:
        return {}
    text = html_to_text(html_text)[:12000]
    payload = {
        "model": cfg.model or "gpt-4o-mini",
        "temperature": 0,
        "messages": [
            {"role": "system", "content": LLM_SYSTEM},
            {"role": "user", "content": f"Extract fields {missing} from:\n\n{text}"},
        ],
    }
    headers = {"Content-Type": "application/json"}
    if cfg.api_key:
        headers["Authorization"] = f"Bearer {cfg.api_key}"
    try:
        resp = requests.post(
            cfg.base_url.rstrip("/") + "/chat/completions",
            json=payload, headers=headers, timeout=60,
        )
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"]
    except Exception:
        return {}
    m = re.search(r"\{.*\}", content, flags=re.S)
    if not m:
        return {}
    try:
        data = json.loads(m.group(0))
    except json.JSONDecodeError:
        return {}
    return {k: v for k, v in data.items() if k in SINGLE_FIELDS or k == "images"}


# -------------------------------------------------------------------- pipeline

def _merge(merged: dict, sources: dict, new: dict, tier: str) -> None:
    for k, v in new.items():
        if v in (None, "", [], {}):
            continue
        if k not in merged or merged[k] in (None, "", [], {}):
            merged[k] = v
            sources[k] = tier
        elif k == "attributes" and isinstance(merged[k], dict) and isinstance(v, dict):
            # spec-table rows enrich JSON-LD additionalProperty instead of losing
            for ak, av in v.items():
                merged[k].setdefault(ak, av)


def _merge_spec_fields(merged: dict, sources: dict, new: dict, tier: str) -> None:
    rows = new.get("spec_fields") or []
    if rows and not merged.get("spec_fields"):
        merged["spec_fields"] = rows
        sources["spec_fields"] = tier
    _merge(merged, sources, {k: v for k, v in new.items() if k != "spec_fields"}, tier)


def extract(html_text: str, url: str = "", profile: dict | None = None,
            llm_cfg=None) -> Extraction:
    """Run all five tiers and return the merged extraction result."""
    from lxml import html as lxml_html

    profile = profile or {"selectors": {}, "attr_hints": {}}
    try:
        tree = lxml_html.fromstring(html_text)
    except Exception:
        tree = lxml_html.document_fromstring(html_text or "<html></html>")
    tree.make_links_absolute(url) if url else None

    result = Extraction()
    _merge(result.fields, result.sources, from_jsonld(tree), "jsonld")
    _merge(result.fields, result.sources, from_embedded(tree), "embedded")
    _merge_spec_fields(result.fields, result.sources, from_spectable(tree), "spectable")
    sel_fields, sel_stats, sel_issues = from_selectors(tree, profile)
    result.selector_stats = sel_stats
    result.issues.extend(sel_issues)
    _merge(result.fields, result.sources, sel_fields, "selectors")

    missing = [k for k in ("title", "price", "images", "description", "short_description", "brand")
               if result.fields.get(k) in (None, "", [], {})]
    if missing and llm_cfg is not None and getattr(llm_cfg, "enabled", False):
        llm_fields = from_llm(html_text, missing, llm_cfg)
        if llm_fields:
            _merge(result.fields, result.sources, llm_fields, "llm")
        else:
            result.issues.append("llm fallback failed or returned nothing")
    return result
