"""SQLite catalog: discovery queue, canonical products, issues, runs, images."""

from __future__ import annotations

import json
import sqlite3
import threading
import time
from pathlib import Path

from .model import Product

SCHEMA = """
CREATE TABLE IF NOT EXISTS products (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_site TEXT NOT NULL,
  source_url TEXT NOT NULL,
  source_sku TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'discovered',
  data TEXT NOT NULL DEFAULT '{}',
  sources TEXT NOT NULL DEFAULT '{}',
  content_hash TEXT DEFAULT '',
  wc_id INTEGER,
  sku TEXT DEFAULT '',
  last_payload TEXT NOT NULL DEFAULT '{}',
  issues TEXT NOT NULL DEFAULT '[]',
  discovered_at TEXT,
  updated_at TEXT,
  imported_at TEXT,
  UNIQUE(source_site, source_url)
);
CREATE INDEX IF NOT EXISTS idx_products_site_status ON products(source_site, status);
CREATE TABLE IF NOT EXISTS images (
  url TEXT PRIMARY KEY,
  sha1 TEXT DEFAULT '',
  path TEXT DEFAULT '',
  size INTEGER DEFAULT 0,
  fetched_at TEXT
);
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT,
  site TEXT,
  started_at TEXT,
  finished_at TEXT,
  ok INTEGER DEFAULT 1,
  summary TEXT NOT NULL DEFAULT '{}',
  report_path TEXT DEFAULT ''
);
CREATE TABLE IF NOT EXISTS dest_products (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL DEFAULT '',
  sku TEXT DEFAULT '',
  model TEXT DEFAULT '',
  price REAL,
  currency TEXT DEFAULT '',
  permalink TEXT DEFAULT '',
  store TEXT DEFAULT '',
  seen_at TEXT
);
CREATE TABLE IF NOT EXISTS price_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  dest_id INTEGER NOT NULL,
  model TEXT DEFAULT '',
  old_price REAL,
  new_price REAL,
  market_median REAL,
  sources TEXT NOT NULL DEFAULT '[]',
  applied INTEGER DEFAULT 0,
  note TEXT DEFAULT '',
  created_at TEXT
);
"""

VALID_STATUSES = ("discovered", "extracted", "review", "imported", "failed")


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


