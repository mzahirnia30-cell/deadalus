---
name: csharp-fullstack-revit
description: Fullstack C# agent for DAEDALUS — dotnet 8 SDK, Revit 2026 plugin builds (DaedalusBIMBridge), CodeRunner C# snippets, build/test/verify loop with honest exit codes. Load when writing, building or debugging C# for Revit, .NET class libraries, or the BIM bridge.
---

# C# Fullstack for DAEDALUS (verified on this machine, 2026-09-24)

## Toolchain (live-verified)

- **.NET SDK 8.0.404** at `C:\Program Files\dotnet\sdk` — `dotnet --version` must be run
  and reported BEFORE claiming any build capability.
- **Revit 2026 API DLLs** at `C:\Program Files\Autodesk\Revit 2026\` (RevitAPI.dll,
  RevitAPIUI.dll …) — the plugin csproj HintPaths point here.
- **Real green build (measured):** `dotnet build daedalus-bim-studio/revit-plugin/DaedalusBIMBridge.csproj -v q --nologo`
  → exit 0, 0 errors, 2× MSB3277 duplicate-reference warnings, 2.4s. Warnings are
  reported, never silenced.

## Project map

| Piece | Path | Role |
|---|---|---|
| Bridge plugin | `daedalus-bim-studio/revit-plugin/` | Application.cs (ribbon) · Commands.cs · CodeRunner.cs (executes C# in Revit) · RibbonUi.cs |
| csproj | `DaedalusBIMBridge.csproj` | net8.0-windows, refs Revit 2026 DLLs |
| Python push scripts | `daedalus-bim-studio/push_villa.py` | C# snippets (walls/floors/rooms/windows) sent through the bridge |
| MCP server | `daedalus-bim-studio/mcp_daedalus/` | FastMCP tools → bridge |

## The loop (what the agent actually runs)

1. `dotnet --version` — toolchain proof (skip-with-reason if absent; never fake).
2. `dotnet build <csproj> -v q --nologo` — parse exit code + stderr lines; **exit ≠ 0 = failed step with the real compiler messages**.
3. Tests: `dotnet test` runs ONLY if a `*Test*.csproj` exists — otherwise print
   `NO_TEST_PROJECT` (honest skip ≠ pass). This repo currently has NO test project:
   say so; do not claim "tests green".
4. In-Revit verification needs Revit running + the bridge (`.addin` loaded) — outside
   CI. Report as **unverified in-app** unless a bridge round-trip actually happened.

## C# conventions for this repo

- File-scoped namespaces off (Revit templates use block namespaces); `using Autodesk.Revit.DB;` + alias `RevitDoc = Document` where ambiguity arises.
- Every mutation inside `Transaction`/`TransactionGroup`; `ElementId` never assumed valid — check `IsValidObject` / `!= ElementId.InvalidElementId`.
- Units: never hardcode feet — Revit internal is feet; use `UnitUtils.ConvertToInternalUnits`.
- Collectors over `FilteredElementCollector(doc).OfCategory(...).WhereElementIsNotElementType()`.
- CodeRunner snippets: wrap in a method (`void Run(Document doc){...}`), no top-level statements, no external NuGets (only RevitAPI + mscorlib available in-process).
- Culture: string literals inside generated C# stay ASCII/English; Persian belongs in comments of the outer script, not in identifiers.

## Honesty rules (veritas)

- A build claim without its exit code is not a claim — run it or mark unverified.
- MSB3277 warnings ≠ failure; CS errors ≠ warnings. Quote the first 3 error lines verbatim.
- "Tests pass" requires a test project. This repo: `NO_TEST_PROJECT`.
- Loading the .addin into a live Revit session cannot be asserted from the CLI.
