## DAEDALUS Studio 1.17.0

AI architectural agent for Revit 2026 — brief in, scored concept + mm-exact
Revit plan out. Works with **no API key**: the deterministic engine is local.

### Highlights

- **Claude without an API key** — Claude (ACP · Claude Code login) runs the
  whole MCP fleet (revit-design-mcp, revit-mcp, architecture) from your
  existing Claude subscription. Settings → Claude shows Node.js, the local
  adapter and your login with one real test.
- **Local models, first-class** — LM Studio (`localhost:1234`) and Ollama
  (`localhost:11434`) presets, plus an automatic offline co-pilot: when the
  network drops, the app switches to your local brain (fine-tuned Qwen 3.5
  9B) — and only on transport failure, never masking real auth errors.
- **Appearance Studio** — 10 full themes (Holo 2060, Nebula, Blueprint,
  Persian Garden…), live preview, accent colour, material, typography and
  saved custom themes.
- **Unreal Stage** — Unreal MCP server + Unreal engineer on the team;
  SM6 + hardware ray tracing in the DaedalusViz template.
- **Honest provider layer** — keyless gateways heal dead model ids to live
  ones, 401s are reported as 401s, nothing is ever faked as "connected".

### Downloads

| File | Pick this if… |
|---|---|
| `DAEDALUS Studio Setup 1.17.0.exe` | You want the installer (shortcuts + auto-updates) |
| `DAEDALUS Studio 1.17.0.exe` | You want the portable build, no installation |

### Verify the download

```bash
sha256sum -c SHA256SUMS
# or on Windows PowerShell:
Get-FileHash "DAEDALUS Studio Setup 1.17.0.exe"
```

### Requirements

- Windows 10/11 x64, Revit 2026 (only for live model execution — the design
  engine runs without it).
- Optional: Node.js 22+ (Claude ACP), LM Studio or Ollama (local models).

### Notes

- Revit must be launched by you — Windows UAC blocks unattended launches by
  design. Everything downstream of a running Revit works.
- Portable builds do not auto-update; the NSIS installer does
  (`latest.yml` + differential `.blockmap` are attached to this release).