class Store:
    def __init__(self, path: str | Path):
        self.path = Path(path)
        if str(self.path) != ":memory:":
            self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.RLock()
        self.db = sqlite3.connect(str(self.path), check_same_thread=False)
        self.db.row_factory = sqlite3.Row
        self.db.execute("PRAGMA journal_mode=WAL")
        with self._lock:
            self.db.executescript(SCHEMA)
            self.db.commit()

    # ------------------------------------------------------------- discovery

    def upsert_urls(self, site: str, urls: list[str]) -> tuple[int, int]:
        new = existing = 0
        now = _now()
        with self._lock:
            for url in urls:
                cur = self.db.execute(
                    "SELECT id FROM products WHERE source_site=? AND source_url=?",
                    (site, url),
                )
                if cur.fetchone():
                    existing += 1
                    continue
                self.db.execute(
                    "INSERT INTO products (source_site, source_url, status, discovered_at, updated_at)"
                    " VALUES (?,?,?,?,?)",
                    (site, url, "discovered", now, now),
                )
                new += 1
            self.db.commit()
        return new, existing

    # --------------------------------------------------------------- queries

    def get(self, site: str, url: str) -> dict | None:
        cur = self.db.execute(
            "SELECT * FROM products WHERE source_site=? AND source_url=?", (site, url)
        )
        row = cur.fetchone()
        return dict(row) if row else None

    def list_products(self, site: str, statuses: tuple[str, ...] | list[str] | None = None,
                      limit: int | None = None, offset: int = 0) -> list[dict]:
        sql = "SELECT * FROM products WHERE source_site=?"
        params: list = [site]
        if statuses:
            marks = ",".join("?" * len(statuses))
            sql += f" AND status IN ({marks})"
            params.extend(statuses)
        sql += " ORDER BY id"
        if limit:
            sql += " LIMIT ? OFFSET ?"
            params.extend([limit, offset])
        cur = self.db.execute(sql, params)
        return [dict(r) for r in cur.fetchall()]

    def counts(self, site: str | None = None) -> dict:
        sql = "SELECT source_site, status, COUNT(*) AS n FROM products"
        params: tuple = ()
        if site:
            sql += " WHERE source_site=?"
            params = (site,)
        sql += " GROUP BY source_site, status"
        out: dict[str, dict[str, int]] = {}
        for row in self.db.execute(sql, params):
            out.setdefault(row["source_site"], {})[row["status"]] = row["n"]
        return out

    def wc_id_for(self, site: str, url: str) -> int | None:
        row = self.get(site, url)
        return row["wc_id"] if row else None

    # ------------------------------------------------------------- extraction

    def save_extraction(self, site: str, url: str, product: Product,
                        sources: dict, status: str = "extracted") -> None:
        now = _now()
        with self._lock:
            self.db.execute(
                """UPDATE products SET status=?, data=?, sources=?, content_hash=?,
                   source_sku=?, updated_at=? WHERE source_site=? AND source_url=?""",
                (
                    status,
                    product.to_json(),
                    json.dumps(sources, ensure_ascii=False),
                    product.content_hash(),
                    product.source_sku,
                    now,
                    site,
                    url,
                ),
            )
            self.db.commit()

    def set_status(self, site: str, url: str, status: str) -> None:
        if status not in VALID_STATUSES:
            raise ValueError(f"invalid status {status!r}")
        with self._lock:
            self.db.execute(
                "UPDATE products SET status=?, updated_at=? WHERE source_site=? AND source_url=?",
                (status, _now(), site, url),
            )
            self.db.commit()

    def add_issue(self, site: str, url: str, issue: str) -> None:
        row = self.get(site, url)
        if not row:
            return
        issues = json.loads(row["issues"] or "[]")
        if issue not in issues:
            issues.append(issue)
        with self._lock:
            self.db.execute(
                "UPDATE products SET issues=?, updated_at=? WHERE source_site=? AND source_url=?",
                (json.dumps(issues, ensure_ascii=False), _now(), site, url),
            )
            self.db.commit()

    # --------------------------------------------------------------- import

    def set_import(self, site: str, url: str, wc_id: int, payload: dict) -> None:
        with self._lock:
            self.db.execute(
                """UPDATE products SET status='imported', wc_id=?, last_payload=?,
                   updated_at=?, imported_at=? WHERE source_site=? AND source_url=?""",
                (wc_id, json.dumps(payload, ensure_ascii=False), _now(), _now(), site, url),
            )
            self.db.commit()

    def import_ready(self, site: str, limit: int | None = None) -> list[dict]:
        return self.list_products(site, statuses=("extracted", "review", "imported"),
                                  limit=limit)

    def product_from_row(self, row: dict) -> Product:
        return Product.from_dict(json.loads(row["data"] or "{}"))

    # ---------------------------------------------------------------- images

    def image_seen(self, url: str) -> str | None:
        cur = self.db.execute("SELECT path FROM images WHERE url=?", (url,))
        row = cur.fetchone()
        return row["path"] if row else None

    def add_image(self, url: str, sha1: str, path: str, size: int) -> None:
        with self._lock:
            self.db.execute(
                "INSERT OR REPLACE INTO images (url, sha1, path, size, fetched_at) VALUES (?,?,?,?,?)",
                (url, sha1, path, size, _now()),
            )
            self.db.commit()

    # ------------------------------------------------------------------ runs

    def record_run(self, kind: str, site: str, started: str, ok: bool,
                   summary: dict, report_path: str = "") -> int:
        with self._lock:
            cur = self.db.execute(
                """INSERT INTO runs (kind, site, started_at, finished_at, ok, summary, report_path)
                   VALUES (?,?,?,?,?,?,?)""",
                (kind, site, started, _now(), 1 if ok else 0,
                 json.dumps(summary, ensure_ascii=False), report_path),
            )
            self.db.commit()
            return int(cur.lastrowid or 0)

    def last_run(self, kind: str | None = None) -> dict | None:
        sql = "SELECT * FROM runs"
        params: tuple = ()
        if kind:
            sql += " WHERE kind=?"
            params = (kind,)
        sql += " ORDER BY id DESC LIMIT 1"
        cur = self.db.execute(sql, params)
        row = cur.fetchone()
        if not row:
            return None
        out = dict(row)
        out["summary"] = json.loads(out["summary"] or "{}")
        return out

    # ------------------------------------------------- destination mirror

    def save_dest_products(self, rows: list[dict]) -> int:
        now = _now()
        with self._lock:
            for row in rows:
                self.db.execute(
                    "INSERT OR REPLACE INTO dest_products "
                    "(id, name, sku, model, price, currency, permalink, store, seen_at) "
                    "VALUES (?,?,?,?,?,?,?,?,?)",
                    (int(row.get("id") or 0), row.get("name", ""), row.get("sku", ""),
                     row.get("model", ""), row.get("price"), row.get("currency", ""),
                     row.get("permalink", ""), row.get("store", ""), now))
            self.db.commit()
        return len(rows)

    def dest_products(self, limit: int | None = None) -> list[dict]:
        sql = "SELECT * FROM dest_products ORDER BY id"
        params: list = []
        if limit:
            sql += " LIMIT ?"
            params.append(limit)
        return [dict(r) for r in self.db.execute(sql, params).fetchall()]

    # ------------------------------------------------------- price history

    def record_price_change(self, dest_id: int, model: str, old_price, new_price,
                            market_median=None, sources=None, applied: int = 0,
                            note: str = "") -> int:
        with self._lock:
            cur = self.db.execute(
                "INSERT INTO price_changes (dest_id, model, old_price, new_price, "
                "market_median, sources, applied, note, created_at) VALUES (?,?,?,?,?,?,?,?,?)",
                (int(dest_id), model, old_price, new_price, market_median,
                 json.dumps(sources or [], ensure_ascii=False), 1 if applied else 0,
                 note, _now()))
            self.db.commit()
            return int(cur.lastrowid or 0)

    def price_changes(self, limit: int = 50) -> list[dict]:
        rows = self.db.execute(
            "SELECT * FROM price_changes ORDER BY id DESC LIMIT ?", (limit,)).fetchall()
        out = []
        for r in rows:
            d = dict(r)
            d["sources"] = json.loads(d["sources"] or "[]")
            out.append(d)
        return out

    def close(self) -> None:
        with self._lock:
            self.db.close()
