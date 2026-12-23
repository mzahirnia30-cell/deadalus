---
name: daedalus-cpp-hybrid-eye
description: >-
  DAEDALUS hybrid stack: C++ owns architectural scale, mesh grammar (hollow
  windows, glass rails), and geometric Real Eye; roles collaborate via handoffs;
  Python/Blender only as thin importer. Use when user rejects Python Hands,
  asks for C++/collaboration/scale/real eye, or World Modeler geometry must not
  be bpy box spam.
---

# DAEDALUS — C++ hybrid Scale + Real Eye

**Experiment:** `experiments/ba-cpp-hybrid-eye-001/`  
**Knowledge:** `knowledge/04-architecture/hybrid-cpp-scale-eye-collaboration.md`  
**Complement:** `.cursor/skills/street-eye-live-sync` (PNG Self-Read still mandatory for visual PASS)

## Hard rules

1. **Do not** author new World Modeler window/door geometry in Python `build_*.py`.
2. **Do** change metres in `src/scale.hpp`, mesh in `src/mesh.cpp`, eye codes in `src/eye.cpp`.
3. Geometric Eye PASS ≠ visual PASS. After OBJ import, still run PNG Self-Read.
4. No fake Burj 90% / photoreal / GTA6 complete.

## Collaboration (دنیا با همکاری می‌چرخه)

| Role | Owns |
|---|---|
| Researcher | brief + honesty limits |
| ScaleKeeper | `scale.hpp` metres |
| MassingHand | C++ mesh → OBJ |
| EyeQA | `eye_report.json` + later PNG |
| Orchestrator | routes; never alone claims PASS |

## Scale literacy (must memorize as ratios)

| Element | Metres |
|---|---|
| Human height | 1.75 |
| Eye height | 1.60 |
| Door | 0.90 × 2.10 |
| Window module | 1.20 × 1.50 |
| Floor-to-floor | 3.00 |
| Balcony rail | ~1.10 |

## Real Eye geometric FAIL codes (block ship)

| Code | Meaning |
|---|---|
| E-WIN-FILL | Thick box in opening (fill cube) |
| E-RAIL-SOLID | Balcony guard too thick |
| E-DOOR-FLOAT | Door leaf too thick / floating slab |
| E-SCALE-HUMAN | Human proxy ≠ ~1.75 m |
| E-SCALE-TOY | Building toy vs human |
| E-F2F | Shell height ≠ storeys × F2F |
| E-NO-HUMAN | Missing scale figure |

## Run

```powershell
cd experiments\ba-cpp-hybrid-eye-001
.\build.ps1
```

## After each change

1. Rebuild + run `daedalus_eye`.
2. Read `output/eye_report.json`.
3. Update experiment `STATE.md`.
4. Only then optional Blender import + Live Eye PNG.
