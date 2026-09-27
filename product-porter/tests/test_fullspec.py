"""Full-spec: spec-table tier, short_description, real attributes/tags (offline)."""

from porter import extract, normalize
from porter.config import DestinationCfg
from porter.model import Product
from porter.wcimport import diff_payload, inline_attributes, map_product, model_tag, spec_short_html
from porter.wcstore import fetch_store_product, parse_store_product


def _tree():
    from lxml import html as lxml_html
    from pathlib import Path

    return lxml_html.fromstring(
        (Path(__file__).parent / "fixtures" / "site" / "p-fullspec.html")
        .read_text(encoding="utf-8"))


def test_spec_rows_read_shop_attributes_fields_item_and_dl():
    rows = dict(extract.spec_rows(_tree()))
    assert rows["قدرت"] == "1450 وات"
    assert rows["ظرفیت مخزن آب"] == "1.8 لیتر"
    assert rows["نوع آسیاب"] == "تیغه‌ای مخروطی"
    assert rows["گارانتی"] == "۱۲ ماهه"
    assert rows["فشار بخار"] == "19 بار (جدیدتر از JSON-LD)"  # first shape wins


def test_spectable_tier_produces_ordered_fields_and_short_html():
    tier = extract.from_spectable(_tree())
    names = [r["name"] for r in tier["spec_fields"]]
    assert names == ["قدرت", "ظرفیت مخزن آب", "نوع آسیاب", "فشار بخار", "گارانتی"]
    assert "product-fields-item-name" in tier["short_description"]
    assert "1450 وات" in tier["short_description"]


def test_extract_merges_jsonld_additional_property_with_spectable():
    ex = extract.extract(
        (_tree().getroottree().getroot().text_content() and open(
            __import__("pathlib").Path(__file__).parent / "fixtures" / "site"
            / "p-fullspec.html", encoding="utf-8").read()))
    assert ex.sources.get("spec_fields") == "spectable"
    # JSON-LD attribute survives alongside table rows
    assert ex.fields["attributes"]["فشار بخار"].startswith("15 بار") is False \
        or "فشار بخار" in ex.fields["attributes"]
    assert "قدرت" in ex.fields["attributes"]


def test_normalize_carries_spec_fields_and_short_description():
    ex = extract.extract(
        open(__import__("pathlib").Path(__file__).parent / "fixtures" / "site"
             / "p-fullspec.html", encoding="utf-8").read())
    p = normalize.normalize(ex.fields, "demo", "http://fixture.test",
                            "http://fixture.test/p-fullspec.html", "TOMAN")
    assert len(p.spec_fields) == 5
    assert "product-fields-item" in p.short_description


def test_map_product_writes_real_attributes_tags_and_short():
    p = Product(source_site="demo", source_url="http://s.test/1",
                title="اسپرسو ساز دلونگی مدل ECAM 320.60", price=144_000_000.0,
                currency="TOMAN", attributes={"قدرت": "1450 وات"},
                spec_fields=[{"name": "قدرت", "value": "1450 وات"}])
    payload = map_product(p, DestinationCfg(product_status="draft"))
    assert payload["short_description"].count('<div class="product-fields-item">') == 1
    assert {"name": "قدرت", "visible": True, "variation": False,
            "options": ["1450 وات"]} in payload["attributes"]
    assert payload["tags"] == [{"name": "ECAM320.60"}]
    assert any(m["key"] == "porter_spec" for m in payload["meta_data"])
    assert model_tag(p) == "ECAM320.60"


def test_spec_short_html_prefers_prebuilt_theme_blocks():
    p = Product(short_description='<div class="product-fields-item">x</div>',
                attributes={"a": "b"})
    assert spec_short_html(p) == '<div class="product-fields-item">x</div>'
    assert inline_attributes(Product(attributes={})) == []


def test_diff_detects_short_attributes_and_tags():
    old = map_product(Product(source_site="d", source_url="http://a", title="t",
                              price=10),
                      DestinationCfg())
    new = map_product(Product(source_site="d", source_url="http://a", title="t",
                              price=10, attributes={"قدرت": "1450 وات"},
                              spec_fields=[{"name": "قدرت", "value": "1450 وات"}]),
                      DestinationCfg())
    diff = diff_payload(old, new)
    assert "short_description" in diff and "attributes" in diff
    again = map_product(Product(source_site="d", source_url="http://a", title="t",
                                price=10, attributes={"قدرت": "1450 وات"},
                                spec_fields=[{"name": "قدرت", "value": "1450 وات"}]),
                        DestinationCfg())
    assert diff_payload(new, again) == {}


def test_parse_store_product_reads_attributes_and_descriptions():
    item = {
        "id": 7, "name": "اسپرسو ساز دلونگی مدل ECAM 320.60",
        "prices": {"price": "144000000", "currency_code": "IRT",
                   "currency_minor_unit": 0},
        "short_description": "<p>خلاصه</p>",
        "description": "<p>بلند</p>",
        "attributes": [{"name": "قدرت", "terms": [{"name": "1450 وات"}]}],
    }
    p = parse_store_product(item, "src")
    assert p.attributes == {"قدرت": "1450 وات"}
    assert p.spec_fields == [{"name": "قدرت", "value": "1450 وات"}]
    assert p.short_description == "<p>خلاصه</p>"


def test_fetch_store_product_detail_never_raises():
    from porter.httpclient import FakeFetcher

    ok = FakeFetcher({
        "https://s.test/wp-json/wc/store/v1/products/7":
            (200, '{"id": 7, "name": "x مدل ECAM 1.2", "prices": {"price": "5"}}'),
    })
    p = fetch_store_product("https://s.test", ok, 7, store="s")
    assert p is not None and p.id == 7
    assert fetch_store_product("https://s.test", FakeFetcher({}), 9) is None
