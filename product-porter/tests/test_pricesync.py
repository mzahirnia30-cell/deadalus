import json

from porter.config import PriceSyncCfg
from porter.wcstore import StoreProduct, primary_model
from porter import pricesync


def sp(name, price, store="src", pid=1, permalink=""):
    return StoreProduct(store=store, id=pid, name=name, price=price,
                        model=primary_model(name), permalink=permalink)


def cfg_ps(**kw):
    base = dict(policy="median", min_change_percent=0.5, max_change_percent=30.0,
                round_to=1000, fuzzy_threshold=0.6)
    base.update(kw)
    return PriceSyncCfg(**base)


# ------------------------------------------------------------------- market

def test_build_market_indexes_every_model_in_title():
    market = pricesync.build_market([
        sp("اسپرسو ساز دلونگی مدل ECAM 290.85 با آسیاب KG79", 100, store="src"),
    ])
    assert sorted(market) == ["ECAM290.85", "KG79"]
    assert market["ECAM290.85"][0].price == 100


def test_build_market_skips_priceless_offers():
    market = pricesync.build_market([sp("اسپرسو EC685", None)])
    assert market == {}


def test_per_store_prices_takes_cheapest_per_store():
    offers = [
        pricesync.Offer(store="a", name="x", price=100),
        pricesync.Offer(store="a", name="y", price=90),
        pricesync.Offer(store="b", name="z", price=120),
    ]
    assert sorted(pricesync.per_store_prices(offers)) == [90, 120]


def test_decide_base_all_policies():
    offers = [pricesync.Offer(store=s, name="x", price=p)
              for s, p in (("a", 100), ("b", 200), ("c", 300))]
    base, info = pricesync.decide_base(offers, cfg_ps(policy="median"))
    assert base == 200 and info["stores"] == 3 and info["offers"] == 3
    assert pricesync.decide_base(offers, cfg_ps(policy="match_min"))[0] == 100
    assert pricesync.decide_base(offers, cfg_ps(policy="match_max"))[0] == 300
    under = pricesync.decide_base(offers, cfg_ps(policy="undercut",
                                                 undercut_percent=10))[0]
    assert under == 180


def test_round_price():
    assert pricesync.round_price(1234567, 1000) == 1235000
    assert pricesync.round_price(1234499, 1000) == 1234000
    assert pricesync.round_price(12.4, 0) == 12.0


# ------------------------------------------------------------------ guards

def test_evaluate_guards():
    cfg = cfg_ps()
    assert pricesync.evaluate(1000, 1002, cfg)[0] == "keep"       # 0.2% < 0.5%
    assert pricesync.evaluate(1000, 1120, cfg)[0] == "change"     # +12%
    assert pricesync.evaluate(1000, 1500, cfg)[0] == "blocked"    # +50% > 30%
    assert pricesync.evaluate(0, 100, cfg)[0] == "blocked"
    assert pricesync.evaluate(1000, 0, cfg)[0] == "blocked"


# --------------------------------------------------------------- build_items

def test_build_items_model_match_actions():
    cfg = cfg_ps(round_to=1000)
    market = pricesync.build_market([sp("دلونگی ECAM 290.85", 200_000)])
    dests = [
        sp("اسپرسو ساز دلونگی مدل ECAM 290.85", 180_000, store="__destination__", pid=1),
        sp("اسپرسو ساز دلونگی مدل ECAM 290.85", 199_500, store="__destination__", pid=2),
        sp("اسپرسو ساز دلونگی مدل ECAM 290.85", 100_000, store="__destination__", pid=3),
    ]
    items, stats = pricesync.build_items(dests, market, [], cfg, fuzzy=False)
    assert [i["action"] for i in items] == ["change", "keep", "blocked"]
    assert items[0]["target_price"] == 200_000
    assert items[0]["market_median"] == 200_000
    assert items[0]["sources"] == ["src"]
    assert stats["change"] == 1 and stats["keep"] == 1 and stats["blocked"] == 1
    assert stats["matched"] == 3


