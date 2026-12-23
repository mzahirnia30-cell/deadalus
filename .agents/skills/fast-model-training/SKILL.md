---
name: fast-model-training
description: How the best fullstack/ML teams train a NEW AI model fast in 2026 — data-first loop, QLoRA on a working base, frontier-teacher distillation, eval-before-train. Load when planning any training run, fine-tune, distillation, or "make the model smarter" request inside DAEDALUS.
---

# Fast model training — DAEDALUS 2026 playbook

Evidence tag: researched 2026-09-23 (Unsloth/QLoRA 2026 guides, arXiv
2510.01171 mode collapse, on-policy distillation GAD 2026-02, VL-JEPA ICLR
2026, LLM-JEPA NeurIPS 2025). Validation: **researched** — not yet run on
this repo. Numbers below must be re-measured here before quoted as ours
(veritas-protocol).

## The consensus loop (what top teams actually do)

1. **Eval before train.** Freeze a golden set FIRST (50–100 cases: Persian
   architectural Q&A + reasoning + creative/divergence probes). Every
   checkpoint is scored against it. No eval set = no training run.
2. **Never pretrain from scratch.** Reuse a strong base (Qwen3.5-9B) + QLoRA.
   Working pipeline: `training/qlora_train_v3.py` (GPU layer-by-layer quant,
   `bnb_quantized=True`, `loss_type="nll"`). Budget every config with MCP
   `estimate_qlora_memory` — hard ceiling **8.5 GB**.
3. **Short iterations beat long runs.** r=16, alpha=32, batch 1x8, gradient
   checkpointing ON, 1–3 epochs, cosine + 3% warmup. If a 20-minute run does
   not move the golden set, a 20-hour run will not either.
4. **Data > hyperparameters.** Quality pairs (question → verified answer →
   critique) beat a bigger r. Dedupe, grade, balance first — the 3011-pair
   `dataset_v3.jsonl` is the floor, not the ceiling.
5. **Distill from the frontier teacher you already pay for.** Teacher = Kilo
   gateway (gpt-6-astra / fable-class). Sample answers WITH temperature > 0,
   critique in a second teacher pass, store preference pairs → DPO/self-
   distillation rounds. On-policy distillation (GAD, 2026-02) is the 2026
   default for code-style tasks: critic and student co-evolve.
6. **Ship the artifact honestly.** Merge → quantize → export. Known local
   trap: GGUF builds crash llama.cpp at 94% on this machine — keep the HF/
   CT2 path as runtime truth until the toolchain is fixed.

## Speed levers (ranked)

| Lever | Expected gain | Watch out |
|---|---|---|
| Fused QLoRA (Unsloth-style) | 2–3x step time | verify Blackwell cc12.0 support first |
| Gradient checkpointing | enables 8.5 GB at all | `use_reentrant=True` |
| seq 2048, packed short rows | ~2x throughput | never truncate answers |
| One cached teacher pass for many students | ~10x API cost | dedupe near-identical prompts |
| JEPA auxiliary head | faster representation learning | sibling skill; stage as round 2 |

## Guardrails

- One claim, one number, one source (veritas-protocol).
- Report benchmark, environment, metrics, limitations for anything under
  `knowledge/10-ai-performance/`.
- **Mode collapse is the silent failure of fast training**: track distinct-n
  answer diversity on the golden set every run — flat accuracy with falling
  diversity means the model is being lobotomized, not trained.

## Related

- `jepa-capability-distill` — representation-side speed + keeping vision,
  imagination (توهم) and fable/astra-class behaviors.
- `ml-systems` skill + `training/ml-systems-mcp` — memory/config estimation.
- `agent-self-discrepancy` — report actual vs ideal state truthfully.
