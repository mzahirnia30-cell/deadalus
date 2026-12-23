---
name: deadalus-growth
description: >-
  Orchestrator skill: enumerate sibling skills, invoke them on real work,
  record every interaction in the growth ledger, and reflect on the delta.
  Use when the user asks DAEDALUS to grow, learn a new capability, reuse past
  designs, or "call your other skills".
---

# Deadalus Growth — the skill that calls skills

**Canon:** `docs/governance/DEADALUS-MIND-CONSTITUTION.md`
**App surface:** `/skills`, `/growth` in DAEDALUS Studio chat (reads real data — never invent totals)

## The loop (repeat forever)

1. **Enumerate** — read `.agents/skills/*/SKILL.md` frontmatter (`name`, `description`).
   In the Studio app this is exactly what `skills:list` returns; the `/skills`
   command renders it. Never claim more skills than the catalog shows.
2. **Select** — pick the smallest set of sibling skills that can do the current
   job. Read the chosen `SKILL.md` files before acting on their domain.
3. **Invoke** — do the real work (design brief → `design-orchestration` reading
   order; Blender op → `design-daedalus-blender-adapter`; Revit plan →
   `revit-prompt-design`). One writer per object (see `design-orchestration`).
4. **Record** — after each interaction append one line to
   `knowledge/growth-log.jsonl`:
   `{"at":"<ISO>","skill":"<name>","task":"<one-line>","outcome":"pass|fail|partial","evidence":"<file or seed>"}`
   The Studio app records the same events through `/skills` + `/growth`
   (settings key `skillUsage`) — two views of one ledger, both honest.
5. **Reflect** — compare this ledger against the last one. Growth = more skills
   invoked, more designs remembered, higher best scores. State the delta or say
   "no growth this round" — never inflate.

## Hard rails

- Growth is **recorded**, not asserted. No ledger line → no claim.
- Do not binge-read skills: select by task, invoke, record, stop.
- Catalog counts come from the real scan; packaged apps report 0 honestly.
- Reflection ≠ self-modification. New skills still go through the knowledge
  lifecycle (`daedalus-knowledge-lifecycle`), not auto-writes.
