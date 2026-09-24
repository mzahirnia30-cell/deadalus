# DAEDALUS Studio (desktop app)

Electron + React + Zustand desktop application: the product surface of DAEDALUS.
It hosts the chat (agent-first, runs the deterministic design engine on design
briefs), the design tools (Brief Assistant, Prompt→Revit, Tenjin pipeline,
floor plans), agent teams backed by real MCP servers, and settings/provider
configuration.

See the [root README](../../README.md) for the full architecture and the
brief → concept → Revit story.

## Development

```bash
npm install
npm run typecheck   # three tsconfig targets: renderer, main, preload
npm run dev         # Vite dev server + Electron
npm test            # agent-teams harness against real MCP servers
npm run build       # production bundle
```

## Structure

```
src/main/        Electron main process: MCP server lifecycle (mcp.ts), AI providers, export IPC
src/preload/     Context bridge
src/renderer/    React app: routes, stores (Zustand), services (agentRouter, agentMemory, engines)
test/            Harness tests that speak real stdio JSON-RPC to the MCP servers
```

## Notes

- The Chat design path works **without any LLM provider** — it drives the same
  deterministic engine as the Design tab. LLMs are optional narrative layers.
- In a plain browser (no Electron bridge) the app degrades honestly: Revit
  execution and MCP spawning are disabled with explicit messages.
- Persistence goes through Electron IPC (settings store); nothing is faked in
  the UI — unavailable features are labelled, never simulated.
