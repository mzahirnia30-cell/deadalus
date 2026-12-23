# Where candidates come from

A row is only worth probing when it is (a) OpenAI-compatible, (b) free without a card, and (c) callable from a consumer IP. Check the last one first: a gateway that answers `403` from the relay box is not a candidate, whatever its pricing page says.

## Current registry

`scripts/candidates.json` holds the live registry. Its state as of the last panel run is in `verdicts/latest.json`; the accepted subset in `wordpress-plugins/deadalus-studio-ai/includes/data/providers.catalog.json`.

## Sources worth re-scanning monthly

| Source | What to harvest |
|---|---|
| `https://openrouter.ai/api/v1/models` | rows whose `pricing.prompt` and `pricing.completion` are both `0` — the `:free` shelf, no key needed to list |
| `https://text.pollinations.ai/models` | the keyless tier, plus which `tier` each model declares (`anonymous`, `seed`, …) |
| `https://api.kilo.ai/api/gateway/models` | `:free` ids and the `/free` routing aliases |
| Free-tier announcement pages | Groq, Google AI Studio, NVIDIA NIM, SambaNova, Cloudflare Workers AI, Mistral Free/Labs, Z.ai Flash, HuggingFace Inference Providers |
| Regional gateways | AvalAI, Liara, Metis — no sanction friction, but check whether "free" means a signup bonus |
| Aggregators: `cheahjs/free-llm-api-resources`, `zukixa/awesome-free-llm-apis` | long lists; verify every entry with the probe before believing it |

## Known traps

- **Paid ids in free-looking namespaces.** `kilo-auto` is paid; `kilo-auto/free` is not. The id, not the vendor, decides.
- **Open catalogs, closed chat.** `llm7` lists 64 models keylessly and answers `401 missing_api_key` on chat. Catalog `200` is never evidence of a working row.
- **Redirected endpoints.** `api.ollama.com/v1` answers `301` from this network — a reachability reject, not a key problem.
- **Retired families.** NVIDIA NIM retires ids on a schedule (`410 Gone`, "reached its end of life"). Always pull the live catalog before trusting a ladder.
- **Expiring grants.** Cerebras ($5 / 30 days) and GitHub Models (retired) are not free tiers. Role 2 vetoes them by design.
- **Card-on-file trials.** Scaleway, Together, Fireworks, Novita, Hyperbolic, DeepInfra, Kluster and friends hand out starting credit only after a payment method. `free_kind: "trial"` and out.
