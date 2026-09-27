from pathlib import Path

from lxml import html as lh

from porter.extract import extract, from_embedded, from_jsonld, from_selectors

FIXTURE = Path(__file__).parent / "fixtures" / "site"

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


def page(name: str) -> str:
    return (FIXTURE / name).read_text(encoding="utf-8")


def profile_of(selectors: dict) -> dict:
    return {"selectors": dict(selectors), "attr_hints": {}}


# ------------------------------------------------------------------ JSON-LD

def test_jsonld_tier_full_fields():
    tree = lh.fromstring(page("p-jsonld.html"))
    raw = from_jsonld(tree)
    assert raw["title"] == "کفش ورزشی نایک ایرمکس"
    assert float(str(raw["price"]).replace(",", "")) == 1299000.0
    assert raw["currency"] == "TOMAN"
    assert raw["availability"] == "https://schema.org/InStock"
    assert raw["brand"] == "نایک"
    assert raw["images"] == ["img/shoe1.jpg", "img/shoe2.jpg"]
    assert raw["rating"] == 4.5
    assert raw["review_count"] == 12
    assert raw["sku"] == "NK-001"
    assert raw["categories"] == "کفش » مردانه"
    assert raw["attributes"] == {"سایز": "42"}


def test_jsonld_tier_absent_on_selector_page():
    tree = lh.fromstring(page("p-selectors.html"))
    assert from_jsonld(tree) == {}


# ---------------------------------------------------------------- embedded

def test_embedded_tier_next_data():
    tree = lh.fromstring(page("p-next.html"))
    raw = from_embedded(tree)
    assert raw["title"] == "کیف دوشی چرم طبیعی"
    assert float(raw["price"]) == 1150000.0        # regular (compareAt)
    assert float(raw["sale_price"]) == 890000.0    # current
    assert raw["images"] == ["img/bag1.jpg"]
    assert raw["brand"] == "چرم مشهد"
    assert raw["description"].startswith("کیف چرم اصل")
    assert raw["availability"] == "instock"        # bool mapped
    assert raw["rating"] == 4.8
    assert raw["review_count"] == 31
    assert raw["sku"] == "BAG-077"
    assert raw["categories"] == "کیف و کوله"


def test_embedded_absent_on_jsonld_page():
    tree = lh.fromstring(page("p-jsonld.html"))
    assert from_embedded(tree) == {}


# ---------------------------------------------------------------- selectors

def test_selector_tier():
    tree = lh.fromstring(page("p-selectors.html"))
    raw, stats, issues = from_selectors(tree, profile_of(DEMO_SELECTORS))
    assert raw["title"] == "چراغ مطالعه مینیمال"
    assert raw["price"] == "۴۵۰,۰۰۰ تومان"
    assert raw["sale_price"] == "۵۲۰,۰۰۰"
    assert raw["images"] == ["img/lamp1.jpg", "img/lamp2.jpg"]
    assert raw["description"].startswith("چراغ مطالعه با نور گرم")
    assert "روشنایی" in raw["categories"]
    assert raw["availability"] == "موجود در انبار"
    assert raw["brand"] == "برند آزمون"
    assert all(stats[f] for f in DEMO_SELECTORS)
    assert issues == []


def test_selector_miss_recorded():
    tree = lh.fromstring(page("p-selectors.html"))
    raw, stats, issues = from_selectors(
        tree, profile_of({"title": "h2.not-there"}))
    assert "title" not in raw
    assert stats["title"] is False
    assert issues == []


def test_broken_selector_reports_issue():
    tree = lh.fromstring(page("p-selectors.html"))
    _, stats, issues = from_selectors(tree, profile_of({"title": "div:hover"}))
    assert stats["title"] is False
    assert issues and "error" in issues[0]


# ---------------------------------------------------------------- pipelines

def test_pipeline_jsonld_wins_but_selector_stats_recorded():
    html = page("p-jsonld.html")
    ex = extract(html, url="http://fixture.test/p-jsonld.html",
                 profile=profile_of({"title": "h1"}))
    assert ex.sources["title"] == "jsonld"
    assert ex.selector_stats["title"] is True     # learning still happens


def test_pipeline_uses_selectors_when_no_structured_data():
    html = page("p-selectors.html")
    ex = extract(html, url="http://fixture.test/p-selectors.html",
                 profile=profile_of(DEMO_SELECTORS))
    assert ex.sources["title"] == "selectors"
    assert ex.sources["price"] == "selectors"


def test_pipeline_embedded_tier():
    ex = extract(page("p-next.html"), url="http://fixture.test/p-next.html",
                 profile=profile_of({}))
    assert ex.sources["title"] == "embedded"
    assert ex.sources["sale_price"] == "embedded"


def test_pipeline_llm_disabled_by_default():
    ex = extract(page("p-selectors.html"), profile=profile_of({}))
    assert "llm" not in ex.sources
    assert ex.fields.get("title") == "" or "title" not in ex.fields
