from pathlib import Path

from porter import pricesync, technolife
from porter.config import load_config
from porter.httpclient import FakeFetcher, RobotsCache
from tests.conftest import write_config

FX = Path(__file__).parent / "fixtures" / "technolife"


def body(name: str) -> str:
    return (FX / name).read_text(encoding="utf-8")


def test_product_links_filters_dedupes_and_absolutizes():
    links = technolife.product_links(body("brand.html"), "https://tl.test",
                                     r"/product-\d+/")
    assert links == [
        "https://tl.test/product-111/delonghi-ecam-290-85",
        "https://tl.test/product-222/delonghi-ecam-290-81",
        "https://tl.test/product-333/delonghi-junk",
    ]


def test_parse_uses_cheapest_nested_offer_and_divisor():
    p = technolife.parse_product_page(
        body("p-111.html"), url="https://tl.test/product-111/x",
        store="tl", price_divisor=10)
    assert p.price == 16_800_000          # 168,000,000 IRR / 10
    assert p.currency == "IRT"
    assert p.model == "ECAM290.85" and p.sku == "111"
    assert p.image == "https://tl.test/img/ecam290-85.jpg"
    assert p.permalink.endswith("/product-111/x") and p.store == "tl"


def test_parse_falls_back_to_low_price_not_high_price():
    p = technolife.parse_product_page(body("p-222.html"), price_divisor=10)
    assert p.price == 12_000_000          # lowPrice, never highPrice
    assert p.model == "ECAM290.81"


def test_parse_without_jsonld_returns_none():
    assert technolife.parse_product_page(body("p-333.html")) is None
    assert technolife.parse_product_page("") is None


def _technolife_cfg(tmp_path):
    sites = {
        "tl": {
            "base_url": "https://tl.test", "price_divisor": 10,
            "default_currency": "IRT",
            "discovery": {"mode": "technolife", "listing_urls": ["/brand/delonghi"],
                          "include": r"/product-\d+/", "max_pages": 2,
                          "max_urls": 10},
        }
    }
    write_config(tmp_path, extra={"sites": sites,
                                  "price_sync": {"sources": ["tl"], "policy": "median"}})
    return load_config(tmp_path / "config.json")


def _routes(disallow: str = "") -> dict:
    robots = "User-agent: *\n" + (f"Disallow: {disallow}\n" if disallow else "Allow: /\n")
    return {
        "https://tl.test/robots.txt": (200, robots),
        "https://tl.test/brand/delonghi": (200, body("brand.html")),
        "https://tl.test/product-111/": (200, body("p-111.html")),
        "https://tl.test/product-222/": (200, body("p-222.html")),
        "https://tl.test/product-333/": (200, body("p-333.html")),
    }


def test_fetch_products_reads_listing_then_pages(tmp_path):
    cfg = _technolife_cfg(tmp_path)
    fetcher = FakeFetcher(_routes())
    products, meta = technolife.fetch_products(cfg.site("tl"), fetcher,
                                               robots=RobotsCache(fetcher))
    assert sorted(p.model for p in products) == ["ECAM290.81", "ECAM290.85"]
    assert all(p.store == "tl" and p.currency == "IRT" for p in products)
    assert meta["listings"] == 1 and meta["urls"] == 3 and meta["parsed"] == 2
    assert meta["no_data"] == 1 and meta["no_price"] == 0
    assert meta["price_divisor"] == 10 and meta["errors"] == []


def test_fetch_products_respects_robots(tmp_path):
    cfg = _technolife_cfg(tmp_path)
    fetcher = FakeFetcher(_routes(disallow="/product-222/"))
    products, meta = technolife.fetch_products(cfg.site("tl"), fetcher,
                                               robots=RobotsCache(fetcher))
    assert [p.model for p in products] == ["ECAM290.85"]
    assert meta["skipped_robots"] == 1


def test_fetch_products_counts_product_pages_without_offer_price(tmp_path):
    """In-stock-ness matters: a Product with offers=null is skipped, counted."""
    cfg = _technolife_cfg(tmp_path)
    routes = _routes()
    routes["https://tl.test/brand/delonghi"] = (
        200, '<a href="/product-444/delonghi-ecam300">x</a>')
    routes["https://tl.test/product-444/"] = (200, body("p-444.html"))
    fetcher = FakeFetcher(routes)
    products, meta = technolife.fetch_products(cfg.site("tl"), fetcher,
                                               robots=RobotsCache(fetcher))
    assert products == []
    assert meta["no_price"] == 1 and meta["no_data"] == 0 and meta["parsed"] == 0


def test_fetch_products_without_listing_urls_reports_error(tmp_path):
    cfg = _technolife_cfg(tmp_path)
    site = cfg.site("tl")
    site.discovery.listing_urls = []
    products, meta = technolife.fetch_products(site, FakeFetcher({}))
    assert products == [] and meta["errors"]


def test_collect_market_routes_technolife_through_registry(tmp_path):
    cfg = _technolife_cfg(tmp_path)
    fetcher = FakeFetcher(_routes())
    products, meta = pricesync.collect_market(cfg, fetcher, ["tl"],
                                              robots=RobotsCache(fetcher))
    assert len(products) == 2
    assert meta["tl"]["parsed"] == 2 and meta["tl"]["price_divisor"] == 10


def test_registry_lists_both_adapters():
    assert sorted(pricesync.ADAPTERS) == ["technolife", "wc_store"]
