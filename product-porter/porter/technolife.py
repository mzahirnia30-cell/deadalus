"""TechnoLife source adapter: product JSON-LD -> StoreProduct.

TechnoLife is not WooCommerce, but every product page carries JSON-LD
(``@type: Product``) with an ``AggregateOffer``. Discovery walks the brand
listing page(s) configured in ``discovery.listing_urls`` (e.g. ``/brand/delonghi``),
so we only read the subset we care about. Their ``robots.txt`` blocks named AI
crawlers and account/cart paths; listing and product pages are allowed for a
generic client, and we still filter every URL through ``RobotsCache``.

Prices come as IRR (Rial); ``price_divisor`` on the site config converts them to
the market currency (10 Rial = 1 Toman).
"""

from __future__ import annotations

import re
from urllib.parse import urljoin, urlparse

from lxml import html as lxml_html

from .config import SiteCfg
from .extract import _image_list, _is_product, _parse_json_blocks
from .wcstore import StoreProduct, extract_models, primary_model

PRODUCT_LINK_RE = re.compile(r'href="([^"]*?/product-\d+/[^"]*)"')
DEFAULT_INCLUDE = r"/product-\d+/"
DEFAULT_MAX_URLS = 120


def product_links(listing_html: str, base_url: str, include: str = "",
                  exclude: str = "") -> list[str]:
    """Absolute, deduped product URLs from a listing page."""
    out: list[str] = []
    for href in PRODUCT_LINK_RE.findall(listing_html or ""):
        url = urljoin(base_url, href).split("#")[0]
        path = urlparse(url).path
        if include and not re.search(include, url):
            continue
        if exclude and re.search(exclude, url):
            continue
        if path and url not in out:
            out.append(url)
    return out



def _price_from_offers(offers) -> tuple[float | None, str]:
    """Cheapest current offer price + currency.

    AggregateOffer carries ``lowPrice``/``highPrice`` for the *same* product
    across its offer list; we want the cheapest one (and the cheapest nested
    offer when the list is inline). The generic offer parser in ``extract``
    prefers highPrice (regular price), which is wrong for market comparison.
    """
    if isinstance(offers, list):
        offers = offers[0] if offers else None
    if not isinstance(offers, dict):
        return None, ""
    currency = str(offers.get("priceCurrency") or "")
    nested = offers.get("offers")
    if isinstance(nested, list) and nested:
        prices = [o.get("price") for o in nested if isinstance(o, dict)]
        prices = [p for p in prices if p not in (None, "")]
        if prices:
            try:
                return min(float(p) for p in prices), currency
            except (TypeError, ValueError):
                pass
    for key in ("lowPrice", "price"):
        value = offers.get(key)
        if value not in (None, ""):
            try:
                return float(value), currency
            except (TypeError, ValueError):
                continue
    return None, currency

def parse_product_page(html_text: str, url: str = "", store: str = "",
                       price_divisor: float = 1.0) -> StoreProduct | None:
    """JSON-LD Product -> StoreProduct (None when the page has no product data)."""
    try:
        tree = lxml_html.fromstring(html_text or "<html></html>")
    except Exception:
        return None
    for obj in _parse_json_blocks(tree):
        if not _is_product(obj):
            continue
        name = str(obj.get("name") or "").strip()
        if not name:
            continue
        price, currency = _price_from_offers(obj.get("offers"))
        if price is not None and price_divisor and price_divisor != 1:
            price = price / float(price_divisor)
            currency = "IRT"      # normalised into market currency
        images = _image_list(obj.get("image"))
        return StoreProduct(
            store=store,
            id=int(obj.get("sku") or 0) if str(obj.get("sku") or "").isdigit() else 0,
            name=name,
            sku=str(obj.get("sku") or ""),
            price=price,
            currency=currency,
            permalink=url,
            image=images[0] if images else "",
            model=primary_model(name),
        )
    return None


def fetch_products(site: SiteCfg, fetcher, robots=None, price_divisor: float | None = None
                   ) -> tuple[list[StoreProduct], dict]:
    """Read the configured brand listings, then parse each product page."""
    d = site.discovery
    divisor = site.price_divisor if price_divisor is None else price_divisor
    include = d.include or DEFAULT_INCLUDE
    meta: dict = {"listings": 0, "urls": 0, "parsed": 0, "errors": [],
                  "no_data": 0, "no_price": 0, "skipped_robots": 0,
                  "models": 0, "price_divisor": divisor}
    products: list[StoreProduct] = []
    urls: list[str] = []

    seeds = [urljoin(site.base_url + "/", u) if "://" not in u else u
             for u in (d.listing_urls or [])]
    if not seeds:
        meta["errors"].append("no discovery.listing_urls configured")
        return products, meta

    for seed in seeds[: max(1, d.max_pages)]:
        if robots is not None and not robots.allowed(seed):
            meta["skipped_robots"] += 1
            continue
        try:
            resp = fetcher.get(seed)
        except Exception as exc:
            meta["errors"].append(f"{seed}: {exc}")
            continue
        if not resp.ok:
            meta["errors"].append(f"{seed}: HTTP {resp.status}")
            continue
        meta["listings"] += 1
        for url in product_links(resp.text, seed, include, d.exclude):
            if url not in urls:
                urls.append(url)

    cap = min(d.max_urls or DEFAULT_MAX_URLS, DEFAULT_MAX_URLS)
    for url in urls[:cap]:
        if robots is not None and not robots.allowed(url):
            meta["skipped_robots"] += 1
            continue
        try:
            resp = fetcher.get(url)
        except Exception as exc:
            meta["errors"].append(f"{url}: {exc}")
            continue
        if not resp.ok:
            meta["errors"].append(f"{url}: HTTP {resp.status}")
            continue
        product = parse_product_page(resp.text, url=url, store=site.name,
                                     price_divisor=divisor)
        if product is None:          # no Product JSON-LD on the page
            meta["no_data"] += 1
            continue
        if product.price is None:    # product listed but no offer (out of stock)
            meta["no_price"] += 1
            continue
        products.append(product)

    meta["urls"] = len(urls)
    meta["parsed"] = len(products)
    meta["models"] = len({m for p in products for m in extract_models(p.name)})
    return products, meta
