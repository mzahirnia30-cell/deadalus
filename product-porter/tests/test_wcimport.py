import json

from porter.config import DestinationCfg
from porter.model import Product
from porter.store import Store
from porter.wcimport import Importer, WCClient, diff_payload, fmt_price, map_product

from tests.fake_wc import FakeWCTransport


def make_client(transport=None):
    return WCClient("http://wc.test/wp-json/wc/v3", "ck", "cs",
                    transport=transport or FakeWCTransport())


def seed(store, url, title="کفش تست", price=1000.0, **kw):
    p = Product(source_site="demo", source_url=url, title=title, price=price,
                currency="TOMAN", images=[f"{url}.jpg"], categories=["کفش"],
                **kw)
    store.save_extraction("demo", url, p, {"title": "jsonld"})
    return p


# ------------------------------------------------------------------ mapping

def test_fmt_price():
    assert fmt_price(450000) == "450000"
    assert fmt_price(12.5) == "12.50"
    assert fmt_price(None) == ""
    assert fmt_price("890") == "890"


def test_map_product_fields(tmp_path):
    p = Product(source_site="demo", source_url="http://s.test/1",
                title="کفش", price=1000.0, sale_price=800.0, currency="TOMAN",
                images=["http://s.test/1.jpg"], categories=["کفش", "دسته‌ی ناموجود"],
                attributes={"سایز": "42"}, description="توضیح", availability="instock",
                rating=4.5, review_count=3)
    payload = map_product(p, DestinationCfg(product_status="draft"),
                          category_ids={"کفش": 7})
    assert payload["name"] == "کفش"
    assert payload["type"] == "simple"
    assert payload["status"] == "draft"
    assert payload["regular_price"] == "1000"
    assert payload["sale_price"] == "800"
    assert payload["categories"] == [{"id": 7}]   # unknown category dropped
    assert payload["images"] == [{"src": "http://s.test/1.jpg"}]
    assert payload["stock_status"] == "instock"
    assert payload["sku"].startswith("porter-demo-")
    assert "ویژگی‌ها" in payload["description"]
    meta = {m["key"]: m["value"] for m in payload["meta_data"]}
    assert meta["porter_source_url"] == "http://s.test/1"
    assert meta["porter_currency"] == "TOMAN"
    assert meta["porter_rating"] == "4.5"
    assert meta["porter_attr_سایز"] == "42"


def test_map_product_out_of_stock(tmp_path):
    p = Product(source_site="demo", source_url="http://s.test/2", title="x",
                price=10, availability="outofstock")
    payload = map_product(p, DestinationCfg())
    assert payload["stock_status"] == "outofstock"


# --------------------------------------------------------------------- diff

def test_diff_no_change():
    p = map_product(Product(source_site="d", source_url="http://a", title="t",
                            price=10), DestinationCfg())
    assert diff_payload(p, dict(p)) == {}


def test_diff_detects_price_and_meta():
    old = map_product(Product(source_site="d", source_url="http://a", title="t",
                              price=10), DestinationCfg())
    new_p = Product(source_site="d", source_url="http://a", title="t", price=12)
    new = map_product(new_p, DestinationCfg())
    changes = diff_payload(old, new)
    assert "regular_price" in changes
    assert "meta" in changes        # content hash changed


def test_diff_ignores_image_url_identity_when_count_equal():
    old = map_product(Product(source_site="d", source_url="http://a", title="t",
                              price=10, images=["http://x/1.jpg"]), DestinationCfg())
    new = map_product(Product(source_site="d", source_url="http://a", title="t",
                              price=10, images=["http://y/1.jpg"]), DestinationCfg())
    assert "images" not in diff_payload(old, new)


def test_diff_detects_image_count_change():
    old = map_product(Product(source_site="d", source_url="http://a", title="t",
                              price=10, images=["http://x/1.jpg"]), DestinationCfg())
    new = map_product(Product(source_site="d", source_url="http://a", title="t",
                              price=10, images=["http://x/1.jpg", "http://x/2.jpg"]),
                      DestinationCfg())
    assert "images" in diff_payload(old, new)


# ----------------------------------------------------------------- importer

