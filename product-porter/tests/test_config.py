"""Config + ``.env`` loading (no network)."""

import os

import pytest

from porter.config import load_config, wc_credentials
from tests.conftest import write_config


@pytest.fixture(autouse=True)
def isolated_environ(monkeypatch):
    """The .env loader copies into ``os.environ``; keep that inside this file."""
    monkeypatch.setattr(os, "environ", os.environ.copy())


def _cfg_with_env(tmp_path):
    write_config(tmp_path)
    (tmp_path / ".env").write_text(
        "# secrets live here, not in config.json\n"
        "WC_URL=https://env.test\n"
        "WC_KEY=ck_from_env\n"
        "WC_SECRET='cs_from_env'\n"
        "WP_ADMIN_USER=\n",              # blank placeholder must not shadow
        encoding="utf-8")
    return load_config(tmp_path / "config.json")


def test_env_file_next_to_config_fills_credentials(tmp_path):
    cfg = _cfg_with_env(tmp_path)

    assert wc_credentials(cfg) == ("https://env.test", "ck_from_env", "cs_from_env")


def test_real_environment_wins_over_env_file(tmp_path, monkeypatch):
    monkeypatch.setenv("WC_KEY", "ck_from_shell")

    cfg = _cfg_with_env(tmp_path)

    assert wc_credentials(cfg)[1] == "ck_from_shell"


def test_blank_env_values_do_not_shadow_config(tmp_path):
    write_config(tmp_path, extra={"destination": {"base_url": "https://cfg.test",
                                                  "key": "ck_from_config",
                                                  "secret": "cs_from_config"}})
    (tmp_path / ".env").write_text("WC_KEY=\nWC_SECRET=\n", encoding="utf-8")

    cfg = load_config(tmp_path / "config.json")

    assert wc_credentials(cfg) == ("https://cfg.test", "ck_from_config",
                                   "cs_from_config")
