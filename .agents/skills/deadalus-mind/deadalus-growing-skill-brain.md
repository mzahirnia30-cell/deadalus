# Deadalus System: growing skill-brain, not a static LLM

| Field | Value |
|---|---|
| Domain | 01-system-design |
| Date | 2026-08-14 |
| Source(s) | This repo: `AGENTS.md`; [`training/MASTERPLAN_v2.md`](../../training/MASTERPLAN_v2.md) (2026-08-09); Learning Constitution ADR-0024; [`docs/governance/DEADALUS-MIND-CONSTITUTION.md`](../../docs/governance/DEADALUS-MIND-CONSTITUTION.md); QLoRA (Dettmers et al., 2023, arXiv:2305.14314); LoRA (Hu et al., 2021); RAG (Lewis et al., 2020); catastrophic forgetting (McCloskey & Cohen, 1989; Kirkpatrick et al. EWC, 2017); MCP tool-use as this repo's Architecture/Revit/Eyes/ComfyUI/Blender stack; Street Eye skill catalog `.cursor/skills/daedalus-street-eye-skill-catalog/SKILL.md` |
| Confidence | 58% |
| Validation status | experimented |
| Knowledge state | IMPLEMENTED |
| Related concepts | [layered-plan-validation-pipeline.md](layered-plan-validation-pipeline.md); [deadalus-dataset-layer-map.md](deadalus-dataset-layer-map.md); [21-art-systems-grid/instruction-as-artwork.md](../21-art-systems-grid/instruction-as-artwork.md); [04-architecture/live-eye-visual-qa-architecture.md](../04-architecture/live-eye-visual-qa-architecture.md); [neural-io-not-secret-mind.md](neural-io-not-secret-mind.md); skill `daedalus-knowledge-lifecycle`; skill `deadalus-mind` |
| Lifecycle checkpoint | [`experiments/ba-deadalus-mind-001/lifecycle-checkpoint.md`](../../experiments/ba-deadalus-mind-001/lifecycle-checkpoint.md) |
| Graph node | deadalus-growing-skill-brain |

**Knowledge state** (maturity) is parallel to **Validation status** (ledger). Canon: [`docs/process/knowledge-states.md`](../../docs/process/knowledge-states.md).  
VERIFIED requires implementation + validation; MASTERED requires successful real-world usage; docs alone ≠ evidence. This entry is **IMPLEMENTED** after a thin Python experiment — **not VERIFIED**, **not AGI**, **not a trained omnimodal model**.

### Version stamp

Not a Blender Academy lesson. Python version stamped from experiment `run_meta.json` after execution — do not invent here.

| Field | Value |
|---|---|
| Blender Version | n/a |
| Python Version | 3.12.3 |
| API Version | constitution JSON v1.0 |
| Documentation Revision | 2026-08-14 |
| Source Revision | this entry + experiment folder |

## Lifecycle stage stamps (required)

| Stage | Done? | Link / note |
|---|---|---|
| Research | yes | AGENTS.md, MASTERPLAN_v2, QLoRA/RAG/continual-learning sources, existing MCP/ComfyUI/Blender |
| Understand | yes | user dream vs hardware: system not foundation |
| Model | yes | layers in “What it is” |
| Implement | yes | constitution + `experiments/ba-deadalus-mind-001/run.py` |
| Test | yes | experiment smoke assertions |
| Validate | partial | slice confirmed; not product runtime |
| Cross-Reference | yes | RELATED + INDEX + CF-SYS-01/02 |
| Engineering Proposal | pending | [EP-2026-08-14-017](../../docs/engineering-proposals/EP-2026-08-14-017-deadalus-mind-runtime-wiring.md) — **do not auto-apply** |
| Experiment | yes | `experiments/ba-deadalus-mind-001/` |
| Evidence Collection | yes | `experiments/ba-deadalus-mind-001/results/` |
| Peer Consistency Check | pending | author self-check vs MASTERPLAN/INDEX; استاد pending |
| Verified Knowledge | no | INDEX not `validated` |
| Knowledge Graph Update | yes | `knowledge/graph/edges.md` |
| Continuous Monitoring | | re-read if VRAM/stack or user constitution changes |

## What it is

Deadalus is a **growing skill-brain**: an LLM (optional local Qwen3.5-9B + QLoRA) plus Python tools plus accumulating skills plus a knowledge lifecycle plus multimodal **backends**. It is the opposite of a static downloaded chatbot that never learns, and also the opposite of a mythical single network that ate every art dataset and now emits video, 3D, and diagnosis from one forward pass.

The user’s request (2026-08-14) asked for a personal model named deadalus: growing skills, tied to their mind, high-context inner space, Python as blood-brother, any output modality, deep learning. The honest architecture maps each desire to a **layer**, not to a miracle weight file.

```
User mind ── constitution + knowledge/ + conversation + memory
                │
        Deadalus Inner Voice (language / critique)
                │
         Python runtime (blood-brother)
        ┌───────┼────────┬──────────┬────────────┐
     skills   knowledge  RAG     optional LoRA   modality router
        │         │        │          │              │
   Street Eye   INDEX    jsonl     adapters    ComfyUI / Eyes /
   design-*     graph    chunks     Qwen 9B    Blender / MCP
```

**Deep learning** in this house means: QLoRA on a 9B (when gates pass), frozen vision/video models inside ComfyUI, and whatever local VLM you run **sequentially** — not simultaneous omnimodal training on 8.5 GB.

## Why / when to use it

Use this design when:

