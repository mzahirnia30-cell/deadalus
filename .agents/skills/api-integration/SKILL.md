---
name: api-integration
description: >-
  Integrating an external HTTP API into the studio (AI providers, MCP bridges,
  any credentialed service): credential recognition, capability discovery,
  timeout/retry policy, error taxonomy and secret hygiene. Distilled from MIT
  6.031 (contracts, fail fast) and MIT 6.824 (RPC failure models).
---

# API Integration

An integration is a contract with a machine you do not control. Most integration bugs are not bugs in the remote API — they are missing decisions on your side: no timeout, no shape check, no single owner for the protocol.

## Recognize the credential on sight

Every provider marks its credentials with a stable prefix (`crsr_` for Cursor, `sk-` for OpenAI). Paste-time recognition beats documentation: when a key's prefix identifies its provider, the type, name and base URL are decided in one place — a prefix table — and the user configures nothing. If a stored key's prefix disagrees with its configured type, that is a finding to report, not a case to accommodate.

## Discover capabilities before using them

Never hardcode a list you can enumerate. Fetch the live catalog (`GET /v1/models`, MCP `tools/list`), cache nothing you cannot refresh, and render what the server returns — including an explicit AUTO/default entry when the API documents "omit the field to use the default". A hardcoded catalog silently diverges the day the provider ships a new model.

## One owner per protocol

Each remote protocol has exactly one module that speaks it. The main process owns provider HTTP (keys never enter the renderer); the renderer owns display. If two files build the same URLs or parse the same response shape, one of them is wrong.

## RPCs fail in all three ways (6.824)

A network call can return a failure, return garbage, or never return. Therefore:

- Every fetch gets a timeout — a missing timeout is a hung UI.
- Retry only idempotent calls, and only transient failures (5xx, 429, network). Polling a long job is not retrying: treat each poll as fresh, tolerate transient poll errors, and keep a hard overall deadline.
- Validate the response shape before using it; a 200 with an unexpected body is a failure with a message, not a crash.

## Fail fast, with the next action (6.031)

Error messages name the layer and the fix: "Authentication failed (HTTP 401) — check your API key", not "Error". Distinguish auth (the key) from network (the path) from shape (the API changed). A geo-block on the provider's edge is not an invalid key — say so.

## Secrets never move or log

Keys live encrypted at rest, travel only over IPC to the owner module, and never appear in logs, errors or reports. Mask to `••••••••`; audits count capabilities, they never print credentials.

## Degrade honestly

When a provider is unreachable, the UI says what failed and why. It does not fall back to fake data, and an audit that could not check something reports "not verified" rather than PASS.

## Before you finish

| Mistake | Fix |
| --- | --- |
| Provider type picked from a dropdown after the key is pasted | Prefix table decides type, name, base URL at paste time |
| Model or tool list hardcoded from docs | Live capability discovery, with the documented default (AUTO) entry |
| Same endpoint built or parsed in two files | One owner module per protocol |
| Fetch without a timeout | Timeout on every call; hard deadline on every poll loop |
| Retrying a non-idempotent create | Retry only reads and idempotent ops; new id for creates |
| 200 with a wrong-shaped body parsed blind | Shape-check first, then fail with the real cause |
| "Error" with no next action | Layer + cause + fix in one line |
| Key pasted into a log, error or report | Mask everywhere; count, don't print |
| Unreachable provider silently skipped | Report the failure verbatim in the audit matrix |
