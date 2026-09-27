import json

from porter.httpclient import FakeFetcher
from porter.wcstore import (extract_models, fetch_store_products, normalize_model,
                            parse_store_product, primary_model)


def test_normalize_model_variants():
    assert normalize_model("ECAM310.80.SB") == "ECAM310.80"
    assert normalize_model("ECAM 310.80") == "ECAM310.80"
    assert normalize_model("BCO431.S") == "BCO431"
    assert normalize_model("ec 685") == "EC685"
    assert normalize_model("EXAM440.55") == "EXAM440.55"
    assert normalize_model("ETAM29.660.SB") == "ETAM29.660"


def test_extract_models_from_real_titles():
    assert extract_models(
        "اسپرسو ساز اتوماتیک دلونگی مدل Magnifica Evo Next ECAM310.80.SB"
    ) == ["ECAM310.80"]
    assert extract_models("اسپرسو ساز دلونگی مدل Dedica EC 685") == ["EC685"]
    assert extract_models("اسپرسوساز دلونگی مدل BCO431.S") == ["BCO431"]
    assert extract_models("چراغ مطالعه مینیمال") == []
    assert extract_models("") == []


def test_primary_model():
    assert primary_model("اسپرسو ساز دلونگی مدل ECAM 290.85") == "ECAM290.85"
    assert primary_model("بدون مدل") == ""


def test_parse_store_product_scales_minor_units():
    p = parse_store_product({
        "id": 7, "name": "X EC685", "sku": "S1", "permalink": "https://s/p/7",
        "images": [{"src": "https://s/i.jpg"}],
        "categories": [{"name": "قهوه"}],
        "prices": {"price": "12345", "regular_price": "15000", "sale_price": "12345",
                   "currency_minor_unit": 2, "currency_code": "USD"},
    }, store="src")
    assert p.price == 123.45 and p.regular_price == 150.0 and p.sale_price == 123.45
    assert p.currency == "USD" and p.model == "EC685"
    assert p.image == "https://s/i.jpg" and p.categories == ["قهوه"]


def test_parse_store_product_irt_no_minor_units():
    p = parse_store_product({
        "id": 1, "name": "اسپرسو ECAM 290.85",
        "prices": {"price": "1299000", "currency_minor_unit": 0, "currency_code": "IRT"},
    })
    assert p.price == 1299000.0 and p.model == "ECAM290.85"


def _item(pid, name, price):
    return {"id": pid, "name": name,
            "prices": {"price": str(price), "currency_minor_unit": 0,
                       "currency_code": "IRT"}}


def test_fetch_store_products_paginates():
    fetcher = FakeFetcher({
        "https://src.test/wp-json/wc/store/v1/products?per_page=2&page=1":
            (200, json.dumps([_item(1, "A EC685", 10)], ensure_ascii=False)),
        "https://src.test/wp-json/wc/store/v1/products?per_page=2&page=2":
            (200, json.dumps([_item(2, "B EC890", 20)], ensure_ascii=False)),
    })
    # page 1 returns fewer than per_page -> stops after one page
    products, meta = fetch_store_products("https://src.test", fetcher,
                                          store="src", per_page=2)
    assert [p.name for p in products] == ["A EC685"]
    assert meta["pages"] == 1 and meta["errors"] == []


def test_fetch_store_products_limit_and_errors():
    fetcher = FakeFetcher({})
    products, meta = fetch_store_products("https://down.test", fetcher)
    assert products == [] and meta["errors"]
    assert "HTTP 404" in meta["errors"][0]
