---
name: product-fullspec
description: انتقال محصول full-spec به ووکامرس (title/price/images/short-spec/attributes/tags) با غنی‌سازی Kilo. Load when importing products, normalizing specs, or enriching with the Kilo gateway inside product-porter.
---

# Product Fullspec — DAEDALUS skill

Target store shape (see `product-porter/wp-plugin/kilo-spec-bridge/SITE-MAP.md`):
`short_description` IS the spec list (`product-fields-item` divs),
`attributes` are real WooCommerce attributes (visible, non-variation),
model token goes to `tags` (e.g. `ECAM310.80`), gallery is complete, prices capped.

## Pipeline (porter modules)

1. **Extract** (`porter/extract.py`, 5 tiers): `jsonld → embedded → spectable → selectors → llm`.
   Spectable reads `shop_attributes` tables, `product-fields-item` divs, `<dl>`, spec tables.
   Rows → ordered `spec_fields` + merged `attributes` + rebuilt `short_description`.
2. **Normalize** (`porter/normalize.py`): Persian digits, Toman/Rial, first paragraph
   fallback short, spec rows carried on `Product.spec_fields`.
3. **Source detail** (`porter/wcstore.py`): `parse_store_product` reads single-product
   `attributes/terms` + descriptions; `fetch_store_product(id)` for full bodies.
4. **Kilo enrich** (`porter/kilo.py`): OpenAI-compatible `/chat/completions`
   (`PORTER_LLM_BASE_URL=https://api.kilo.ai/api/gateway`, `PORTER_LLM_API_KEY`).
   Cached per spec hash in `spec_cache` — one call per spec, never per run.
   Rule-based values always win; the gateway only fills the missing.
5. **Import** (`porter/wcimport.py`): `map_product` writes `short_description` spec HTML,
   real `attributes`, model `tags`, `porter_spec` meta; `diff_payload` tracks all of them.
6. **Display** (`wp-plugin/kilo-spec-bridge/`): `[kilo_spec]` shortcode + auto render;
   rows from attributes → `porter_spec` → `porter_attr_*`.

## MCP tools (product-porter-mcp)

`porter_status`, `porter_extract_models`, `porter_price_report`,
`porter_dry_run` (no writes), `porter_price_dry_run` (no writes),
`porter_import_apply` / `porter_price_apply` (REAL WRITE, capped, needs WC creds),
`porter_enrich_spec` (Kilo, cached).

## Guardrails

- Default is dry-run; writes only with `--apply` + `--max-apply N` (veritas-protocol:
  report counts, models, percents — never claim a write without the report).
- Secrets only in `product-porter/.env` (gitignored): `WC_KEY/WC_SECRET`,
  `PORTER_LLM_API_KEY`. Never print them; echo masked prefixes only.
- One bad source must not kill a run (adapter errors land in report meta).
- Fuzzy title match stays review-only — never auto-applied.
