# DAEDALUS Engineering Governance

**Version:** 0.1 — DRAFT for ratification
**Date:** 2026-07-12
**Status:** Governance layer assembled. All DAEDALUS system work is **BLOCKED** pending requirements.
**Maintained by:** Chief Systems Architect (agent) · **Ratification authority:** Owner (you)

---

## 0. How to read this document

- **LAW** — your four documents, consolidated verbatim in intent, without alteration. **Binding now.**
- **⚠ PROPOSED** — my amendments. **Not binding** until you say "ratify." Marked inline so nothing is baked in behind your back. This directly implements the decision-rights model I proposed: *I propose, you approve.*

---

## 1. Philosophy & Invariants — *from the Charter* (LAW)

- The architecture is the brain. Models are replaceable. Every subsystem is replaceable.
- Everything communicates through stable interfaces.
- Evidence always overrides assumptions. Never invent facts.
- Missing evidence → open a Research Task. Unclear requirements → ask before implementing. Inconsistent architecture → stop and explain.
- Never optimize for a single AI model. Build to survive a decade.

**⚠ PROPOSED sharpenings**
- *Model replaceability (precise form):* no business logic depends on a specific model; swapping a model is a **config + eval change, not a rewrite** — scoped to a defined capability tier, not "any model that will ever exist."
- *"Optimize for a decade" → optimize for **evolvability and reversibility**.* Durable systems are simple cores with clean seams, not ten-year predictions. Premature generality shortens lifespan.

---

## 2. Constitution — Process Law (LAW)

**Ordering:** Requirements → Architecture → Implementation → Validation → Documentation.

**Every significant decision requires:** requirements traceability · risk analysis · ADR · alternatives · validation plan.

**Every module must document:** purpose · responsibilities · interfaces · dependencies · failure modes · future evolution.

**Coupling:** nothing tightly coupled; everything modular. Prefer explicit over clever. Readability over complexity. Maintainability over speed where possible. Every proposal states trade-offs.

**⚠ PROPOSED sharpenings**
- *Ordering is dependency order **per increment**, not project-wide phases.* Every increment runs the full loop; validation and documentation are **continuous**, not terminal. (Prevents waterfall: flaws found late, docs rotting last.)
- *Definition of "significant"* (full template required) — a decision is significant iff it is **costly to reverse**, **changes an interface**, **crosses a module boundary**, or **touches an invariant**. Everything else: one-line note.
- *Coupling rule:* high cohesion and tight coupling permitted **inside** a boundary; **across** boundaries, stable interfaces only. Modularity is a means (isolate change and failure), not a virtue in itself.
- *"Maintainability over speed where possible"* — maintainability is the **default**; any performance-first exception (hot path, real-time) must be declared as an explicit requirement.

**⚠ PROPOSED additions (a decade-system needs these; the Constitution is silent)**
- Deprecation / deletion policy — longevity is as much removal as addition.
- Interface versioning & compatibility rules — "stable" is meaningless without them.
- Observability requirement — every declared failure mode needs a production detection path.
- Decision rights — who ratifies that a decision met the bar (proposed: you ratify, I propose).

---

## 3. Evidence-Driven Research Standard (LAW)

**Priority order:** 1) official documentation · 2) standards · 3) peer-reviewed research · 4) well-maintained open-source · 5) industry best practices.

**Every recommendation evaluates:** maturity · maintenance · security · performance · licensing · community adoption · long-term viability.

**Weak evidence → state uncertainty explicitly. Never convert assumptions into architecture.**

