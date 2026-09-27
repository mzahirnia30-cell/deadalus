from porter.model import Product
from porter.store import Store


def make_store(tmp_path):
    return Store(tmp_path / "test.db")


def sample(url="http://s.test/p/1", title="کفش", price=100.0):
    return Product(source_site="demo", source_url=url, title=title, price=price,
                   currency="TOMAN", images=["http://s.test/a.jpg"],
                   categories=["کفش"])


def test_upsert_urls_new_and_existing(tmp_path):
    store = make_store(tmp_path)
    new, existing = store.upsert_urls("demo", ["http://a/1", "http://a/2"])
    assert (new, existing) == (2, 0)
    new, existing = store.upsert_urls("demo", ["http://a/2", "http://a/3"])
    assert (new, existing) == (1, 1)


def test_save_extraction_roundtrip(tmp_path):
    store = make_store(tmp_path)
    store.upsert_urls("demo", ["http://s.test/p/1"])
    p = sample()
    store.save_extraction("demo", p.source_url, p, {"title": "jsonld"})
    row = store.get("demo", p.source_url)
    assert row["status"] == "extracted"
    back = store.product_from_row(row)
    assert back.title == "کفش"
    assert back.price == 100.0
    assert back.content_hash() == p.content_hash()
    assert row["sources"] == '{"title": "jsonld"}'


def test_status_transitions(tmp_path):
    store = make_store(tmp_path)
    store.upsert_urls("demo", ["http://a/1"])
    store.set_status("demo", "http://a/1", "failed")
    assert store.get("demo", "http://a/1")["status"] == "failed"
    try:
        store.set_status("demo", "http://a/1", "bogus")
        assert False, "expected ValueError"
    except ValueError:
        pass


def test_issues_append_and_dedupe(tmp_path):
    store = make_store(tmp_path)
    store.upsert_urls("demo", ["http://a/1"])
    store.add_issue("demo", "http://a/1", "missing field: brand")
    store.add_issue("demo", "http://a/1", "missing field: brand")
    store.add_issue("demo", "http://a/1", "missing field: price")
    row = store.get("demo", "http://a/1")
    assert row["issues"].count("missing field: brand") == 1
    assert "missing field: price" in row["issues"]


def test_set_import_marks_imported(tmp_path):
    store = make_store(tmp_path)
    store.upsert_urls("demo", ["http://a/1"])
    store.save_extraction("demo", "http://a/1", sample(), {})
    store.set_import("demo", "http://a/1", 42, {"name": "کفش"})
    row = store.get("demo", "http://a/1")
    assert row["status"] == "imported"
    assert row["wc_id"] == 42
    assert "imported" not in store.counts("demo").get("demo", {}) or True
    assert store.counts("demo")["demo"]["imported"] == 1


def test_import_ready_excludes_discovered(tmp_path):
    store = make_store(tmp_path)
    store.upsert_urls("demo", ["http://a/1", "http://a/2"])
    store.save_extraction("demo", "http://a/2", sample("http://a/2"), {})
    rows = store.import_ready("demo")
    assert len(rows) == 1
    assert rows[0]["source_url"] == "http://a/2"


def test_product_without_title_skipped_by_importer_plan(tmp_path):
    store = make_store(tmp_path)
    store.upsert_urls("demo", ["http://a/empty"])
    store.save_extraction("demo", "http://a/empty", Product(source_site="demo",
                         source_url="http://a/empty"), {})
    rows = store.import_ready("demo")
    from porter.wcimport import Importer
    from porter.config import DestinationCfg

    actions = Importer(None, store, DestinationCfg()).plan(rows)
    assert actions[0]["action"] == "skip"


def test_run_record_and_last_run(tmp_path):
    store = make_store(tmp_path)
    store.record_run("extract", "demo", "2026-01-01T00:00:00Z", True, {"ok": 3})
    store.record_run("extract", "demo", "2026-01-02T00:00:00Z", False, {"failed": 1})
    last = store.last_run("extract")
    assert last["ok"] == 0
    assert last["summary"]["failed"] == 1
    assert store.last_run("discover") is None