def test_build_items_no_source_and_no_model():
    cfg = cfg_ps()
    dests = [
        sp("اسپرسو ساز دلونگی مدل ECAM 999.99", 100, store="__destination__", pid=1),
        sp("چراغ مطالعه مینیمال", 100, store="__destination__", pid=2),
    ]
    items, stats = pricesync.build_items(dests, {}, [], cfg, fuzzy=False)
    assert [i["action"] for i in items] == ["no_source", "no_model"]
    assert stats["no_source"] == 1 and stats["no_model"] == 1


def test_fuzzy_match_is_review_only():
    cfg = cfg_ps(fuzzy_threshold=0.5)
    source = [sp("اسپرسو ساز خانگی دلونگی دو گروه", 200_000, store="src")]
    dest = sp("اسپرسو ساز خانگی دلونگی دو گروه", 100_000,
              store="__destination__", pid=9)
    items, _ = pricesync.build_items([dest], {}, source, cfg, fuzzy=True)
    assert items[0]["match"] == "fuzzy"
    assert items[0]["action"] == "review"
    assert "review manually" in items[0]["note"]
    # fuzzy never produces an actionable change
    assert items[0]["action"] != "change"


def test_fuzzy_disabled_falls_back_to_no_model():
    cfg = cfg_ps(fuzzy_threshold=0.5)
    source = [sp("اسپرسو ساز خانگی دلونگی دو گروه", 200_000, store="src")]
    dest = sp("اسپرسو ساز خانگی دلونگی دو گروه", 100_000,
              store="__destination__", pid=9)
    items, _ = pricesync.build_items([dest], {}, source, cfg, fuzzy=False)
    assert items[0]["action"] == "no_model"


# ------------------------------------------------------------------- run()

def _store_item(pid, name, price):
    return {"id": pid, "name": name,
            "prices": {"price": str(price), "currency_minor_unit": 0,
                       "currency_code": "IRT"}}


def _price_cfg(tmp_path, **ps):
    from porter.config import load_config
    from tests.conftest import write_config

    sites = {
        "src": {"base_url": "https://src.test", "default_currency": "IRT",
                "discovery": {"mode": "wc_store"}},
        "legacy": {"base_url": "https://legacy.test", "default_currency": "IRT",
                   "discovery": {"mode": "sitemap"}},
    }
    extra = {
        "sites": sites,
        "destination": {"base_url": "https://dest.test", "batch_size": 20,
                        "timeout_seconds": 10, "key": "", "secret": ""},
        "price_sync": {"sources": ["src"], "policy": "median", **ps},
    }
    return write_config(tmp_path, extra=extra) and load_config(
        tmp_path / "config.json")


def _fetcher(dest_items, src_items):
    from porter.httpclient import FakeFetcher

    return FakeFetcher({
        "https://dest.test/wp-json/wc/store/v1/products?per_page=100&page=1":
            (200, json.dumps(dest_items, ensure_ascii=False)),
        "https://src.test/wp-json/wc/store/v1/products?per_page=100&page=1":
            (200, json.dumps(src_items, ensure_ascii=False)),
    })


def test_run_dry_run_mirrors_without_writing(tmp_path):
    from pathlib import Path

    from porter.store import Store

    cfg = _price_cfg(tmp_path)
    store = Store(cfg.store_path)
    fetcher = _fetcher(
        [_store_item(1, "اسپرسو ساز دلونگی مدل ECAM 290.85", 180_000_000),
         _store_item(2, "چراغ مطالعه مینیمال", 500_000)],
        [_store_item(50, "اسپرسو ساز دلونگی مدل ECAM 290.85", 200_000_000)])

    report = pricesync.run(cfg, fetcher, store=store)

    assert report["apply"] is False
    assert report["policy"] == "median"
    assert report["stats"]["dest"] == 2
    assert report["stats"]["change"] == 1
    assert report["stats"]["no_model"] == 1
    assert report["mirror"]["count"] == 2
    assert len(store.dest_products()) == 2
    assert Path(report["report"], "report.json").exists()
    csv_text = Path(report["report"], "report.csv").read_text(encoding="utf-8-sig")
    assert "dest_id" in csv_text and "ECAM290.85" in csv_text
    assert store.price_changes() == []          # dry-run writes no history
    assert store.last_run("price-sync")["summary"]["change"] == 1