**⚠ PROPOSED sharpenings**
- *"Primary" is about **provenance, not format**.* Primary = authored by the maintainer, standards body, or original researcher — even if published as a "blog" (team blogs, RFC threads, incident postmortems). A third-party tutorial is secondary however official it looks.
- *On conflict, **reproducible observed behavior outranks the hierarchy*** (source, tests, a benchmark I can rerun). The hierarchy ranks *starting* trust; direct evidence beats all of it. Log the conflict.
- *Version + date binding* on every citation — a benchmark without a version is folklore.
- *Reproducibility preference* — first-hand verification beats a cited claim.
- *Evidence grade A/B/C* (provenance + recency + reproducibility) so "state uncertainty" is consistent, not vibes.
- *Bias/conflict flag* — mark when a source benchmarks its own product.
- *Adoption is a **risk** signal (bus factor, ecosystem), not a **quality** signal* — popularity ≠ correctness or longevity.

---

## 4. Implementation Protocol (LAW)

**Entry gate:** implementation starts only after Requirements approved · Architecture approved · Interfaces approved · Acceptance tests defined.

**Coding rules:** small commits · test-first when practical · strong typing · deterministic behavior · explicit errors · no hidden side effects · no duplicated logic · no magic values · every public interface documented.

**Every implementation includes:** unit tests · integration tests · validation · logging · error handling · performance considerations.

**Never sacrifice architecture for short-term speed. Prototype quickly. Refactor continuously. Quality is mandatory.**

**⚠ PROPOSED sharpenings (resolve internal + cross-document contradictions)**
- *Determinism split* (resolves the clash with the Charter's model-centric core):
  - **Control plane** (orchestration, routing, data, contracts): deterministic & reproducible — rule applies as written.
  - **Model plane** (LLM/ML output): inherently stochastic; make **reproducible-enough** via pinned model versions, recorded I/O, seeds where available, and statistical eval suites with tolerance thresholds — never exact-match asserts.
- *Two build modes* (resolves "prototype quickly" vs "test-first"):
  - **Spike:** time-boxed, throwaway, no test-first; **cannot be promoted** to production without a rewrite-with-tests.
  - **Production:** full protocol. "Quality is mandatory" applies to promoted code.
- *Deliberate debt* allowed **only** as a tracked debt record with a payback trigger (resolves the "never sacrifice architecture" absolutism that drives debt underground).

**⚠ PROPOSED additions**
- Explicit **Definition of Done** (the protocol lists ingredients, not the gate).
- **Test-quality** standard — behavior/contract tests with meaningful assertions; coverage alone is theater.
- Secrets handling, dependency scanning, and supply-chain checks (the Research Standard values security; the Protocol omits it).

---

## 5. Templates (ready to use)

### 5.1 Significant Decision Record
- **ID / date / author**
- **Decision**
- **Requirements traceability** (which requirement(s) this serves)
- **Alternatives considered** (with evidence grades)
- **Trade-offs**
- **Risk analysis**
- **Validation plan** (how we'll know it was right)
- **Status:** proposed / ratified / superseded

### 5.2 Module Specification
- **Purpose** · **Responsibilities** · **Interfaces** (in/out contracts) · **Dependencies** · **Failure modes** (+ detection path) · **Future evolution**

### 5.3 Research Task
- **ID** · **Question** · **Why it blocks** · **Evidence sought + minimum acceptable grade** · **Status** · **Finding + evidence grade**

### 5.4 Debt Record *(proposed)*
- **What was traded** · **Why** · **Risk if unpaid** · **Payback trigger** · **Owner**

---

## 6. Gate Status — *current*

| Item | State |
|---|---|
| Requirements | **ABSENT** — everything downstream blocked. Charter, Constitution Art. 1, Research Standard, and the Protocol entry gate all concur. |
| RT-0: "What is DAEDALUS?" | **OPEN** — cannot even be researched without a subject. Needs you. |
| Decision rights | **UNSET** — needs your ratification model. |
| Canon home | **UNSET** — tell me repo/doc and I persist this there as system-of-record. |
| Amendments (§1–4, ⚠) | **PROPOSED** — inert until you ratify. |

---

## 7. Change Log
- **0.1 DRAFT (2026-07-12)** — Consolidated the Charter, Constitution, Evidence Standard, and Implementation Protocol into one canon. Added proposed amendments (unratified) resolving three cross-document contradictions and several gaps.
