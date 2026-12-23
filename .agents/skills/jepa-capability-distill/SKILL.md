---
name: jepa-capability-distill
description: JEPA-style fast learning for DAEDALUS — predict in embedding space (VL-JEPA/LLM-JEPA) for speed, plus the recipe that keeps vision, imagination (توهم) and fable/astra-class behaviors while the student gets smaller. Load when planning representation learning, distillation-from-frontier, or capability-retention checks.
---

# JEPA + capability retention — DAEDALUS

Evidence tag: researched 2026-09-23 — VL-JEPA (ICLR 2026), LLM-JEPA
(NeurIPS 2025), mode collapse (arXiv 2510.01171), temperature-diversity
(ICCC 2024), GAD on-policy distillation (2026-02). Validation:
**researched** — nothing here is yet measured on this repo.

## What JEPA buys you

- Joint Embedding Predictive Architecture predicts **in embedding space**,
  not pixel/token space → no expensive generative decoder inside the loop,
  fewer trainable parameters, faster convergence; representation errors stay
  cheap (it cannot burn compute hallucinating pixels).
- **VL-JEPA**: ~50% fewer trainable params than LLaVA-1.5 at matched
  benchmarks; non-generative with a lightweight text decoder; freezes image/
  video generative models as teachers.
- **LLM-JEPA**: works for BOTH finetuning and pretraining; transfer gains
  hold at 7B/27B scale — the bigger the student, the more it helps.

## The DAEDALUS recipe (hybrid, honest)

1. **Two towers, one plan.** Keep the working QLoRA text pipeline (v3) and
   add a JEPA-style auxiliary head: predict the next embedding of plan /
   facade / section crops from surrounding text (architectural image→
   embedding pairs). The generative decoder stays authoritative for chat —
   JEPA accelerates representation learning, it does not replace generation.
   Claiming otherwise without numbers is unverified.
2. **Keep vision trainable.** Put LoRA on the vision projector / ViT
   adapters too — dropping them is exactly how students lose image
   understanding while text scores look fine.
3. **Keep imagination (توهم) — fight mode collapse:**
   - Distill with temperature > 0 and non-trivial top-p; never freeze the
     teacher's greedy 1-best answers across the whole dataset.
   - Keep >=15–20% divergent rows (several valid answers per brief). Single
     golden-answer data is the fastest route to a lobotomized student.
   - Measure diversity every run: distinct-1/2 + spread of self-consistency
     on the golden set. **Flat accuracy + falling diversity = collapse →
     stop, rebalance, rerun.**
4. **Keep fable 5.1 / astra-class behaviors:**
   - On-policy rounds: teacher answers sampled from the STUDENT's own
     distribution, graded by a second frontier pass (plan → build → critique
     rubric). Preserves multi-step tool-use style far better than static
     pairs.
   - Embarrassingly-simple self-distillation as a cheap extra round for code.
   - Rubric grading by the frontier model, not exact string match.
5. **Honesty ceiling (veritas-protocol).** "We kept imagination" without a
   diversity metric is an unverified claim — label it or measure it.

## Compute reality (this machine)

8.5 GB VRAM: JEPA head + small ViT adapter fits beside QLoRA r=16 only with
gradient checkpointing. Otherwise stage it: text QLoRA first, JEPA head as
round 2 on the merged model. Budget every config via
`estimate_qlora_memory` before touching the GPU.

## Related

- `fast-model-training` — the loop this slots into.
- `ml-systems` + `training/ml-systems-mcp`.
- `agent-self-discrepancy` + `veritas-protocol` — claims carry evidence.
