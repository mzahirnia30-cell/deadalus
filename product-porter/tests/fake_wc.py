"""In-memory fake WooCommerce REST transport for tests.

Signature matches ``porter.wcimport._requests_transport``.
"""

from __future__ import annotations

import copy
import json


class FakeWCTransport:
    def __init__(self, preexisting: list[dict] | None = None):
        self.products: dict[int, dict] = {}
        self.categories: dict[int, dict] = {1: {"id": 1, "name": "کفش"},
                                            2: {"id": 2, "name": "کیف و کوله"}}
        self.media: dict[int, dict] = {}
        self.calls: list[tuple] = []
        self._next_id = 100
        self._next_cat = 100
        self._next_media = 1000
        for p in preexisting or []:
            self._add(copy.deepcopy(p))

    # -- helpers ------------------------------------------------------------

    def _add(self, payload: dict) -> dict:
        pid = payload.get("id") or self._next_id
        self._next_id = max(self._next_id, int(pid)) + 1
        row = dict(payload)
        row["id"] = int(pid)
        self.products[row["id"]] = row
        return row

    def _auth_ok(self, auth) -> bool:
        return bool(auth and auth[0] and auth[1])

    # -- call ---------------------------------------------------------------

    def __call__(self, method, url, *, params=None, json_body=None, auth=None,
                 headers=None, timeout=30, files=None):
        self.calls.append((method, url, dict(params or {}), json_body))
        if not self._auth_ok(auth):
            return 401, {"code": "rest_forbidden", "message": "authentication required"}
        prefix = "/wp-json/wc/v3/"
        if prefix not in url:
            return 404, {"message": "not found"}
        path = url.split(prefix, 1)[1].strip("/")
        method = method.upper()

        if path == "products" and method == "GET":
            sku = (params or {}).get("sku")
            if sku:
                found = [p for p in self.products.values() if p.get("sku") == sku]
                return 200, found
            return 200, list(self.products.values())
        if path == "products" and method == "POST":
            if not json_body or not json_body.get("name"):
                return 400, {"code": "missing_name", "message": "name is required"}
            return 201, self._add(json_body)
        if path.startswith("products/") and path.count("/") == 1 and method == "GET" \
                and path.split("/")[1].isdigit():
            pid = int(path.split("/")[1])
            if pid not in self.products:
                return 404, {"message": "not found"}
            return 200, self.products[pid]
        if path.startswith("products/") and path.count("/") == 1 and method == "PUT" \
                and path.split("/")[1].isdigit():
            pid = int(path.split("/")[1])
            if pid not in self.products:
                return 404, {"message": "not found"}
            self.products[pid].update(json_body or {})
            self.products[pid]["id"] = pid
            return 200, self.products[pid]
        if path == "products/batch" and method == "POST":
            body = json_body or {}
            created, updated, errors = [], [], []
            for item in body.get("create", []):
                if not item.get("name"):
                    errors.append({"code": "missing_name", "message": "name required"})
                    created.append({"code": "missing_name", "message": "name required"})
                else:
                    created.append(self._add(item))
            for item in body.get("update", []):
                pid = int(item.get("id", 0))
                if pid in self.products:
                    self.products[pid].update(item)
                    updated.append(self.products[pid])
                else:
                    err = {"code": "not_found", "message": f"product {pid} not found"}
                    errors.append(err)
                    updated.append(err)
            return 200, {"create": created, "update": updated, "errors": errors}
        if path == "products/categories" and method == "GET":
            return 200, list(self.categories.values())
        if path == "products/categories" and method == "POST":
            cid = self._next_cat
            self._next_cat += 1
            row = {"id": cid, "name": (json_body or {}).get("name", "")}
            self.categories[cid] = row
            return 201, row
        if path == "media" and method == "POST":
            mid = self._next_media
            self._next_media += 1
            row = {"id": mid, "source_url": f"http://wc.test/wp-content/uploads/fake-{mid}.jpg"}
            self.media[mid] = row
            return 201, row
        return 404, {"message": f"unhandled {method} {path}"}

    # -- test helpers ---------------------------------------------------------

    def call_count(self) -> int:
        return len(self.calls)
