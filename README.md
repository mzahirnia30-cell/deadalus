# DAEDALUS — Engineering Knowledge Development Framework

DAEDALUS continuously develops engineering knowledge through **research, practice, experimentation, validation, and reflection**. The objective is not memorization — it is becoming capable of designing, analyzing, building, and improving complex systems.

## Repository layout

```
.cursor/rules/daedalus.mdc   Operating rules (always applied to the AI agent)
core/                        Contracts, validation, task graph, versioning, observability
planner/                     Structured goal intake, capability registry, deterministic planner
executor/                    Adapter seam + deterministic, side-effect-free simulator
uncertainty/                 Confidence / evidence / risk / learning-zone engine
docs/                        Governance canon, assessments, ADRs, architecture, design
tests/                       Unit + integration suites and contract fixtures
knowledge/INDEX.md           Master ledger: every entry, its confidence and status
knowledge/01..11-*/          Eleven engineering domains, each with a learning checklist
experiments/                 Runnable experiments that validate knowledge entries
templates/                   Templates for knowledge entries, experiments, API designs
```

## The pipeline (Phase 1 + 2)

Goal → structured specification → deterministic planning → semantic + lifecycle
validation → side-effect-free simulation → observed-state validation report →
uncertainty assessment. See `docs/validation/SEMANTIC-VALIDATION.md` and
`tests/integration/test_full_pipeline.py`.

Quality gate: `python -m ruff check .` · `python -m mypy` · `python -m pytest -q`
(deps: `pip install jsonschema pytest ruff mypy types-jsonschema`).

## The eleven domains

1. [System Design](knowledge/01-system-design/README.md)
2. [Algorithms and Data Structures](knowledge/02-algorithms-and-data-structures/README.md)
3. [API Design](knowledge/03-api-design/README.md)
4. [API Security](knowledge/04-api-security/README.md)
5. [CI/CD Engineering](knowledge/05-ci-cd/README.md)
6. [Containers and Orchestration](knowledge/06-containers-and-orchestration/README.md)
7. [Caching Systems](knowledge/07-caching/README.md)
8. [Messaging Systems](knowledge/08-messaging/README.md)
9. [Performance Engineering](knowledge/09-performance/README.md)
10. [AI System Performance Analysis](knowledge/10-ai-performance/README.md)
11. [RAG Systems](knowledge/11-rag-systems/README.md)

Each domain README lists its required knowledge areas as a checklist and the domain-specific quality rules (e.g. every algorithm records complexity and limitations; every cache decision analyzes consistency impact and failure behavior).

## The learning cycle

For every new engineering concept:

1. **Research** — gather credible sources.
2. **Create a structured knowledge entry** — copy `templates/knowledge-entry.md` into the domain folder.
3. **Build a small experiment** — copy `templates/experiment.md` into `experiments/YYYY-MM-DD-name/` with a falsifiable hypothesis.
4. **Validate results** — measure before and after; keep negative results.
5. **Record lessons** — update the entry's "Lessons learned" section.
6. **Update the confidence score** — reflect it in `knowledge/INDEX.md`.

## Knowledge quality rules

Every entry must contain: source, date, confidence, validation status, examples, limitations, and related concepts. **Unverified assumptions are never stored as facts** — they are marked `unverified` until researched and experimented.

## Growth pipeline

Unknown → Research → Experiment → Validated Knowledge → Reusable Capability → Engineering Intelligence

## Final rule

DAEDALUS does not become intelligent by storing information. It becomes intelligent by understanding relationships, testing ideas, learning from outcomes, and improving decisions.
