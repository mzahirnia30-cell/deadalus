# DAEDALUS Studio — GitHub Proposal

## What it is

**DAEDALUS Studio** is a desktop AI agent for architecture. You type a project
brief — in English or Persian — and it turns it into a scored design concept
and an mm-exact command plan inside **Autodesk Revit 2026**, through the
Model Context Protocol (MCP).

> «ویلا ۲۰۰ متری، دو اتاق خواب، استخر» → program → massing → plan → Revit

The core engine is **deterministic and local**. It works **with no API key**.
An LLM is only an optional narrative layer on top.

## Who it is for

- Architects and BIM modelers who already work in Revit 2026.
- Persian- and English-speaking designers who want briefs parsed in their own
  language (bilingual, 10/10 regression suite).
- Teams that need traceable, reversible agent decisions — every step lands in
  a decision trace (`agent.db`), never a black box.

## No-API model story (the headline)

| Mode | How | Needs |
|---|---|---|
| **No key at all** | Built-in deterministic engine: brief → concept → Revit plan | Nothing — works offline |
| **Claude, no API key** | Claude (ACP · Claude Code login) — your existing Claude subscription, local adapter, all MCP servers attached | Node.js 22+, Claude login |
| **Claude with API key** | Anthropic native Messages API (`x-api-key`), native tool use | Anthropic key |
| **GPT / other clouds** | OpenAI-compatible presets: OpenAI, DeepSeek, Gemini, Groq, xAI, Mistral, OpenRouter, Kilo, Liara… | Provider key |
| **Local models** | LM Studio (`localhost:1234`), Ollama (`localhost:11434`), custom OpenAI-compatible endpoints | A local server running |
| **Offline fallback** | When the network dies, the app auto-switches to the local brain (e.g. the fine-tuned Qwen 3.5 9B Revit model) — only on real transport failure, never masking auth errors | LM Studio + loaded model |

## Sponsorship

- **GitHub Sponsors** — button enabled via `.github/FUNDING.yml`. Receiving
  payouts needs: 2FA, a supported payout region, Stripe Connect, and tax form
  (W-9 / W-8BEN). If the maintainer's region is not supported, the waitlist
  path applies.
- **Region-free alternative** — Ko-fi or Buy Me a Coffee (keys already in
  `FUNDING.yml`, just uncomment). Money goes straight to the Ko-fi/BMC
  account; GitHub's payment system is not involved.
- Suggested tiers: $3/mo (name in README), $10/mo (early builds + roadmap
  vote), $25/mo (private design-review channel).

## Success metrics

| Metric | 90-day target | Where to read it |
|---|---|---|
| Release downloads | 500+ | Release page asset counts |
| Stars | 100+ | Repo page |
| Issues / PRs | 10+ answered | Issues tab |
| Sponsors | 5+ | Sponsors dashboard |

## Next steps

1. Publish release `v1.17.0` with NSIS installer + portable + `SHA256SUMS`.
2. Set repo About (description, website = releases link) and topics:
   `revit`, `mcp`, `electron`, `architecture-ai`, `claude`, `local-llm`.
3. Set the social preview image (Dashboard screenshot) in repo Settings.
4. Create Ko-fi handle, fill `FUNDING.yml`, enable Sponsorships.
5. Code signing for the installer (removes the SmartScreen warning) — later.

---

## خلاصهٔ فارسی

دِیدالوس استودیو یک ایجنت دسکتاپ معماری است: از یک بریف فارسی/انگلیسی،
کانسپت امتیازدار و پلان دقیق داخل Revit 2026 می‌سازد و همه‌چیز از طریق
MCP قابل ردیابی است. **هسته بدون هیچ API کار می‌کند.** با کلاد هم بدون
کلید API (با لاگین اشتراک Claude Code) وصل می‌شود، با GPT و گیت‌وی‌های
دیگر هم کار می‌کند، و با مدل‌های لوکال (LM Studio / Ollama) حتی آفلاین.
اسپانسری: اول GitHub Sponsors، و چون پرداخت به ایران محدود است، مسیر
جایگزین Ko-fi آماده شده است.