def test_dry_run_makes_no_api_calls(tmp_path):
    store = Store(tmp_path / "s.db")
    store.upsert_urls("demo", ["http://s.test/1", "http://s.test/2"])
    seed(store, "http://s.test/1")
    seed(store, "http://s.test/2")
    transport = FakeWCTransport()
    client = make_client(transport)
    report = Importer(client, store, DestinationCfg()).run(
        store.import_ready("demo"), apply=False)
    assert report["planned"]["create"] == 2
    assert transport.call_count() == 0
    assert report["apply"] is False


def test_apply_creates_and_is_idempotent(tmp_path):
    store = Store(tmp_path / "s.db")
    store.upsert_urls("demo", ["http://s.test/1", "http://s.test/2"])
    seed(store, "http://s.test/1")
    seed(store, "http://s.test/2")
    transport = FakeWCTransport()
    client = make_client(transport)

    first = Importer(client, store, DestinationCfg()).run(
        store.import_ready("demo"), apply=True)
    assert first["done"]["created"] == 2
    assert first["done"]["failed"] == 0
    assert len(transport.products) == 2

    # second run: everything unchanged, no duplicates
    second = Importer(client, store, DestinationCfg()).run(
        store.import_ready("demo"), apply=True)
    assert second["done"]["unchanged"] == 2
    assert second["done"]["created"] == 0
    assert len(transport.products) == 2


def test_apply_reconciles_by_sku_when_wc_id_missing(tmp_path):
    store = Store(tmp_path / "s.db")
    store.upsert_urls("demo", ["http://s.test/1"])
    product = seed(store, "http://s.test/1")
    # product already exists in WC (imported elsewhere) with same deterministic sku
    transport = FakeWCTransport(preexisting=[
        {"name": "قدیمی", "sku": product.wc_sku()}])
    client = make_client(transport)
    report = Importer(client, store, DestinationCfg()).run(
        store.import_ready("demo"), apply=True)
    assert len(transport.products) == 1            # no duplicate
    assert report["done"]["updated"] == 1
    assert report["done"]["created"] == 0
    row = store.get("demo", "http://s.test/1")
    assert row["wc_id"] is not None


def test_dry_run_after_import_shows_update_diff(tmp_path):
    store = Store(tmp_path / "s.db")
    store.upsert_urls("demo", ["http://s.test/1"])
    seed(store, "http://s.test/1")
    transport = FakeWCTransport()
    client = make_client(transport)
    Importer(client, store, DestinationCfg()).run(store.import_ready("demo"),
                                                  apply=True)

    # source price changed -> extraction refreshed
    p = Product(source_site="demo", source_url="http://s.test/1",
                title="کفش تست", price=2000.0, currency="TOMAN",
                images=["http://s.test/1.jpg"], categories=["کفش"])
    store.save_extraction("demo", "http://s.test/1", p, {}, status="imported")

    preview = Importer(None, store, DestinationCfg()).run(
        store.import_ready("demo"), apply=False)
    assert preview["planned"]["update"] == 1
    assert preview["diffs"] and "regular_price" in preview["diffs"][0]["diff"]


def test_missing_credentials_raises(tmp_path):
    from porter.wcimport import WCError

    store = Store(tmp_path / "s.db")
    client = WCClient("http://wc.test/wp-json/wc/v3", "", "")
    transport = FakeWCTransport()
    client.transport = transport
    try:
        client.categories()
        assert False, "expected WCError (no auth)"
    except WCError as exc:
        assert "401" in str(exc)


def test_batch_payload_structure(tmp_path):
    transport = FakeWCTransport()
    client = make_client(transport)
    store = Store(tmp_path / "s.db")
    store.upsert_urls("demo", ["http://s.test/1", "http://s.test/2"])
    seed(store, "http://s.test/1")
    seed(store, "http://s.test/2")
    Importer(client, store, DestinationCfg(batch_size=1)).run(
        store.import_ready("demo"), apply=True)
    batch_calls = [c for c in transport.calls if c[1].endswith("/products/batch")]
    assert len(batch_calls) == 2                    # batch_size=1 -> two batches
    for _, _, params, body in batch_calls:
        assert len(body["create"]) == 1
        assert body["create"][0]["name"]