- The machine is a laptop GPU (~8.5 GB) and “train a foundation from scratch” is physically false.
- Capability must **grow daily** without a three-day retrain (skills + knowledge + RAG beat naive continual FT).
- Outputs span chat, stills, analysis, video, 3D — which this repo already has as **tools**, not as one model.
- The user wants coupling to **their** mind: constitution, graph, corrections — not an implant.
- Design critique benefits from a named **Inner Voice** (slow, associative) with safety rails.

## When it fails

- **VRAM / from-scratch:** You cannot pretrain a competitive 9B+ omnimodal model here. Attempting it fails (OOM, weeks, garbage).
- **Naive continual fine-tune:** New facts overwrite old ones (catastrophic forgetting). Daily LoRA on every chat is the wrong growth loop.
- **One-model omnimodal claim:** Qwen 9B text LoRA does not generate video. ComfyUI does. Lying here destroys trust.
- **Skill binge:** 1000 Street Eye stubs ≠ 1000 skills. Growth without PNG Self-Read / lifecycle evidence is fake growth.
- **BCI misread:** Constitution ≠ neural link. If the user wants implants, this architecture does not provide them.
- **Inner Voice without rails:** Aesthetic melancholy is useful; clinical-illness-as-feature and harm content are out of scope and unsafe.
- **Productizing without EP:** Wiring this into GoalExecution without EP-017 approval violates Learning Constitution system-change law.
- **MASTERPLAN collision:** A long QLoRA run can still be valuable for **style** of the text brain; it does not replace this system diagram. See CF-SYS-02.

## Alternatives and trade-offs

| Alternative | Better when | Worse when |
|---|---|---|
| Static base LLM only (no skills/knowledge) | You only need chat | Skills freeze; facts rot; no 3D/image |
| Single local VLM (e.g. a 12B multimodal, sequential) | Image+text in one model; VRAM allows Q4 | Still no native 3D CAD; video/3D still need tools; 8.5 GB is tight if LLM also resident |
| Cloud omnimodal APIs | Peak quality, video, huge context | Not “my model on my machine”; cost; privacy |
| From-scratch foundation train | Datacenter + legal data lake | This laptop |
| Daily full-FT / unbounded LoRA | Never, on 8.5 GB, without eval | Forgetting; VRAM; days lost |
| This skill-brain system | Growth + multimodal routing + user-mind files on this hardware | You wanted one magical weight file |

## Examples

- **Thin slice (this experiment):** load constitution JSON → list skills → add one skill → route `image_generate` to `comfyui` stub → write a result log. No train, no AGI.
- **Already in repo:** Street Eye skills grow with NEVER_REPEAT; knowledge lifecycle grows INDEX; `training/qlora_train_v3.py` is the local DL path; Eyes MCP analyzes images; Blender builds 3D; ComfyUI generates stills.
- **Inner Voice (allowed):** “The eave is an orphan white bar. I keep returning to it. If the fascia and the roof are not the same family, the house is lying.” Then check the PNG. Fail closed.
- **Inner Voice (forbidden):** claiming the weights are bipolar; offering harm methods.

## Limitations

- Experiment does **not** load Qwen, ComfyUI, or Blender. Routing is symbolic.
- Adapters under `training/qlora_output_v9/` (checkpoint-22538, epoch 1.0 recorded on disk) are **not** quality-evaluated in this entry. Existence of a trainer_state is not a capability claim.
- No RAG index is built here (domain `11-rag-systems` still has zero entries).
- Context “like a whole inner world” is **prompt + files + retrieval**, not a 1M-token native mind on this GPU.
- Tech tracking is a note-taking loop, not automatic ingest of arXiv.

## Validation

[`experiments/ba-deadalus-mind-001/`](../../experiments/ba-deadalus-mind-001/) — hypothesis: a Python entrypoint can load the mind constitution, grow a skill registry, and route sample tasks to modality names **without** claiming a trained omnimodal model. See `results/results.json` after the run.

## Lessons learned

H1 confirmed (skills 6→7, 5/5 stub routes, 18 jsonl inventoried, no backend invoke). The user dream is a **system diagram**; the first honest object is a constitution the agent can load. Do not promote to VERIFIED until a peer reads CF-SYS-01/02 and a real backend (Eyes or ComfyUI) is optionally invoked under the same router without lying about weights.

## Knowledge graph (Phase 6)

### Node identity

| Field | Value |
|---|---|
| Entry path | `knowledge/01-system-design/deadalus-growing-skill-brain.md` |
| INDEX status | experimented |
| Knowledge state | IMPLEMENTED |
| Confidence | 58% |

### Edges

| Type | Target | Note |
|---|---|---|
| reinforces | `01-system-design/layered-plan-validation-pipeline.md` | plans/tools remain layered; mind is another layer |
| depends_on | `01-system-design/deadalus-dataset-layer-map.md` | growth without “all data” needs layer map |
| reinforces | `21-art-systems-grid/instruction-as-artwork.md` | score/instrument: constitution is a score |
| reinforces | `04-architecture/live-eye-visual-qa-architecture.md` | Inner Voice may not override PNG fail |
| implements | `skill:deadalus-mind` | agent load path |
| implements | `impl:experiments/ba-deadalus-mind-001/` | thin slice |
| conflicts | CF-SYS-01, CF-SYS-02 | native omnimodal vs system; retrain vs growth loop |
| future | EP-2026-08-14-017 | runtime wiring — pending, not auto |

### Conflict policy

Open dual hypotheses in [`knowledge/CONFLICTS.md`](../CONFLICTS.md): CF-SYS-01, CF-SYS-02.

### Checklist

- [x] Listed in `knowledge/INDEX.md`
- [x] Edges copied into `knowledge/graph/edges.md`
- [x] Domain `RELATED.md` updated
- [x] `python scripts/validate_knowledge_graph.py` run (after writes)
