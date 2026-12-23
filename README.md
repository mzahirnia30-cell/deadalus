<h1 align="center">DAEDALUS Studio</h1>

<p align="center"><b>Natural-language architectural brief → scored design concept → mm-exact Revit model, over MCP.</b></p>

<p align="center">
  <a href="https://github.com/mzahirnia30-cell/Deadalus/releases/latest"><img src="https://img.shields.io/badge/Download-latest%20release-0A8A8A?style=for-the-badge" alt="Download latest release"></a>
  <a href="https://github.com/mzahirnia30-cell/Deadalus/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-2f81a7?style=for-the-badge" alt="License: MIT"></a>
  <a href="https://github.com/mzahirnia30-cell/Deadalus/stargazers"><img src="https://img.shields.io/badge/Stars-⭐-e3b341?style=for-the-badge" alt="Stars"></a>
</p>

<p align="center">🚫 <b>No API key needed.</b> 100% local deterministic engine.</p>

Type a project brief in English or Persian — *"ویلا ۲۰۰ متری، دو اتاق خواب، استخر"*, "office tower, 8 storeys, glass facade" — and DAEDALUS parses it into a structured program, generates scored massing and floor-plan concepts, renders them as SVG plans, and executes a precise, chunked command plan against a live **Autodesk Revit 2026** model through the Model Context Protocol.

<div align="center">

| | |
|---|---|
| ![Dashboard](docs/screenshots/v117-dashboard.png) | ![Chat](docs/screenshots/v117-chat.png) |
| **Dashboard** — decision trace, token budget, lessons | **Chat** — talk to your architectural agent (FA/EN) |
| ![Design](docs/screenshots/v117-design.png) | ![Agent Teams](docs/screenshots/v117-agent-teams.png) |
| **Design** — Brief Assistant, Prompt→Revit, Floor Plan, Tenjin | **Agent Teams** — 14 MCP-backed specialist agents |
| ![Claude setup](docs/screenshots/v117-settings-claude.png) | ![Settings](docs/screenshots/v117-settings.png) |
| **Claude without an API key** — ACP login checklist, all green | **Settings** — providers, local models, appearance |

</div>

## 🤖 Agent Teams — 14 specialists, one brief

The **Agent Teams** tab runs a crew of 14 specialist agents (bilingual FA/EN)
behind your brief — each agent owns one job and calls the MCP servers directly:

- **Brief & program** — parses your text into rooms, areas, storeys, and site limits
- **Concept & massing** — 6 seeded variants, scored on compactness, daylight, circulation, program fit
- **Floor plan & facade** — shelf-packed layouts and facade styles, ranked per variant
- **Revit execution** — turns the winning concept into a mm-exact, chunked command plan for live Revit 2026
- **Memory & lessons** — keeps what worked, skips what failed, auto-iterates N seeds and keeps the best design

<div align="center">

![Agent Teams — 14 MCP-backed specialist agents](docs/screenshots/v117-agent-teams.png)

**Agent Teams** — the full crew, live in the app (v1.17.0)

</div>

You can also talk to the crew one-to-one in **Chat**, or let the whole pipeline
run hands-free: brief → concept → scored plan → Revit model.

## ⭐ Like it? Give it a star — it really helps.

## Features

| Capability | Status |
|---|---|
| Bilingual (FA/EN) brief parsing — building types, room counts, areas, storeys, site vs. gross disambiguation | ✅ Working, 10/10 regression suite |
| Deterministic design engine — 6 massing variants, seeded (same seed = same design), program stacking, room shelf-packing, facade styles | ✅ Working |
| Scored critique — compactness / daylight / circulation / program-fit, with per-variant ranking | ✅ Working |
| mm-exact Revit command plans — grids, levels, slabs, shell walls, interior partitions, doors, windows; chunked ≤5 items/call | ✅ Working, schema-validated |
| Natural-language → concept → Revit plan in the desktop app (Chat + Prompt→Revit tabs) | ✅ Working |
| Live execution against **running** Revit 2026 via the bridge plugin (WebSocket :8083) | ✅ Working when Revit is up |
| Agent memory + auto-iterate (run N seeds, keep the best-scoring design) | ✅ Working |
| Appearance Studio — 10 themes, live preview, custom saved themes | ✅ Working (1.17.0) |
| Unreal Stage — Unreal MCP server + SM6 ray tracing template | ✅ Working (1.17.0) |
| Revit 2026 unattended launch | ❌ Blocked by Windows UAC by design — the user launches Revit |

## Models — without an API key

The core pipeline never needs an LLM. When you want one, pick your brain:

