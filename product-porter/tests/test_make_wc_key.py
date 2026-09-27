"""The key-bootstrap script's pure helpers (no network, no site access)."""

from scripts.make_wc_key import read_env, write_env_creds


def test_read_env_parses_comments_quotes_and_blanks(tmp_path):
    path = tmp_path / ".env"
    path.write_text("# comment\nWC_URL=https://a.test\nWC_KEY='ck_x'\n"
                    "WC_SECRET=\"cs_y\"\nWP_ADMIN_PASS=Omid@123\nEMPTY=\n",
                    encoding="utf-8")

    env = read_env(path)

    assert env["WC_URL"] == "https://a.test"
    assert env["WC_KEY"] == "ck_x"
    assert env["WC_SECRET"] == "cs_y"
    assert env["WP_ADMIN_PASS"] == "Omid@123"     # '@' and '=' safe after first '='
    assert env["EMPTY"] == ""


def test_read_env_missing_file_is_empty(tmp_path):
    assert read_env(tmp_path / "nope.env") == {}


def test_write_env_creds_updates_in_place_and_keeps_the_rest(tmp_path):
    path = tmp_path / ".env"
    path.write_text("# keep me\nWC_URL=https://old.test\nWC_KEY=\n"
                    "WC_SECRET=\nWP_ADMIN_USER=someone\n", encoding="utf-8")

    write_env_creds(path, "https://new.test", "ck_new", "cs_new")

    text = path.read_text(encoding="utf-8")
    assert "# keep me" in text
    assert "WP_ADMIN_USER=someone" in text
    assert "WC_URL=https://new.test" in text
    assert "WC_KEY=ck_new" in text and "WC_SECRET=cs_new" in text
    assert text.count("WC_KEY=") == 1 and text.count("WC_URL=") == 1


def test_write_env_creds_appends_missing_keys(tmp_path):
    path = tmp_path / ".env"
    path.write_text("OTHER=1\n", encoding="utf-8")

    write_env_creds(path, "https://new.test", "ck_new", "cs_new")

    env = read_env(path)
    assert env == {"OTHER": "1", "WC_URL": "https://new.test",
                   "WC_KEY": "ck_new", "WC_SECRET": "cs_new"}
