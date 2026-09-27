#!/usr/bin/env python
"""Create a WooCommerce REST API key through the WP admin and store it in .env.

Why a script: WooCommerce stores consumer key/secret **hashed**, so the AJAX
response right after creation is the only moment they exist in clear text.
Nothing secret is printed here — the values go straight into ``.env``
(gitignored); only a masked key is echoed.

WooCommerce 11 renders its REST API keys screen with Backbone and creates keys
through ``admin-ajax.php`` (``woocommerce_update_api_key``) rather than an HTML
form, so this script talks to that endpoint directly with the admin session
cookie, the page nonce and the current user id (from the WP REST API).

This acts as the logged-in site owner (credentials from WP_ADMIN_* in .env), so
it deliberately does not consult robots.txt for the wp-admin paths it touches.

usage:
    python scripts/make_wc_key.py --probe              # login + inspect, write nothing
    python scripts/make_wc_key.py                      # create key, update .env
    python scripts/make_wc_key.py --permissions read   # read-only key
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

import requests

ROOT = Path(__file__).resolve().parents[1]
ENV_PATH = ROOT / ".env"
UA = "product-porter/1.0 (WooCommerce key bootstrap; owner-authorized)"
KEYS_PATH = "/wp-admin/admin.php?page=wc-settings&tab=advanced&section=keys"
AJAX = {"action": "woocommerce_update_api_key"}


def read_env(path: Path) -> dict[str, str]:
    data: dict[str, str] = {}
    if not path.exists():
        return data
    for line in path.read_text(encoding="utf-8-sig").splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        data[key.strip()] = value.strip().strip("'\"")
    return data


def write_env_creds(path: Path, url: str, key: str, secret: str) -> None:
    updates = {"WC_URL": url, "WC_KEY": key, "WC_SECRET": secret}
    lines = path.read_text(encoding="utf-8-sig").splitlines() if path.exists() else []
    seen: set[str] = set()
    out: list[str] = []
    for line in lines:
        name = None
        stripped = line.strip()
        if "=" in stripped and not stripped.startswith("#"):
            name = stripped.split("=", 1)[0].strip()
        if name in updates:
            out.append(f"{name}={updates[name]}")
            seen.add(name)
        else:
            out.append(line)
    for name, value in updates.items():
        if name not in seen:
            out.append(f"{name}={value}")
    path.write_text("\n".join(out).rstrip("\n") + "\n", encoding="utf-8")


def login(session: requests.Session, base: str, user: str, password: str) -> None:
    session.headers.update({"User-Agent": UA})
    session.get(base + "/wp-login.php", timeout=30)
    resp = session.post(base + "/wp-login.php", timeout=30, allow_redirects=True,
                        data={"log": user, "pwd": password, "wp-submit": "Log In",
                              "redirect_to": base + "/wp-admin/", "testcookie": "1"})
    if not any(c.name.startswith("wordpress_logged_in") for c in session.cookies):
        hint = "wp-login refused the credentials"
        if "captcha" in resp.text.lower() or "two-factor" in resp.text.lower():
            hint = "login page shows a captcha/2FA challenge — needs manual sign-in"
        raise SystemExit(f"ERROR: {hint} (HTTP {resp.status_code})\n"
                         f"       check WP_ADMIN_USER / WP_ADMIN_PASS in .env")


def find(pattern: str, text: str, what: str) -> str:
    match = re.search(pattern, text)
    if not match:
        raise SystemExit(f"ERROR: {what} not found on the keys page — "
                         "the WooCommerce UI may have changed")
    return match.group(1)


def current_user_id(session: requests.Session, base: str, page: str) -> int:
    nonce = find(r'wpApiSettings = \{"root":"[^"]*","nonce":"([^"]+)"', page,
                 "wpApiSettings nonce")
    resp = session.get(base + "/wp-json/wp/v2/users/me?context=edit",
                       headers={"X-WP-Nonce": nonce}, timeout=30)
    if resp.status_code != 200:
        raise SystemExit(f"ERROR: /users/me returned HTTP {resp.status_code}")
    return int(resp.json()["id"])


def existing_keys(page: str) -> list[str]:
    rows = re.findall(r'<td class="description[^"]*"[^>]*>(.*?)</td>', page, re.S)
    return [re.sub(r"<[^>]+>", "", row).strip() for row in rows if row.strip()]


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--description", default="product-porter price-sync")
    ap.add_argument("--permissions", default="read_write",
                    choices=["read", "write", "read_write"])
    ap.add_argument("--probe", action="store_true",
                    help="only log in and inspect; write nothing")
    args = ap.parse_args()

    env = read_env(ENV_PATH)
    admin_url = env.get("WP_ADMIN_URL", "")
    user, password = env.get("WP_ADMIN_USER", ""), env.get("WP_ADMIN_PASS", "")
    if not admin_url or not user or not password:
        print("ERROR: WP_ADMIN_URL / WP_ADMIN_USER / WP_ADMIN_PASS missing in .env",
              file=sys.stderr)
        return 2
    base = admin_url.split("/wp-admin")[0].rstrip("/")

    session = requests.Session()
    login(session, base, user, password)
    page = session.get(base + KEYS_PATH, timeout=30)
    if page.status_code != 200:
        raise SystemExit(f"ERROR: keys page returned HTTP {page.status_code}")
    html = page.text
    ajax_nonce = find(r'"update_api_nonce":"([^"]+)"', html, "update_api_nonce")
    uid = current_user_id(session, base, html)
    print(f"logged in as {user} (user id {uid})")

    keys = existing_keys(html)
    if keys:
        print("existing keys:", "; ".join(keys))
        if args.description in keys:
            print(f"NOTE: {args.description!r} already exists — this creates another "
                  "key (an old secret can never be read back)")
    if args.probe:
        print("probe only — nothing written")
        return 0

    payload = {**AJAX, "security": ajax_nonce, "key_id": "",
               "description": args.description, "user": str(uid),
               "permissions": args.permissions}
    resp = session.post(base + "/wp-admin/admin-ajax.php", data=payload, timeout=30)
    try:
        body = resp.json()
    except ValueError:
        raise SystemExit(f"ERROR: admin-ajax returned non-JSON (HTTP {resp.status_code}): "
                         f"{resp.text[:200]}")
    if not body.get("success"):
        raise SystemExit(f"ERROR: WooCommerce refused the key: {body.get('data')}")

    data = body.get("data") or {}
    key = str(data.get("consumer_key") or "")
    secret = str(data.get("consumer_secret") or "")
    if not key.startswith("ck_") or not secret.startswith("cs_"):
        raise SystemExit("ERROR: key created but the response carried no clear-text "
                         f"credentials (fields: {sorted(data)}) — revoke it in the "
                         "panel and create one manually")

    write_env_creds(ENV_PATH, base, key, secret)
    key_id = data.get("key_id") or data.get("id") or "?"
    print(f"created key #{key_id} {args.description!r} "
          f"({args.permissions}) {key[:8]}…{key[-4:]} → written to {ENV_PATH.name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