| Mode | How | Needs |
|---|---|---|
| **No key at all** | Built-in deterministic engine only — brief → concept → Revit plan | Nothing |
| **Claude, no API key** | Claude (ACP · Claude Code login) — your Claude subscription, local adapter, full MCP fleet attached | Node.js 22+ + Claude login |
| **Claude API** | Anthropic native Messages API, native tool use | Anthropic key |
| **GPT & other clouds** | OpenAI-compatible presets: OpenAI, DeepSeek, Gemini, Groq, xAI, Mistral, OpenRouter, Kilo, Liara… | Provider key |
| **Local models** | LM Studio (`localhost:1234`), Ollama (`localhost:11434`), any OpenAI-compatible endpoint | A local server running |
| **Offline fallback** | Network drops → auto-switch to the local brain (e.g. fine-tuned Qwen 3.5 9B). Only on real transport failure — a 401 stays a 401 | LM Studio + loaded model |

## Download

**[⬇ Download the latest release](https://github.com/mzahirnia30-cell/Deadalus/releases/latest)**

| File | Pick this if… |
|---|---|
| `DAEDALUS Studio Setup 1.17.0.exe` | You want the installer (shortcuts + auto-updates) |
| `DAEDALUS Studio 1.17.0.exe` | You want the portable build, no installation |

Verify the download with `SHA256SUMS.txt` (attached to each release), or
`Get-FileHash` on Windows PowerShell.

## Quickstart

### 1. Just run it (Windows, no key)

1. Download the installer above and install.
2. Open DAEDALUS Studio → Chat → type a brief. The deterministic engine
   answers with no provider configured.

### 2. Connect Claude without an API key

1. Settings → Claude · اتصال — Node.js 22+ and the local adapter check
   themselves; press «ورود با Claude» and log in with your Claude account.
2. Chat now runs agentic Claude with every MCP server attached.

### 3. Use a local model

1. Start LM Studio (or Ollama), load a model, enable the local server.
2. Settings → AI Providers → LM Studio / Ollama → Test connection.

### 4. Live Revit execution (Windows + Revit 2026)

1. Build the plugin once (see `mcp-servers-for-revit/README.md`) and install
   it under `%APPDATA%/Autodesk/Revit/Addins/2026`.
2. **Launch Revit 2026 yourself** (UAC requires a human click) and open a
   project.
3. The plugin starts the WebSocket bridge on `localhost:8083` automatically.
4. In DAEDALUS Studio → Design → *Prompt → Revit* → «اجرا در Revit».

### From source

```bash
cd apps/daedalus-studio
npm install
npm run typecheck
npm run dev          # Vite + Electron
npm test             # agent-teams harness against real MCP servers
```

The design server alone (no Revit needed):

```bash
cd revit-design-mcp
npm test
node src/index.js    # stdio MCP server — wire into any MCP client
```

## Architecture

```
apps/daedalus-studio        (Electron + React + Zustand)
  Chat ──────┐   Design ──┐
             ├──► agentRouter ──► deterministic engines
  Brief ─────┘         ▼
            main process (mcp.ts) ── spawns MCP servers
         │ stdio JSON-RPC                │ stdio JSON-RPC
         ▼                               ▼
revit-design-mcp          mcp-servers-for-revit/server (26 tools)
parse → design → plan     execute_in_revit ── WebSocket :8083
                                                   revit-plugin (C#)
                                                   Live Revit 2026
```

## Sponsor ❤️

This is free, MIT-licensed software. If it saves you hours of Revit tedium,
consider sponsoring — the button is at the top-right of this repo (GitHub
Sponsors / Ko-fi — see `.github/FUNDING.yml`).

## Limitations (honest)

- **Revit must be launched by the user** — UAC blocks unattended launches.
- **Windows + Revit 2026 only** for live execution; the engine is
  cross-platform.
- The bridge runs steps sequentially (≤5 items/call) — a full villa is a
  couple of minutes, not seconds.
- No IFC/DWG import; generated models are native Revit elements only.

## License

MIT — see [LICENSE](LICENSE). Not affiliated with Autodesk or Anthropic.
Claude is a trademark of Anthropic, PBC.

---

## فارسی (خلاصه)

**دِیدالوس استودیو** یک ایجنت دسکتاپ معماری است: بریف فارسی/انگلیسی می‌دهید
(«ویلا ۲۰۰ متری، دو اتاق خواب، استخر») و خروجی یک کانسپت امتیازدار و
پلان دقیق داخل Revit 2026 است که از طریق MCP اجرا می‌شود. **هسته بدون هیچ
API کار می‌کند.** با کلاد هم بدون کلید API (با لاگین اشتراک Claude Code)
وصل می‌شود، با GPT و مدل‌های لوکال (LM Studio / Ollama) هم کار می‌کند و
وقتی اینترنت قطع شود خودکار به مدل لوکال برمی‌گردد.

📥 دانلود: [Releases](https://github.com/mzahirnia30-cell/Deadalus/releases/latest) — نسخهٔ نصبی (آپدیت خودکار) یا پرتابل.
⭐ اگر خوشتان آمد، یک ستاره بدهید.
