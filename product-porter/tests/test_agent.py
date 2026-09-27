import json
from pathlib import Path

from porter import profiles
from porter.wcimport import WCClient

from tests.fake_wc import FakeWCTransport


def test_plan_lists_steps(agent):
    plan = agent.plan("demo")
    assert plan["site"] == "demo"
    assert plan["discovery_mode"] == "sitemap"
    assert len(plan["steps"]) == 5
    assert plan["ready_to_import"] == 0


def test_discover_extracts_and_learns(agent, cfg, demo_profile):
    d = agent.discover("demo")
    assert d["found"] == 3
    assert d["new"] == 3
    assert d["ok"] is True

    e = agent.extract_products("demo")
    assert e["pages"] == 3
    assert e["ok"] == 3
    assert e["failed"] == 0
    assert e["review"] == 0
    assert e["field_coverage"]["title"] == 100.0
    assert e["field_coverage"]["price"] == 100.0
    assert e["field_coverage"]["images"] == 100.0
    # tiers all contributed
    assert e["tiers"].get("jsonld")
    assert e["tiers"].get("embedded")
    assert e["tiers"].get("selectors")
    # images downloaded with hash dedupe
    assert e["images"]["downloaded"] == 5
    assert e["images"]["failed"] == 0
    # selector observations folded into profile
    prof = profiles.load_profile(cfg.profiles_dir, "demo")
    assert prof["samples"]["title"]["hits"] >= 1
    assert prof["samples"]["brand"]["hits"] >= 1
    # report files written
    assert Path(e["report"], "report.json").exists()
    # runs recorded
    assert agent.store.last_run("extract")["ok"] == 1
    counts = agent.store.counts("demo")["demo"]
    assert counts["extracted"] == 3


def test_extract_marks_failed_fetch(agent):
    agent.store.upsert_urls("demo", ["http://fixture.test/missing.html"])
    e = agent.extract_products("demo", download_images=False)
    assert e["failed"] == 1
    row = agent.store.get("demo", "http://fixture.test/missing.html")
    assert row["status"] == "failed"


def test_full_import_flow_and_idempotency(agent, cfg, fetcher, demo_profile):
    agent.discover("demo")
    agent.extract_products("demo")

    dry = agent.dry_run("demo")
    assert dry["planned"]["create"] == 3
    assert dry["apply"] is False
    assert Path(dry["report"], "report.json").exists()
    assert Path(dry["report"], "report.csv").exists()

    agent.client = WCClient("http://wc.test/wp-json/wc/v3", "ck", "cs",
                            transport=FakeWCTransport())
    first = agent.apply_import("demo")
    assert first["done"]["created"] == 3
    assert first["done"]["failed"] == 0

    second = agent.apply_import("demo")
    assert second["done"]["unchanged"] == 3
    assert second["done"]["created"] == 0
    assert len(agent.client.transport.products) == 3

    counts = agent.store.counts("demo")["demo"]
    assert counts["imported"] == 3
    assert agent.store.last_run("import")["ok"] == 1


def test_sync_detects_price_change(agent, fetcher, demo_profile):
    agent.discover("demo")
    agent.extract_products("demo")
    agent.client = WCClient("http://wc.test/wp-json/wc/v3", "ck", "cs",
                            transport=FakeWCTransport())
    agent.apply_import("demo")

    url = "http://fixture.test/p-selectors.html"
    row = agent.store.get("demo", url)
    product = agent.store.product_from_row(row)
    product.price = 111.0
    product.sale_price = None
    agent.store.save_extraction("demo", url, product, {}, status="imported")

    sync = agent.sync_prices("demo")
    assert sync["checked"] == 3
    assert sync["changed"] == 1
    assert sync["changes"][0]["source_url"] == url
    assert sync["changes"][0]["old_price"] == 111.0
    assert sync["changes"][0]["new_price"] == 450000.0
    assert sync["failed"] == 0
    assert Path(sync["report"], "report.json").exists()


def test_sync_apply_pushes_update(agent, fetcher, demo_profile):
    import json

    agent.discover("demo")
    agent.extract_products("demo")
    transport = FakeWCTransport()
    agent.client = WCClient("http://wc.test/wp-json/wc/v3", "ck", "cs",
                            transport=transport)
    agent.apply_import("demo")

    url = "http://fixture.test/p-jsonld.html"
    row = agent.store.get("demo", url)
    # (a) make the source look changed so sync picks the row up …
    product = agent.store.product_from_row(row)
    product.price = 999.0
    product.sale_price = None
    agent.store.save_extraction("demo", url, product, {}, status="imported")
    # (b) … and make the payload recorded at import time stale, so the
    # post-sync diff against WC actually produces an update
    last = json.loads(row["last_payload"])
    last["regular_price"] = "1"
    agent.store.db.execute(
        "UPDATE products SET last_payload=? WHERE source_site=? AND source_url=?",
        (json.dumps(last), "demo", url))
    agent.store.db.commit()

    sync = agent.sync_prices("demo", apply=True)
    assert sync["changed"] == 1
    assert sync["applied"]["updated"] == 1
    # fake WC received the fresh price from the source page
    stored = [p for p in transport.products.values()
              if p.get("regular_price") == "1299000"]
    assert len(stored) == 1


def test_dry_run_writes_csv_columns(agent, fetcher, demo_profile):
    agent.discover("demo")
    agent.extract_products("demo")
    dry = agent.dry_run("demo")
    csv_path = Path(dry["report"], "report.csv")
    header = csv_path.read_text(encoding="utf-8-sig").splitlines()[0]
    for col in ("source_url", "title", "price", "action", "sku"):
        assert col in header
