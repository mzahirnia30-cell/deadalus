# Rubric

Order matters: a later reviewer never rescues a row an earlier one vetoed.

## Hard rejects (veto, no exceptions)

| Code | Condition | Why |
|---|---|---|
| `expiring_credit` | `free_kind == "trial"` | A credit that expires is not a free tier. The chain must not depend on it — Cerebras' $5/30-day grant and AvalAI's signup bonus are exactly this. |
| `unreachable` | every request returned `http == 0` | timeout / DNS / TLS from this vantage point. |
| `geo_blocked` | keyless chat answered `403` | closed to this IP (Kilo and Chutes answer `403` to Iranian server IPs). Re-probe behind the relay instead of adding a key. |
| `models_dead` | every ladder id answered `400/404/410` with `model_unavailable` / `EOL` / `gone` | the row is alive but its ids are not; fix the ladder. |
| `reasoning_only` | `200` with `reasoning` and empty `content` on every attempt | the user sees «thinking» and then nothing. |
| `quota_spent` | keyless row answered `402`/`429` and has no key | an anonymous window that is already closed cannot back a chain. |

## Accept paths

| Verdict | Access | Condition |
|---|---|---|
| `accept` | `keyless` | chat answered `200` **with answer text** and no key was sent |
| `accept` | `keyed` | chat answered `200` with answer text once a free-tier key was supplied, and `free_kind != "trial"` |
| `key_required` | `keyed` | catalog reachable, keyless chat `401`, `free_kind == "free_tier"` — usable after a free signup, but not in the automatic chain until a key is stored |

Anything else is `reject`. `key_required` is deliberately **not** accepted: the chain would burn a turn on a guaranteed `401`.

## Model liveness

A dead id is one failure, not a dead provider. The probe walks the priority ladder and records each attempt; the verdict keeps only ids that produced text, and the plugin marks a failed id dead for 24h while it retries the row's next id. A ladder with no live id is `models_dead`.

Recognised dead-model signals (case-insensitive, in `error.code`, `error.type` or `error.message`):

```
model_unavailable · model_not_found · not_found · no longer available
does not exist · invalid model · unknown model · end of life · end_of_life
decommission · gone
```

`paid_model_auth_required` is also a dead-id signal for a *keyless* row — it means the id is on the paid shelf, as with `kilo-auto`.

## Protocol notes

- Shapes accepted: `choices[0].delta`, `choices[0].message`, Anthropic `content[]`.
- Reasoning fields: `reasoning`, `reasoning_content`, `thinking` — never counted as answer text.
- `tool_calls` in the reply is **not** an answer; it is a signal the gateway wraps tool use. The plugin rebuilds the fenced block from it, but the provider's verdict still requires text on the plain ping.
- `Accept: text/event-stream` plus `stream: true` is how the plugin calls in production; the probe uses non-streaming pings so a verdict is cheap and unambiguous.

## Vantage point

Recorded per verdict in `evidence.vantage`. Acceptance is **vantage-relative by design**:

- `desktop` (owner's machine / relay) — the reference. Kilo passes here.
- `server` (WordPress host) — stricter; rows that fail here but pass on the desktop are the whole reason the local relay exists.

Never merge the two into one verdict. A row accepted on one vantage and rejected on the other is a *routing* fact, and the plugin's relay-first path is what acts on it.

## ToS (advisory)

Role 5 flags, it does not veto — automate a row only if its terms allow programmatic use, and keep the call rate low. Keyless anonymous tiers (Pollinations) and free developer tiers (Groq, Gemini) are generally fine at store scale; a 50-request/day row is a fallback, not a workhorse. Record the flag in the report instead of quietly relying on a row.
