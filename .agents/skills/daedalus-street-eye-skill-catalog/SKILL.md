---
name: daedalus-street-eye-skill-catalog
description: >-
  How DAEDALUS agents pick the next Street Eye Lab craft skill from the 1000+
  taxonomy. Learn-not-memorize, never binge stubs, NEVER_REPEAT gate, Priority
  queue. Use when starting/continuing ba-street-eye-lab-001 or asking "what
  skill next" for American-street eye craft.
---

# Street Eye — Skill Catalog (capability map)

**Taxonomy:** `experiments/ba-street-eye-lab-001/SKILL_TAXONOMY_1000.md` (≥1000 named skills)  
**Professor Priority:** `experiments/ba-street-eye-lab-001/SKILL_PRIORITY_PROFESSOR.md` · track `PROFESSOR_TRACK.md`  
**Ladder:** `experiments/ba-street-eye-lab-001/SKILL_LADDER.md` (execution order only)  
**Never-repeat:** `experiments/ba-street-eye-lab-001/NEVER_REPEAT.md`  
**State:** `experiments/ba-street-eye-lab-001/STATE.md`

## Honesty law

- **1000 stubs ≠ 1000 mastered skills.** `STUB` means named for the capability map only.
- `SEEDED` = SKILL.md or active experiment exists.
- `VALIDATED` = experiment path + lean EEVEE still + **PNG Self-Read** eye honesty.
- GTA6 = horizon only. No photoreal / 8K / 100% claims.

## Pick next skill (mandatory algorithm)

1. Read `STATE.md` → `next_skill_id` / Priority queue top of taxonomy.
2. Open that row in `SKILL_TAXONOMY_1000.md` — note domain, depends-on, NEVER_REPEAT.
3. If depends-on not VALIDATED/SEEDED → do dependency first.
4. Run **one** small falsifiable experiment (or continue its build).
5. Self-Read PNG; update taxonomy status + STATE; append MISTAKE_LOG if fail.
6. **Do not binge** the next 50 stubs. One skill → evidence → next.

## Learn not memorize

- Re-derive from stills + never-repeat IDs; do not dump ritual meshes.
- Prefer existing design skills when they cover the craft:
  - `design-materials-basics`, `design-doors-windows-assemblies`
  - `design-mesh-create-edit`, `design-blender-fundamentals`
  - `design-building-elements-details`, `design-architect-visual-qa`
  - `design-stairs-landings-guards`, `design-villa-to-lowrise-plans`
- Seeded street-eye skills under `.cursor/skills/street-eye-*/` deepen Priority rungs without duplicating design-* procedures.

## Anti-binge / anti-shame

- Do not reopen Grove neon-pink street as main deliverable.
- Do not invent 1000 SKILL.md files in one pass — grow VALIDATED via experiments.
- Neon pink emission windows = forever banned (M-GS-021).

## After each skill chunk

Update: taxonomy status line · `STATE.md` · experiment `inventory.json` eye · `AUTO_CONTINUE.md` next ID.
