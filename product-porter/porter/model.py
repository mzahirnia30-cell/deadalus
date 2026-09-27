"""Canonical product model — the shape every tier produces and the importer consumes."""

from __future__ import annotations

import hashlib
import json
import time
from dataclasses import dataclass, field, fields

KEY_FIELDS = ("title", "price", "images", "description", "brand", "short_description")


def _now() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())


@dataclass
class Product:
    source_site: str = ""
    source_url: str = ""
    source_sku: str = ""
    title: str = ""
    brand: str = ""
    price: float | None = None
    sale_price: float | None = None
    currency: str = ""
    images: list[str] = field(default_factory=list)
    description: str = ""
    short_description: str = ""
    categories: list[str] = field(default_factory=list)
    attributes: dict = field(default_factory=dict)
    spec_fields: list[dict] = field(default_factory=list)  # [{name, value}] ordered spec rows
    availability: str = ""  # instock | outofstock | ""
    rating: float | None = None
    review_count: int | None = None
    updated_at: str = field(default_factory=_now)

    def missing_fields(self) -> list[str]:
        missing = []
        for name in KEY_FIELDS:
            value = getattr(self, name)
            if value in (None, "", [], {}):
                missing.append(name)
        if not self.price and not self.sale_price:
            if "price" not in missing:
                missing.append("price")
        return missing

    def effective_price(self) -> float | None:
        """Lowest selling price (sale wins when present)."""
        if self.sale_price is not None:
            return self.sale_price
        return self.price

    def content_hash(self) -> str:
        payload = "|".join(
            [
                self.title or "",
                str(self.effective_price() if self.effective_price() is not None else ""),
                ",".join(self.images[:3]),
                self.availability or "",
            ]
        )
        return hashlib.sha1(payload.encode("utf-8")).hexdigest()

    def wc_sku(self) -> str:
        """Deterministic SKU used for idempotent upserts in WooCommerce."""
        if self.source_sku:
            base = f"porter-{self.source_site}-{self.source_sku}"
        else:
            digest = hashlib.sha1(self.source_url.encode("utf-8")).hexdigest()[:10]
            base = f"porter-{self.source_site}-{digest}"
        return base[:64]

    def to_dict(self) -> dict:
        return {f.name: getattr(self, f.name) for f in fields(self)}

    @classmethod
    def from_dict(cls, data: dict) -> "Product":
        known = {f.name for f in fields(cls)}
        return cls(**{k: v for k, v in data.items() if k in known})

    def to_json(self) -> str:
        return json.dumps(self.to_dict(), ensure_ascii=False)
