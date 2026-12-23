---
name: wp-liara-agent
description: WordPress WooCommerce AI agent backed by Liara first — chat loop, tools, relay, token compact. Load when working on wordpress-plugins/deadalus-studio-ai or debugging chat abort, Liara auth, relay stalls, or agent web access.
---

# WP Liara Agent

Upgrade path chosen: **ارتقای پلاگین فعلی** (no rewrite). Liara is primary; free pool is fallback; relay bridges geo-blocks.

## Liara contract (developers.liara.ir, verified 2026-09-30)

- `POST https://ai.liara.ir/api/{workspaceID}/v1/chat/completions`
- Headers: `Authorization: <api-key>` (RAW key, NO Bearer prefix) + `Content-Type: application/json`
- Body: `model, messages[{role,content}], stream, stream_options{include_usage}, max_tokens|max_completion_tokens, temperature, top_p, tools[{type:function,function{name,description,parameters}}], tool_choice, reasoning, response_format`
- 200: `{id, model, choices[{message{role,content,tool_calls}, finish_reason}], usage{prompt_tokens, completion_tokens, total_cost_toman}}`
- Errors are distinct: 400 shape / 401 key / 402 quota / 403 geo / 503 upstream. Surface each, never collapse to "Error".
- Ladder lives in `.agents/skills/free-provider-discovery/scripts/candidates.json` (id `liara`); verdicts in `includes/data/providers.catalog.json`. Never hand-add a row to the chain.

## Rules (from sibling skills)

- `api-integration`: one owner per protocol (`DS_Providers` builds URLs/parses); live `GET /models` discovery; timeout on every fetch; retry only idempotent reads; mask keys (`••••`); fail fast with layer+cause+fix.
- `woocommerce/agent-skills:abilities-api-implement`: Domain class shape, loader-only registrar, paged envelope, in-plugin contract tests.
- `deadalus-architecture-agent-app`: loop PERCEIVE → RETRIEVE → ACT → VERIFY; stop PASS | FAIL_CLOSED | NEEDS_USER. No silent fallback data.
- `free-provider-discovery`: 5-reviewer panel; `trial` vetoed; reasoning-only 200 = failure; polite probing (spaced calls).

## Chat transport (the abort bug)

- `assets/chat.js:stream()` NDJSON over POST; idle watchdog 45s → `ctl.abort('ds-idle-timeout')` → Persian message, never raw DOMException.
- Server MUST emit `ping` every ≤8s during relay poll (`DS_Relay::call`) and cURL progress (`DS_Stream::attempt`): `onEvent` ignores `ping` except watchdog reset.
- Relay poll interval 0.25s; deadline = `max(15, timeout)`; on timeout mark `abandoned` and fall to direct chain.

## Relay (the 7-minute stall)

- Job carries full `config{id,type,base_url,api_key,chat_path,model,local}`; worker MUST `row_from_job()` for unknown ids FIRST (Liara/bionic), then pool, then rest.
- `row_from_job`: `path = /chat/completions if chat_path is None else chat_path` (`""` = base IS endpoint, Pollinations-style).
- Reasoning-only retry (worker AND site PHP since 2.6.4): no artificial `max_tokens` — chat/plan calls omit it (provider default); retry = no `reasoning_effort` + unbounded (doubled only when the caller set an explicit cap) + a third try with a «direct answer» order. Site PHP: 600s per model call, 600s turn budget, 1800s plan+build budget.

## Web tools (SSRF-guarded, ported from apps/daedalus-studio/src/main/webText.ts)

- `web_search`: multi-engine: DDG/Bing/Mojeek/Wikipedia, no key, ≤10 results `{title,url,snippet}`.
- `web_fetch`: http/https only; block loopback + 10/8, 172.16/12, 192.168/16, 169.254/16, 0/8, 127/8 unless `computer` power ON (= consent); 15s timeout; 2MB cap; HTML→text (strip script/style, block tags→newline); 20KB return slice.
- Power `web`, default OFF. Via relay when host IP blocked.

## Token compact (`ds_compact` option)

- ON: tool block = `name:args-schema` lines only; history 10→4 turns; planner brief 6×1200→3×600 chars; memories 12→6.
- OFF (default): full block (debug).

## Before finish

`python tools/verify_syntax.py` → `python tools/build_zip.py` → deploy → live Liara probe → one real multi-step Woo task. Never ship `relay/relay.json` (excluded in `build_zip.py`).
