---
name: street-eye-live-sync
description: >-
  Street Eye Live Sync: render lean still or read user screenshot, run FAIL
  checklist (tree-roof clip, floaters, pink, white bars, 1900 massing when 2026
  asked, wrong scale), write VISION notes for 2026 craft, fix before claiming
  progress. Never sell inventory without PNG Self-Read. Use on every Street Eye
  Lab / district / facade / apartment still claim.
---

# Street Eye — Live Sync (agent “eye”)

**Canon protocol:** `experiments/ba-street-eye-lab-001/LIVE_EYE.md`  
**Gate helper:** `experiments/ba-street-eye-lab-001/scripts/live_eye_gate.py`  
**Visual QA:** `.cursor/skills/design-architect-visual-qa/SKILL.md`

## Hard truth

This is **best-effort still→gate**, not a true realtime Blender viewport hook.  
When the user pastes screenshots: treat them as **live truth** — process immediately, block claims, fix before next feature.

## Mandatory loop (every claim)

```
1. CAPTURE   — lean EEVEE still OR user screenshot path(s)
2. SELF-READ — Read PNG with vision; list what you see (not what you hope)
3. CHECKLIST — FAIL items below; any CRITICAL → stop shipping features
4. VISION    — 3–6 notes: what would make it more 2026 (glazing, panels, sill, rail)
5. FIX       — correct offenders in blend/script
6. RE-READ   — new still; only then update STATE eye
```

**Never:** inventory PASS without PNG Self-Read.  
**Never:** “PARTIAL_OK” while tree-in-roof / floaters / pink remain unlogged.

## FAIL checklist (block progress)

| ID | FAIL if |
|---|---|
| F-TREE | Tree trunk/canopy AABB intersects roof volume (or trees sit on roofs) |
| F-FLOAT | Props/lights/planes float mid-air without support |
| F-ORPHAN | Orphan white planes / helper grounds visible in still |
| F-PINK | Neon pink / hot magenta (M-GS-021) |
| F-WHITEBAR | Orphan white eave/fascia bars (M-GS-001) |
| F-1900 | Toy bungalow / Victorian porch junk when mandate is **2026 contemporary** (M-DIST-021) |
| F-SCALE | Collapsed append stacks, wrong-scale porch junk (M-DIST-018) |
| F-STOP | Stop face wrong / “2” / flat coin (M-DIST-010/019) |
| F-BURN | Lamp white burn blobs; gizmo spaghetti sold as beauty still (M-DIST-020) |

## VISION notes (required on every Self-Read)

Write explicitly what would improve toward **2026 residential**:

- Glazing ratio (larger picture / band windows vs tiny punched holes)
- Panel joint rhythm / cladding module
- Thin sill / flush or thin frames (not chunky craftsman trim)
- Balcony / Juliet rail when multi-story
- Parapet / flat or low-slope roof language
- Stoop vs deep Victorian porch

## Modeling-only phase

When `STATE.md` says **MODELING_2026_FOCUS**:

- Do **not** binge mailbox / hydrant / graffiti / furniture
- Fix CRITICAL clip/float only if blocking stills
- Facade → windows → skills growth order

## Output

After each tick, leave:

- Still paths under `artifacts/`
- Checklist + VISION in experiment `EYE_VERDICT.md` or lab `LIVE_EYE_REPORT.md`
- Honest eye: `STABILIZE_PARTIAL` / `FACADE_PARTIAL_OK` / still `FAIL` — never inflate
