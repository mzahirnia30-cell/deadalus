"""Kilo gateway enrichment: cached, offline-safe, never raises."""

import json

from porter import kilo
from porter.model import Product


class _LLM:
    enabled = True
    base_url = "https://kilo.test/api/gateway"
    model = "kilo-auto"
    api_key = "k"


class _Resp:
    def __init__(self, payload):
        self._payload = payload

    def raise_for_status(self):
        pass

    def json(self):
        return self._payload


def _fake_post(monkeypatch, content: str, counter: dict | None = None):
    import porter.kilo as km

    def fake(url, json=None, headers=None, timeout=None):
        if counter is not None:
            counter["n"] = counter.get("n", 0) + 1
        assert url.endswith("/chat/completions")
        return _Resp({"choices": [{"message": {"content": content}}]})

    monkeypatch.setattr(km.requests, "post", fake) if hasattr(km, "requests") else None
    import requests
    monkeypatch.setattr(requests, "post", fake)


def test_enrich_spec_disabled_returns_empty():
    assert kilo.enrich_spec("t", [{"name": "a", "value": "b"}], "d", None) == {}
    off = _LLM()
    off.enabled = False
    assert kilo.enrich_spec("t", [{"name": "a", "value": "b"}], "d", off) == {}


def test_enrich_spec_parses_json_and_ignores_markdown(monkeypatch):
    import requests
    monkeypatch.setattr(
        requests, "post",
        lambda url, json=None, headers=None, timeout=None: _Resp({
            "choices": [{"message": {"content":
                '```json\n{"attributes": {"قدرت": "1450 وات"}, '
                '"short_intro": "معرفی کوتاه.", "category_hint": ""}\n```'}}]}))
    out = kilo.enrich_spec("اسپرسو ساز", [{"name": "قدرت", "value": "1450 وات!!!"}],
                           "desc", _LLM())
    assert out["attributes"] == {"قدرت": "1450 وات"}
    assert out["short_intro"] == "معرفی کوتاه."
    assert "category_hint" not in out


def test_enrich_spec_network_failure_returns_empty(monkeypatch):
    import requests
    monkeypatch.setattr(
        requests, "post",
        lambda *a, **k: (_ for _ in ()).throw(RuntimeError("down")))
    assert kilo.enrich_spec("t", [{"name": "a", "value": "b"}], "d", _LLM()) == {}


def test_cached_enrichment_caches_per_spec_hash(tmp_path, monkeypatch):
    import sqlite3
    import requests
    calls = {"n": 0}

    def fake_post(url, json=None, headers=None, timeout=None):
        calls["n"] += 1
        return _Resp({"choices": [{"message": {"content":
            '{"attributes": {"قدرت": "1450 وات"}}'}}]})

    monkeypatch.setattr(requests, "post", fake_post)
    db = sqlite3.connect(tmp_path / "k.db")
    spec = [{"name": "قدرت", "value": "1450 وات"}]
    first, cached1 = kilo.cached_enrichment(db, "t", spec, "d", _LLM())
    second, cached2 = kilo.cached_enrichment(db, "t", spec, "d", _LLM())
    assert first == second == {"attributes": {"قدرت": "1450 وات"}}
    assert cached1 is False and cached2 is True and calls["n"] == 1


def test_apply_enrichment_merges_without_clobbering():
    p = Product(title="t", attributes={"قدرت": "قدیمی"},
                spec_fields=[{"name": "قدرت", "value": "قدیمی"}])
    kilo.apply_enrichment(p, {"attributes": {"قدرت": "جدید", "گارانتی": "۱۲ ماهه"},
                              "short_intro": "معرفی."})
    assert p.attributes["قدرت"] == "قدیمی"       # rule-based value wins
    assert p.attributes["گارانتی"] == "۱۲ ماهه"  # gateway adds the missing
    assert any(r["name"] == "گارانتی" for r in p.spec_fields)


def test_spec_hash_stable_and_title_sensitive():
    spec = [{"name": "a", "value": "b"}]
    assert kilo.spec_hash(spec, "t") == kilo.spec_hash(spec, "t")
    assert kilo.spec_hash(spec, "t") != kilo.spec_hash(spec, "t2")