def test_run_apply_updates_only_regular_price(tmp_path):
    from porter.store import Store
    from porter.wcimport import WCClient
    from tests.fake_wc import FakeWCTransport

    cfg = _price_cfg(tmp_path)
    store = Store(cfg.store_path)
    fetcher = _fetcher(
        [_store_item(55, "اسپرسو ساز دلونگی مدل ECAM 290.85", 180_000_000)],
        [_store_item(50, "اسپرسو ساز دلونگی مدل ECAM 290.85", 200_000_000)])
    transport = FakeWCTransport(
        preexisting=[{"id": 55, "name": "old", "regular_price": "1"}])
    client = WCClient("https://dest.test/wp-json/wc/v3", "ck", "cs",
                      transport=transport)

    report = pricesync.run(cfg, fetcher, apply=True, store=store, client=client)

    assert report["applied"] == {"changed": 1, "failed": 0, "deferred": 0}
    puts = [c for c in transport.calls if c[0] == "PUT"]
    assert len(puts) == 1
    assert puts[0][3] == {"regular_price": "200000000"}   # regular_price only
    assert transport.products[55]["regular_price"] == "200000000"
    history = store.price_changes()
    assert history and history[0]["applied"] == 1
    assert history[0]["new_price"] == 200_000_000
    assert history[0]["sources"] == ["src"]


def test_run_apply_max_apply_defers_the_rest(tmp_path):
    from porter.store import Store
    from porter.wcimport import WCClient
    from tests.fake_wc import FakeWCTransport

    cfg = _price_cfg(tmp_path)
    store = Store(cfg.store_path)
    fetcher = _fetcher(
        [_store_item(55, "اسپرسو ساز دلونگی مدل ECAM 290.85", 180_000_000),
         _store_item(66, "اسپرسو ساز دلونگی مدل ECAM 290.81", 100_000_000)],
        [_store_item(50, "اسپرسو ساز دلونگی مدل ECAM 290.85", 200_000_000),
         _store_item(51, "اسپرسو ساز دلونگی مدل ECAM 290.81", 120_000_000)])
    transport = FakeWCTransport(
        preexisting=[{"id": 55, "name": "a", "regular_price": "1"},
                     {"id": 66, "name": "b", "regular_price": "1"}])
    client = WCClient("https://dest.test/wp-json/wc/v3", "ck", "cs",
                      transport=transport)

    report = pricesync.run(cfg, fetcher, apply=True, store=store, client=client,
                           max_apply=1)

    assert report["stats"]["change"] == 2
    assert report["applied"] == {"changed": 1, "failed": 0, "deferred": 1}
    puts = [c for c in transport.calls if c[0] == "PUT"]
    assert len(puts) == 1 and puts[0][1].endswith("/products/55")
    assert transport.products[66]["regular_price"] == "1"   # untouched
    assert len(store.price_changes()) == 1
    deferred = [i for i in report["items"] if i.get("applied") is False]
    assert deferred and "max_apply" in deferred[0]["note"]


def test_run_apply_without_credentials_reports_error(tmp_path):
    from porter.store import Store

    cfg = _price_cfg(tmp_path)
    store = Store(cfg.store_path)
    fetcher = _fetcher(
        [_store_item(55, "اسپرسو ساز دلونگی مدل ECAM 290.85", 180_000_000)],
        [_store_item(50, "اسپرسو ساز دلونگی مدل ECAM 290.85", 200_000_000)])

    report = pricesync.run(cfg, fetcher, apply=True, store=store)

    assert report["errors"] and "credentials" in report["errors"][0]
    assert "applied" not in report


def test_collect_market_skips_unsupported_adapter(tmp_path):
    from porter.httpclient import FakeFetcher

    cfg = _price_cfg(tmp_path)
    products, meta = pricesync.collect_market(
        cfg, FakeFetcher({}), ["legacy", "src"])
    assert products == []
    assert "skipped" in meta["legacy"]
    assert "wc_store" in meta["legacy"]["skipped"]
