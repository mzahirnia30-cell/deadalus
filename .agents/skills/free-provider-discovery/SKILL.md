---
name: free-provider-discovery
description: Finds, probes and judges free OpenAI-compatible LLM gateways, then writes the verified catalog the deadalus-studio-ai plugin and its relay consume. A provider reaches the automatic chain only when every reviewer accepts it — unreachable, key-gated, expiring-credit and dead-model rows get rejected with recorded evidence.
---

# Free provider discovery

The plugin's chat used to depend on a hand-written preset list. That list is why chat died: a paid model id (`kilo-auto`) sat at the head of the chain returning `401 PAID_MODEL_AUTH_REQUIRED`, a default model went EOL (`410 Gone`), and a gateway that *looked* keyless in its catalog answered `401` on chat. Hand-written presets decay silently.

This skill replaces the authored list with a **reviewed** one. Providers are not described; they are probed, and then rejected or accepted by a panel whose verdict is written to disk with the evidence that produced it.

## The panel

Five reviewers. Each one can veto, and a row enters the automatic chain only when all of them accept. Roles 1, 3 and 4 are *evidence* (the probe); roles 2, 4 and 5 are *judgement* (the rubric).

| # | Reviewer | Question | Evidence |
|---|---|---|---|
| 1 | **Reachability** | Does it answer from *this* vantage point? | `GET {catalog}` + `POST {chat}` status and latency from the desktop/relay box |
| 2 | **Free-tier** | Is it free *permanently*? | `free_kind`: `keyless` or `free_tier` pass; `trial` is vetoed |
| 3 | **Protocol** | Is a 200 actually an answer? | answer text vs reasoning-only trace, OpenAI/Anthropic shape, tool-call deltas |
| 4 | **Model liveness** | Which ids of the ladder are still alive? | per-model 200/400/404/410 with `model_unavailable`/`EOL`/`gone` |
| 5 | **ToS** | Is this row safe to automate? | advisory flag, listed in the report — never silently trusted |

Vantage point is a decision, not a default. This project measures from the **desktop that runs the local relay**, because Kilo answers `200` from that IP and `403` from the Iranian WordPress host. A row rejected here as `geo_blocked` is a candidate for re-probing behind a different relay, not a dead end.

## How to run it

```bash
# 1. evidence (roles 1, 3, 4) — real HTTP from this machine, keys optional
python .agents/skills/free-provider-discovery/scripts/probe_providers.py
python .agents/skills/free-provider-discovery/scripts/probe_providers.py --only pollinations,kilo

# 2. judgement (roles 2, 4, 5) — writes the catalog the plugin reads
python .agents/skills/free-provider-discovery/scripts/verdict.py

# 3. the plugin must then be rebuilt and redeployed
python wordpress-plugins/deadalus-studio-ai/tools/verify_syntax.py
python wordpress-plugins/deadalus-studio-ai/tools/build_zip.py
```

`verdict.py` exits non-zero when **nothing** is accepted. That is treated as an outage: the chat chain would have no verified row to call.

### Outputs

| Path | Consumer |
|---|---|
| `verdicts/raw-<ts>.json` | the raw probe evidence |
| `verdicts/verdict-<ts>.json`, `verdicts/latest.json` | the panel report |
| `wordpress-plugins/deadalus-studio-ai/includes/data/providers.catalog.json` | `DS_Providers::catalog()` — the chain, the UI rows and the verdict badges |
| `wordpress-plugins/deadalus-studio-ai/relay/providers.free.json` | `relay/ds_relay.py` default pool |

## Adding a candidate

1. Append a row to [scripts/candidates.json](scripts/candidates.json): `id`, `label`, `base_url`, `chat_path` (`""` when the base URL *is* the endpoint, as with Pollinations), `catalog_url`, a **priority ladder** of `models`, `free_kind`, `quotas`, `signup_url`.
2. Probe it, then read its verdict. Never add a row straight to the plugin's chain.
3. When a row is rejected, fix the *cause* it names — `models_dead` means the ladder is stale, `geo_blocked` means try a relay vantage, `expiring_credit` means find a different gateway rather than adding a card.

New places to look are listed in [candidate-sources.md](candidate-sources.md). The rules that decide every verdict are in [rubric.md](rubric.md); the exact report shape is [verdict-schema.json](verdict-schema.json).

## Non-negotiables

- **A model id is not a provider.** `kilo-auto` is paid and `kilo-auto/free` is not; the ladder retries the next id before the row is given up.
- **A reachable catalog is not a working chat.** `llm7` lists 64 models with no key and answers `401` on chat. Only the *chat* result decides.
- **A 200 is not an answer.** A reasoning-only reply has `content == ""`; treat it as a failure and move on.
- **Never write credentials into the plugin folder.** The probe reads `relay/relay.json`; it is excluded from every zip.
- **Polite probing only.** Free tiers are rate limited and the store's host runs an anti-robot filter. Space the calls; a burst of probes looks exactly like the abuse the relay exists to avoid.
