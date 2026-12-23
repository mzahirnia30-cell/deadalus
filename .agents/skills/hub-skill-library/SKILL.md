---
name: hub-skill-library
description: Download skills and datasets from the Hugging Face Hub into DAEDALUS — SKILL.md repos, tree/raw endpoints, dataset pulls with size caps. Load when the user asks to install a skill from HF, search the hub, or fetch a dataset for training/eval.
---

# HF Hub as a skill & dataset library (v1.12)

**Client:** `src/main/skillHub.ts` (main process, plain `fetch` — no python needed) ·
**IPC:** `skills:search` · `skills:install` · `datasets:pull` · **Chat:** `/skills search <q>` · `/skills get <org/repo>` · `/skills data <org/repo>`

## Format reality (per HF docs, agents-skills)

- A **skill on the Hub** = a model or dataset repo containing `SKILL.md`
  (agentskills.io spec — same frontmatter DAEDALUS already parses: `name`, `description`).
- Curated marketplace lives at `huggingface/skills`; any repo with a SKILL.md is installable.
- Datasets are ordinary Hub datasets; a skill may *reference* them — we report the
  reference and pull only on explicit request.

## Endpoints used

| Need | URL |
|---|---|
| search | `GET https://huggingface.co/api/{models\|datasets}?search=<q>&limit=20` |
| file tree | `GET https://huggingface.com/api/{models\|datasets}/<org/repo>/tree/main` |
| raw file | `GET https://huggingface.co/{org/repo\|datasets/org/repo}/resolve/main/<path>` |

## Install rules (honest caps, not silent truncation)

- Repo id must match `org/name` (`[A-Za-z0-9._-]+/[A-Za-z0-9._-]+`) — anything else refused.
- **No SKILL.md in the tree → refused** with that exact reason (a random model repo is not a skill).
- Skill payload: SKILL.md + sibling text files ≤ 2 MB each, ≤ 20 MB total, ≤ 30 files;
  anything over is listed as `skipped` with its size — reported, never hidden.
- Gated repos (401/403) → "گیت‌شده — نیازمند ورود/HF token" — never a fake empty install.
- Datasets: `.jsonl .json .csv .parquet .md` ≤ 64 MB/file, ≤ 256 MB total; oversize files
  land in `skipped` with size + the `huggingface-cli download` command to fetch them manually.
- Destination: repo checkout → `.agents/skills/<name>/` (shows up in `/skills` immediately);
  standalone mode → `<userData>/skills/<name>/`. Datasets → `<userData>/datasets/<org>/<repo>/`.

## Honesty rules

- Search hits are what the API returned (`downloads`, `lastModified` verbatim) — no ranking magic.
- `hasSkill` in results comes from an actual tree fetch per top hit — if the tree call
  failed, the row says `hasSkill: undefined` ("بررسی نشد"), not `false`.
- Install reports a per-file ledger: `written[]` + `skipped[]` + byte totals.
- License: installed skill files keep their upstream license; DAEDALUS does not re-license.
