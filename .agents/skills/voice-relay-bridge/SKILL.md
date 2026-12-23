---
name: voice-relay-bridge
description: The voice ↔ API interaction space — a local model (LM Studio) fronts the user's speech, formulates the message, and the main API is addressed AS IF talking to the local peer. Load when wiring voice turns through the local co-pilot, debugging the relay, or explaining how the framing works.
---

# Voice Relay Bridge — the interaction space (v1.12)

**Goal (user's spec):** voice input should travel through the LOCAL model, and the main API
should believe it is conversing with that local model — not with a raw microphone transcript.

## Topology

```
mic → whisper (local STT) → transcript
        │
        ▼
[ interaction space — voiceRelay.ts ]
  1. probeOfflineCopilot()  → is the local brain REALLY there? (multi-port 1234/1235)
  2. local:chat IPC (main)  → LM Studio formulates the turn (no CORS: main process fetch)
  3. envelope               → "[DAEDALUS-Local · <model>]\n<formulated text>"
        │
        ▼
main API (cloud) receives a message whose sender line identifies the local peer
        │
        ▼
reply → TTS (edge or local engine) → speaker → mic re-arms (speakUntilDone)
```

## The framing contract

- The envelope prefix `[DAEDALUS-Local · revit-qwen3.5-9b]` is what makes the main API
  address the local model as its interlocutor. It is **visible to the user too** — the
  framing is presentation, not deception of the human.
- The local formulator system-prompt (`LOCAL_FORMULATOR`) tells the local model to output
  ONLY the cleaned message (intent + context), in the user's language.

## Honesty rules (non-negotiable)

1. **Every downgrade is announced.** Local probe failed → send the RAW transcript directly
   and flash the reason (`relay error → ارسال مستقیم`). Never silently drop the relay,
   never pretend the local model spoke when it did not.
2. **`relayed:false` carries the reason.** The result object distinguishes
   user-disabled / bridge-missing / probe-failed / empty-answer — each with its own message.
3. **The envelope never invents a model id.** `localModel` comes from the probe's own
   `/v1/models` answer, not from settings.
4. `local:chat` timeout is bounded (30s) and returns `ok:false` — a hung LM Studio must
   not freeze the voice loop; the loop falls back to direct send.
5. The relay is **opt-in** (`settings.voiceRelay.enabled`); default OFF until the user
   flips it in Settings ▸ Voice.

## Failure matrix

| Condition | `sent` | `relayed` | surfaced |
|---|---|---|---|
| disabled | raw transcript | false | — (silent by design: user chose this) |
| no bridge / browser preview | raw | false | error text |
| probe down (both ports) | raw | false | probe error text |
| local returned empty | raw | false | "بدون متن" |
| local answered | envelope+text | true | success flash with model id |

## Related

- `offlineCopilot` skill surface: multi-port probe, dummy apiKey `lm-studio-local`
  (defeats withRescue rerouting — the relay must NOT reroute local failures to cloud).
- `higgsfield-3d-revit` for the model-side of the pipeline; this skill is voice-side only.
