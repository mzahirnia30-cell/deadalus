---
name: street-eye-pbr-stucco-asphalt-wood
description: >-
  L2 Street Eye — PBR maps with VISIBLE grain for stucco, asphalt, wood, roof,
  trim. Use for ba-learn-pbr-textures-001 / SK-0002. Cross-link design-materials-basics.
  Anti M-GS-021/022.
---

# Street Eye — PBR Stucco / Asphalt / Wood (SK-0002)

**Experiment:** `experiments/ba-learn-pbr-textures-001/` (`build_board.py`)  
**Cross-link:** `design-materials-basics` (Principled assignment) — this skill adds **maps + grain proof**.

## Procedure

1. Generate or load color/rough/bump PNGs (or equivalent node noise baked).
2. Principled: Image Texture → Base/Rough; Bump → Normal; Non-Color on data maps.
3. Board still close enough that grain is visible in PNG Self-Read.
4. **Ban** neon pink emission as “material progress”.

## Done when

Self-Read shows grain ≠ flat fill. Status → VALIDATED only then.
