---
name: design-architecture-skill-taxonomy
description: >-
  Picks the next named architecture skill from the 200k+ DAEDALUS taxonomy
  (STUB vs SEEDED vs VALIDATED). Use when the user says an architect has
  hundreds of thousands of skills, asks for more than five skills, or wants
  the architecture capability map. Never binge 100k SKILL.md files. One next
  skill plus evidence.
---

# Design — Architecture skill taxonomy (capability map)

**Map:** `experiments/ba-architecture-skill-taxonomy-001/TAXONOMY.md`  
**Machine:** `experiments/ba-architecture-skill-taxonomy-001/evidence/taxonomy.jsonl` (~250k named)  
**Generator:** `python experiments/ba-architecture-skill-taxonomy-001/generate_taxonomy.py`  
**Sheet router (5 SKILL.md):** `design-architecture-drawing-set`  
**Street Eye cousin:** `daedalus-street-eye-skill-catalog` (1000+ visual craft, different lab)

## Honesty law

- **Named count ≠ mastered.** ~250,000 STUB names are a **map of an architect’s skill space**, not 250k learned files.
- `SEEDED` = a Codex `SKILL.md` or live experiment exists (~12 today).
- `VALIDATED` = experiment + PNG / Revit view Self-Read. **0 today.**
- `degree_claim=false` · `bim_pass=false` · not نظام مهندسی · not 100k markdown binge.

استاد 2026-08-19: «نه کافی نیست یه معمار صد ها هزار اسکیل داره» — correct about **space**. Wrong if read as “write 250k SKILL.md this afternoon.”

## 18 sections (the split)

S0 برنامه · S1 سایت پلان · S2 طراحی پلان · S3 برش · S4 نما · S5 جزئیات · S6 چشم · S7 بیم · S8 سازه · S9 تاسیسات · S10 محوطه · S11 سواد ضوابط · S12 ترسیم · S13 داخلی · S14 بافت · S15 حرفه · S16 اقلیم · S17 پله/عمودی

Required **sheets** for a building claim remain four: سایت + پلان + برش + نما (`design-architecture-drawing-set`).

## Pick next (mandatory)

1. Read `TAXONOMY.md` counts. Do not open the whole jsonl into chat.
2. Next Priority is `ARCH-000001` `circulation-diagram-before-walls` until it is SEEDED with evidence (استاد: راهرو + فضای تقسیم).
3. If studio `CHUNK_LOCK` is HELD and you are not holder → **no Revit write**. You may still name/diagram on disk.
4. Run **one** falsifiable chunk. Update that row’s status. Do not binge the next 50 stubs.
5. CF-01: millimetres stay hypotheses unless sourced.

## Anti-binge

- Do not generate 250k `SKILL.md` files.
- Do not claim the jsonl is a diploma.
- Combinatorial stubs are **atoms** (room × act × climate × scale), not 250k unique human courses.

## After a chunk

Update taxonomy status for that ID only (do not regenerate IDs). JOURNAL the evidence path. Keep `bim_pass=false`.
---
