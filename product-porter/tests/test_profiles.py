from porter import profiles


def test_load_missing_returns_default(tmp_path):
    prof = profiles.load_profile(tmp_path, "newsit")
    assert prof["site"] == "newsit"
    assert all(prof["selectors"][f] == "" for f in profiles.FIELDS)


def test_observe_ewma(tmp_path):
    prof = profiles.load_profile(tmp_path, "demo")
    profiles.observe(prof, "title", True)
    assert prof["confidence"]["title"] == 1.0
    profiles.observe(prof, "title", False)
    # alpha=0.3 -> 0.3*0 + 0.7*1.0
    assert abs(prof["confidence"]["title"] - 0.7) < 1e-6
    profiles.observe(prof, "title", True)
    assert prof["confidence"]["title"] > 0.7


def test_unreliable_fields(tmp_path):
    prof = profiles.load_profile(tmp_path, "demo")
    profiles.set_selector(prof, "price", ".price")
    for _ in range(6):
        profiles.observe(prof, "price", False)
    assert "price" in profiles.unreliable_fields(prof)


def test_reliable_field_not_flagged(tmp_path):
    prof = profiles.load_profile(tmp_path, "demo")
    profiles.set_selector(prof, "title", "h1")
    for _ in range(6):
        profiles.observe(prof, "title", True)
    assert profiles.unreliable_fields(prof) == []


def test_set_selector_resets_learning(tmp_path):
    prof = profiles.load_profile(tmp_path, "demo")
    profiles.observe(prof, "title", False)
    profiles.set_selector(prof, "title", "h1.p-title")
    assert prof["selectors"]["title"] == "h1.p-title"
    assert prof["confidence"]["title"] is None
    assert prof["samples"]["title"] == {"hits": 0, "misses": 0}


def test_save_load_roundtrip(tmp_path):
    prof = profiles.load_profile(tmp_path, "demo")
    profiles.set_selector(prof, "title", "h1.name")
    profiles.observe(prof, "title", True)
    profiles.save_profile(tmp_path, prof)
    again = profiles.load_profile(tmp_path, "demo")
    assert again["selectors"]["title"] == "h1.name"
    assert again["confidence"]["title"] == 1.0
    assert again["samples"]["title"]["hits"] == 1
