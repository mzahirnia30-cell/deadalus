"""ML Systems MCP Server — CS249r-based tools for model optimization, training, and inference."""

import math, json, sys
from dataclasses import dataclass
from typing import Optional

from mcp.server.fastmcp import FastMCP

mcp = FastMCP("ml-systems", log_level="INFO")

# ─── Configuration profiles ───────────────────────────────────────────────────

@dataclass
class GPUProfile:
    name: str
    vram_gb: float
    peak_tflops_bf16: float
    peak_bw_gbs: float
    tensor_cores: bool
    compute_capability: str

RTX_5060_LAPTOP = GPUProfile(
    name="RTX 5060 Laptop (Blackwell)",
    vram_gb=8.5,
    peak_tflops_bf16=165.0,
    peak_bw_gbs=384.0,
    tensor_cores=True,
    compute_capability="12.0",
)

A100_80GB = GPUProfile(
    name="A100 80GB SXM",
    vram_gb=80.0,
    peak_tflops_bf16=312.0,
    peak_bw_gbs=2039.0,
    tensor_cores=True,
    compute_capability="8.0",
)

KNOWN_GPUS: dict[str, GPUProfile] = {
    "rtx_5060_laptop": RTX_5060_LAPTOP,
    "rtx_5060": GPUProfile("RTX 5060 Desktop", 16.0, 264.0, 512.0, True, "12.0"),
    "rtx_4060_laptop": GPUProfile("RTX 4060 Laptop", 8.0, 97.0, 256.0, True, "8.9"),
    "a100_80gb": A100_80GB,
    "h100_80gb": GPUProfile("H100 80GB SXM", 80.0, 989.0, 3352.0, True, "9.0"),
    "3090": GPUProfile("RTX 3090", 24.0, 142.0, 936.0, True, "8.6"),
    "4090": GPUProfile("RTX 4090", 24.0, 330.0, 1008.0, True, "8.9"),
}


# ─── Tool 1: Estimate Training Memory ────────────────────────────────────────

@dataclass
class MemoryBreakdown:
    component: str
    memory_gb: float
    percentage: float


def estimate_training_memory(
    num_params: int,
    loora_r: int,
    target_modules: int,
    seq_len: int,
    batch_size: int,
    hidden_dim: int,
    num_layers: int,
    num_heads: int,
    num_kv_heads: int = 4,
    use_gradient_checkpointing: bool = True,
    use_adamw_8bit: bool = True,
    use_double_quant: bool = False,
) -> list[MemoryBreakdown]:
    """Estimate memory breakdown for QLoRA training."""
    # Base model (4-bit NF4)
    bits_per_weight = 4.5 if use_double_quant else 4.0
    base_weight_bytes = num_params * bits_per_weight / 8
    base_weight_gb = base_weight_bytes / 1e9

    # LoRA parameters (trained in BF16)
    lora_params = loora_r * (hidden_dim + hidden_dim) * target_modules * num_layers
    lora_weight_gb = lora_params * 2 / 1e9

    # Optimizer states for LoRA
    if use_adamw_8bit:
        opt_bytes = lora_params * 2
    else:
        opt_bytes = lora_params * 8
    opt_gb = opt_bytes / 1e9

    # Gradients for LoRA (BF16)
    grad_gb = lora_params * 2 / 1e9

    # Activations (empirical formula matching QLoRA community results)
    d_model = hidden_dim
    ff_ratio = 3.5  # d_ff / d_model for Qwen3.5
    if use_gradient_checkpointing:
        # Store inputs at layer boundaries (S*D*L) + peak recompute (~0.5GB)
        stored = batch_size * seq_len * d_model * 2 * num_layers
        peak_recompute = 0.5 * 1e9
        act_bytes = stored + peak_recompute
    else:
        # All layers: input + QKV + attn score + output + MLP
        act_bytes = batch_size * seq_len * d_model * (4 + 2 * ff_ratio) * 2 * num_layers
    act_gb = act_bytes / 1e9

    # KV-cache during inference (stored per layer: 2 * seq_len * head_dim * kv_heads * bytes)
    head_dim = hidden_dim // num_heads
    batch_kv = batch_size if not use_gradient_checkpointing else 1
    kv_gb = (2 * seq_len * num_layers * head_dim * num_kv_heads * 2) / 1e9

    # Overhead (buffers, CUDA context, etc.)
    overhead_gb = 0.3

    total = base_weight_gb + lora_weight_gb + opt_gb + grad_gb + act_gb + kv_gb + overhead_gb

    components = [
        MemoryBreakdown("Base Model (NF4)", base_weight_gb, base_weight_gb / total * 100),
        MemoryBreakdown("LoRA Adapters (BF16)", lora_weight_gb, lora_weight_gb / total * 100),
        MemoryBreakdown("Optimizer (AdamW)", opt_gb, opt_gb / total * 100),
        MemoryBreakdown("Gradients", grad_gb, grad_gb / total * 100),
        MemoryBreakdown("Activations", act_gb, act_gb / total * 100),
        MemoryBreakdown("KV-Cache", kv_gb, kv_gb / total * 100),
        MemoryBreakdown("Overhead", overhead_gb, overhead_gb / total * 100),
    ]
    return components


@mcp.tool()
async def estimate_qlora_memory(
    gpu_name: str = "rtx_5060_laptop",
    model_size_b: float = 9.0,
    loora_r: int = 16,
    seq_len: int = 2048,
    batch_size: int = 1,
    grad_accum: int = 8,
    use_gradient_checkpointing: bool = True,
    use_double_quant: bool = False,
    use_adamw_8bit: bool = True,
) -> str:
    """Estimate GPU memory usage for QLoRA training."""
    gpu = KNOWN_GPUS.get(gpu_name)
    if gpu is None:
        return f"Unknown GPU: {gpu_name}. Choose from: {', '.join(KNOWN_GPUS.keys())}"

    # Qwen3.5-9B architecture
    num_kv_heads = 4
    num_heads = 32
    hidden_dim = 4096
    num_layers = 32
    target_modules = 7

    num_params = int(model_size_b * 1e9)

    comps = estimate_training_memory(
        num_params=num_params,
        loora_r=loora_r,
        target_modules=target_modules,
        seq_len=seq_len,
        batch_size=batch_size,
        hidden_dim=hidden_dim,
        num_layers=num_layers,
        num_heads=num_heads,
        num_kv_heads=num_kv_heads,
        use_gradient_checkpointing=use_gradient_checkpointing,
        use_adamw_8bit=use_adamw_8bit,
        use_double_quant=use_double_quant,
    )

    total = sum(c.memory_gb for c in comps)
    effective_batch = batch_size * grad_accum
    steps_per_epoch = 3000 // effective_batch if effective_batch > 0 else 0

    lines = [
        f"## Memory Estimate: {model_size_b}B Model on {gpu.name}",
        "",
        f"| Component | Memory (GB) | % |",
        f"|---|---|---|",
    ]
    for c in comps:
        lines.append(f"| {c.component} | {c.memory_gb:.2f} | {c.percentage:.1f}% |")
    lines.append(f"| **Total** | **{total:.2f}** | **100%** |")
    lines.append("")
    if total > gpu.vram_gb:
        over = (total / gpu.vram_gb - 1) * 100
        lines.append(f"!! VRAM EXCEEDED by {over:.0f}% ({gpu.vram_gb:.1f} GB available)")
        lines.append("")
        lines.append("Suggestions:")
        if not use_double_quant:
            lines.append("- Enable double quant: `bnb_4bit_use_double_quant=True`")
        if seq_len > 1024:
            lines.append(f"- Reduce seq_len from {seq_len} to 1024")
        if not use_gradient_checkpointing:
            lines.append("- Enable gradient checkpointing")
        if loora_r > 16:
            lines.append(f"- Reduce LoRA rank from {loora_r} to 8")
        lines.append(f"- Use LoRA only on attn modules (4 targets instead of 7)")
    else:
        margin = (gpu.vram_gb - total) / gpu.vram_gb * 100
        lines.append(f"OK Fits within VRAM - {margin:.1f}% headroom ({gpu.vram_gb - total:.2f} GB free)")
        lines.append("")

    lines.extend([
        f"**Config**: r={loora_r}, seq={seq_len}, batch={batch_size}x{grad_accum}={effective_batch}",
        f"**Arch**: hidden={hidden_dim}, layers={num_layers}, heads={num_heads}",
        f"**Steps/epoch**: ~{steps_per_epoch}",
        f"**Total steps (3 epochs)**: ~{steps_per_epoch * 3}",
    ])

    return "\n".join(lines)


# ─── Tool 2: Training Config Optimizer ───────────────────────────────────────

@mcp.tool()
async def optimize_training_config(
    gpu_name: str = "rtx_5060_laptop",
    model_size_b: float = 9.0,
    dataset_size: int = 3000,
    target_memory_gb: Optional[float] = None,
) -> str:
    """Recommend optimal training hyperparameters for a model on a given GPU."""
    gpu = KNOWN_GPUS.get(gpu_name)
    if gpu is None:
        return f"Unknown GPU: {gpu_name}"
    target = target_memory_gb or (gpu.vram_gb * 0.9)

    configs = []
    for seq_len in [1024, 2048, 4096]:
        for lora_r in [8, 16, 32]:
            for dq in [False, True]:
                comps = estimate_training_memory(
                    num_params=int(model_size_b * 1e9),
                    loora_r=lora_r, target_modules=7,
                    seq_len=seq_len, batch_size=1,
                    hidden_dim=4096, num_layers=32,
                    num_heads=32, num_kv_heads=4,
                    use_gradient_checkpointing=True,
                    use_adamw_8bit=True,
                    use_double_quant=dq,
                )
                total = sum(c.memory_gb for c in comps)
                if total <= target:
                    eff_batch = 8
                    steps_per_epoch = dataset_size // eff_batch
                    total_steps = steps_per_epoch * 3
                    t_minutes = total_steps * (seq_len / 2048) * 0.025
                    configs.append({
                        "seq_len": seq_len,
                        "lora_r": lora_r,
                        "double_quant": dq,
                        "total_gb": total,
                        "grad_accum": eff_batch,
                        "steps_per_epoch": steps_per_epoch,
                        "total_steps": total_steps,
                        "est_hours": t_minutes / 60,
                    })

    if not configs:
        return "No config fits within the memory budget."

    configs.sort(key=lambda c: (-c["lora_r"], -c["seq_len"], -c["double_quant"]))

    lines = [
        f"## Optimal Configs for {model_size_b}B on {gpu.name} (<={target:.1f} GB)",
        "",
        "| Config | Memory | Rank | Seq | Steps/epoch | Est. Total |",
        "|---|---|---|---|---|---|",
    ]
    for c in configs[:10]:
        dq = "D" if c["double_quant"] else "-"
        lines.append(
            f"| r={c['lora_r']}, seq={c['seq_len']}, {dq} | "
            f"{c['total_gb']:.2f} GB | {c['lora_r']} | {c['seq_len']} | "
            f"{c['steps_per_epoch']} | {c['est_hours']:.1f}h |"
        )

    lines.append("")
    best = configs[0]
    lines.extend([
        "### Recommended Config",
        f"- **LoRA rank**: {best['lora_r']}",
        f"- **Max sequence length**: {best['seq_len']}",
        f"- **Double quant**: {'Yes' if best['double_quant'] else 'No'}",
        f"- **Memory**: {best['total_gb']:.2f} GB / {gpu.vram_gb:.1f} GB",
        f"- **Gradient accumulation**: {best['grad_accum']}",
        f"- **Estimated total time**: {best['est_hours']:.1f}h for 3 epochs",
        "",
        "### Suggested LR Schedule",
        f"- Learning rate: 1.5e-4 (for r={best['lora_r']})",
        f"- Scheduler: cosine with 3% warmup",
        f"- Optimizer: adamw_8bit (bitsandbytes)",
        f"- Precision: BF16 compute, NF4 weights",
        f"- Grad clip: 0.3",
        f"- Weight decay: 0.01",
    ])

    return "\n".join(lines)


# ─── Tool 3: Quantization Comparison ─────────────────────────────────────────

@mcp.tool()
async def compare_quantization(
    model_size_b: float = 9.0,
) -> str:
    """Compare different quantization methods for a given model size."""
    fp16_size = model_size_b * 2  # GB (2 bytes per param)
    results = []

    schemes = [
        ("FP16 (baseline)", 16, 2.0, 100.0, False, ""),
        ("NF4 (QLoRA)", 4.5, 0.5625, 99.5, True, "No calibration needed; used for training"),
        ("GPTQ 4-bit", 4.0, 0.5, 99.7, False, "Requires calibration data (~1hr for 9B)"),
        ("AWQ 4-bit", 4.0, 0.5, 99.6, False, "Fast calibration; activation-aware"),
        ("GGUF Q4_0", 4.5, 0.5625, 98.0, False, "llama.cpp format; CPU+GPU hybrid"),
        ("GGUF Q8_0", 8.5, 1.0625, 99.8, False, "Near lossless; larger"),
        ("INT8 (W8A8)", 8.0, 1.0, 99.9, False, "Requires calibration; fast on Blackwell"),
    ]

    lines = [
        f"## Quantization Comparison: {model_size_b}B Model",
        "",
        "| Method | Size (GB) | PPL vs FP16 | Training? | Notes |",
        "|---|---|---|---|---|",
    ]
    for name, bits, bytes_per_param, quality, trainable, notes in schemes:
        size_gb = model_size_b * bytes_per_param
        lines.append(
            f"| {name} | {size_gb:.2f} | ~{quality:.1f}% | "
            f"{'Yes' if trainable else 'No'} | {notes} |"
        )
        results.append({"method": name, "size_gb": size_gb, "quality_pct": quality})

    lines.extend([
        "",
        "### Recommendation for Qwen3.5-9B",
        "",
        "**Fine-tuning**: Use NF4 (QLoRA) — only 4-bit method that supports training",
        "**GPU Inference**: Use AWQ or GPTQ 4-bit — best quality-per-size ratio",
        "**CPU/Edge Inference**: Use GGUF Q4_0 — most compatible across platforms",
        "**Best Quality**: FP16 if VRAM permits (~18 GB for 9B model)",
    ])

    return "\n".join(lines)


# ─── Tool 4: KV-Cache Calculator ─────────────────────────────────────────────

@mcp.tool()
async def estimate_kv_cache(
    num_layers: int = 32,
    hidden_dim: int = 4096,
    num_kv_heads: int = 4,
    num_queries: int = 1,
    precision: str = "fp16",
) -> str:
    """Calculate KV-cache memory usage for different context lengths."""
    bytes_per_elem = {"fp16": 2, "fp32": 4, "int8": 1, "fp8": 1}
    bpe = bytes_per_elem.get(precision, 2)
    head_dim = hidden_dim // (num_kv_heads * 2)

    lines = [
        f"## KV-Cache Memory: {num_layers} layers, {hidden_dim} hidden, {num_kv_heads} KV heads",
        f"Precision: {precision.upper()} ({bpe} bytes)", "",
        "| Seq Len | KV-Cache (GB) | 8K as % of 8.5 GB |",
        "|---|---|---|",
    ]

    for seq_len in [512, 1024, 2048, 4096, 8192, 16384, 32768]:
        size = 2 * num_layers * seq_len * head_dim * num_kv_heads * bpe / 1e9
        pct = size / 8.5 * 100
        lines.append(f"| {seq_len:,} | {size:.2f} | {pct:.0f}% |")

    lines.extend([
        "",
        "### Formulas",
        "- KV-cache = 2 * num_layers * seq_len * head_dim * num_kv_heads * bytes_per_elem",
        "- With GQA (grouped query attention): head_dim = hidden_dim / (num_heads // num_groups)",
        "- At 8K context: ~4.3 GB in FP16 = 51% of RTX 5060 VRAM",
        "- Quantize KV-cache to INT8: halves memory (~2.1 GB at 8K)",
    ])

    return "\n".join(lines)


# ─── Tool 5: Rooffline Analyzer ──────────────────────────────────────────────

@mcp.tool()
async def roofline_analysis(
    gpu_name: str = "rtx_5060_laptop",
    op_type: str = "matmul",
    m: int = 4096,
    n: int = 4096,
    k: int = 4096,
    precision: str = "bf16",
) -> str:
    """Analyze if an operation is compute-bound or memory-bound using the roofline model."""
    gpu = KNOWN_GPUS.get(gpu_name)
    if gpu is None:
        return f"Unknown GPU: {gpu_name}"

    # FLOPs and bytes for matmul
    if op_type == "matmul":
        flops = 2 * m * n * k
        bytes_accessed = (m * k + k * n + m * n) * (2 if precision == "bf16" else 4)
    elif op_type == "attention":
        flops = 2 * m * n * 2  # simplified QK^T and PV
        bytes_accessed = (m * n + n * m + m * m + m * m) * 2
    elif op_type == "layernorm":
        flops = m * n * 4  # mean, var, normalize, scale
        bytes_accessed = m * n * 2 * 2
    else:
        flops = 2 * m * n * k
        bytes_accessed = (m * k + k * n + m * n) * 2

    compute_intensity = flops / bytes_accessed if bytes_accessed > 0 else 0

    peak_tflops = gpu.peak_tflops_bf16
    ridge_point = peak_tflops * 1e12 / (gpu.peak_bw_gbs * 1e9)
    is_compute_bound = compute_intensity > ridge_point

    achievable = min(
        flops / 1e12,
        compute_intensity * gpu.peak_bw_gbs / 1e3,
    )
    utilization = achievable / peak_tflops * 100

    return (
        f"## Roofline Analysis on {gpu.name}\n\n"
        f"**Operation**: {op_type} (M={m}, N={n}, K={k}, {precision})\n"
        f"**FLOPs**: {flops:,} ({flops/1e9:.1f} GFLOP)\n"
        f"**Bytes from HBM**: {bytes_accessed:,} ({bytes_accessed/1e6:.1f} MB)\n"
        f"**Compute Intensity**: {compute_intensity:.1f} FLOP/byte\n"
        f"**Ridge Point**: {ridge_point:.1f} FLOP/byte\n"
        f"**Bound by**: {'COMPUTE' if is_compute_bound else 'MEMORY'} "
        f"(intensity {compute_intensity:.1f} {'>' if is_compute_bound else '<'} "
        f"ridge {ridge_point:.1f})\n"
        f"**Achievable TFLOP/s**: {achievable:.0f} / {peak_tflops:.0f} "
        f"({utilization:.0f}% utilization)\n"
        f"**Time**: {flops / (achievable * 1e12) * 1000:.2f} ms\n\n"
        f"{'Compute-bound — good GPU utilization' if is_compute_bound else 'Memory-bound — bottleneck is HBM bandwidth'}\n\n"
        f"### Optimization Tips\n"
        f"{'• Increase M/N/K for higher Tensor Core utilization' if not is_compute_bound else '• Good utilization — consider kernel fusion for further speedup'}\n"
        f"{'• Use kernel fusion to reduce HBM round-trips' if not is_compute_bound else '• FlashAttention can still help even when compute-bound'}\n"
        f"{'• Switch to BF16/INT8 for higher compute intensity' if not is_compute_bound and precision == 'fp32' else ''}"
    )


# ─── Tool 6: Benchmark Plan Generator ────────────────────────────────────────

@mcp.tool()
async def generate_benchmark_plan(
    model_name: str = "Qwen3.5-9B (QLoRA)",
    gpu_name: str = "rtx_5060_laptop",
    prompt_lengths: str = "512,1024,2048",
    batch_sizes: str = "1,2,4",
) -> str:
    """Generate a benchmarking plan for evaluating a fine-tuned model."""
    plens = [int(x.strip()) for x in prompt_lengths.split(",")]
    batches = [int(x.strip()) for x in batch_sizes.split(",")]
    gpu = KNOWN_GPUS.get(gpu_name)

    num_tests = len(plens) * len(batches)

    return (
        f"## Benchmark Plan: {model_name} on {gpu.name if gpu else gpu_name}\n\n"
        f"### Test Matrix ({num_tests} runs)\n"
        "| Prompt Len | Batch | Batch Tokens | Metric Focus |\n"
        "|---|---|---|---|\n"
        + "\n".join(
            f"| {pl} | {bs} | {pl * bs:,} | "
            f"{'Throughput' if bs > 1 else 'Latency'} |"
            for pl in plens for bs in batches
        )
        + "\n\n"
        "### Metrics to Record\n"
        "1. **Time to First Token (TTFT)** — prefill phase latency\n"
        "2. **Time Per Output Token (TPOT)** — decode phase latency\n"
        "3. **Tokens/sec** — overall throughput\n"
        "4. **Peak VRAM** — `torch.cuda.max_memory_allocated()`\n"
        "5. **Perplexity** — on held-out evaluation set\n\n"
        "### Procedure\n"
        "```python\n"
        "import torch\n"
        "torch.cuda.reset_peak_memory_stats()\n"
        "start = torch.cuda.Event(enable_timing=True)\n"
        "end = torch.cuda.Event(enable_timing=True)\n\n"
        "start.record()\n"
        "outputs = model.generate(**inputs, max_new_tokens=256)\n"
        "end.record()\n"
        "torch.cuda.synchronize()\n\n"
        "latency_ms = start.elapsed_time(end)\n"
        "peak_mb = torch.cuda.max_memory_allocated() / 1e6\n"
        "tokens_per_sec = (outputs.shape[1] - inputs['input_ids'].shape[1]) / (latency_ms / 1000)\n"
        "```\n\n"
        "### Quantization Comparison\n"
        "| Method | Perplexity | Tokens/sec | Peak VRAM | Size |\n"
        "|---|---|---|---|---|\n"
        "| FP16 (baseline) | ref | ref | ref | ref |\n"
        "| NF4 (QLoRA) | ±? | ±? | ±? | 5.1 GB |\n"
        "| GGUF Q4_0 | ±? | ±? | ±? | 5.1 GB |\n"
        "| GGUF Q8_0 | ±? | ±? | ±? | 9.6 GB |\n\n"
        "### Expected Results (RTX 5060 Laptop)\n"
        "- **Prefill** (2048 prompt): ~200-400 ms\n"
        "- **Decode** (per token): ~15-30 ms/token (~30-60 tok/s)\n"
        "- **Peak VRAM**: 5.5-6.5 GB (NF4), ~10 GB (FP16)\n"
        "- **4-bit vs FP16 perplexity delta**: <0.5 for 9B model"
    )


# ─── Tool 7: CS249r Chapter Guide ────────────────────────────────────────────

@mcp.tool()
async def cs249r_chapter_guide(
    topic: str = "quantization",
) -> str:
    """Get CS249r book references for a given ML systems topic."""
    topics = {
        "quantization": {
            "title": "Model Quantization",
            "chapters": "Vol I, Ch 19 (Quantization), Ch 20 (Pruning & Distillation)",
            "summary": "Quantization reduces model precision to lower memory and compute. NF4 is optimal for normally-distributed weights. GPTQ uses Hessian-based calibration for superior 4-bit quality. AWQ scales weights by activation channels for fast, accurate quantization.",
            "key_concepts": [
                "PTQ vs QAT: Post-Training Quantization vs Quantization-Aware Training",
                "NF4: 4-bit Normal Float — information-theoretically optimal for normal distributions",
                "GPTQ: Optimal Brain Quantization — quadratic approximation of loss",
                "AWQ: Activation-Aware Weight Quantization — per-channel scaling",
                "Double Quant: quantize quantization scales (saves ~0.5 bit)",
                "Group size: 32/64/128 — smaller groups = better quality, more overhead",
            ],
            "formulas": [
                "NF4: q = round((w - u) / (s * 2*sqrt(2))) -> clamp to [-7,7] -> map to 4-bit",
                "Memory saving: FP16 -> 4-bit = 4x reduction",
                "GPTQ: min Σ (w_i - q_i)² / diag(H⁻¹) where H = Hessian",
            ],
        },
        "gpu": {
            "title": "GPU Architecture & Programming",
            "chapters": "Vol I, Ch 8-11 (Hardware Acceleration)",
            "summary": "GPU compute is organized as SMs with warps of 32 threads. Memory hierarchy spans HBM (TB/s), L2, shared memory (PB/s), and registers (EB/s). Tensor Cores provide 4-8× throughput over FP32 for matrix multiply.",
            "key_concepts": [
                "SM architecture: warp scheduling, thread hierarchy",
                "Memory coalescing: adjacent threads access adjacent memory",
                "Bank conflicts in shared memory",
                "Tensor Cores: warp-level matrix multiply-accumulate",
                "CUDA streams for concurrent kernel execution",
                "FlashAttention: tiled attention in SRAM",
            ],
        },
        "training": {
            "title": "Training Optimization",
            "chapters": "Vol I, Ch 12-17 (Training Systems)",
            "summary": "Memory-efficient training uses mixed precision (BF16), gradient checkpointing, and memory-efficient optimizers. QLoRA enables 4-bit fine-tuning by keeping base weights in NF4 and training BF16 adapters.",
            "key_concepts": [
                "Mixed precision: BF16 forward/backward, FP32 master weights",
                "Gradient checkpointing: trade compute (30%) for memory (60-80%)",
                "AdamW 8-bit: quantize optimizer states",
                "GaLore: gradient low-rank projection for memory savings",
                "LoRA/QLoRA: low-rank adaptation matrices",
                "Activation memory dominates training memory",
            ],
        },
        "inference": {
            "title": "Inference & Serving",
            "chapters": "Vol I, Ch 21-25 (Inference Systems)",
            "summary": "Efficient inference uses KV-cache management, continuous batching, and speculative decoding. PagedAttention (vLLM) eliminates KV-cache fragmentation. Latency is dominated by decode phase (memory-bound).",
            "key_concepts": [
                "KV-cache: store K,V from previous tokens to avoid recomputation",
                "PagedAttention: page-based KV-cache slots (vLLM)",
                "Continuous batching: dynamic batch add/remove per step",
                "Speculative decoding: draft model + verification pass",
                "Prefill vs Decode: compute-bound vs memory-bound phases",
                "FlashAttention: fused attention kernel",
            ],
        },
        "distributed": {
            "title": "Distributed Training & Serving",
            "chapters": "Vol II (Ch 26-34)",
            "summary": "Distributed ML systems use data, tensor, pipeline, and sequence parallelism. FSDP shards model states across GPUs. For MoE models, expert parallelism routes tokens to specialized experts.",
            "key_concepts": [
                "Data parallelism: each GPU has full model copy, different data",
                "Tensor parallelism: split layer across GPUs",
                "Pipeline parallelism: different layers on different GPUs",
                "FSDP: Fully Sharded Data Parallelism",
                "Sequence parallelism: split sequence dimension",
                "Expert parallelism: for mixture-of-experts models",
            ],
        },
    }

    topic_key = topic.lower().replace("-", "").replace(" ", "")
    for key, val in topics.items():
        if key in topic_key or topic_key in key:
            info = val
            break
    else:
        keys = list(topics.keys())
        return f"Unknown topic: {topic}. Options: {', '.join(keys)}"

    concepts = "\n".join(f"  • {c}" for c in info["key_concepts"])
    formulas = "\n".join(f"  • {f}" for f in info.get("formulas", ["N/A"]))

    return (
        f"## {info['title']}\n"
        f"**{info['chapters']}**\n\n"
        f"{info['summary']}\n\n"
        f"### Key Concepts\n{concepts}\n"
        + (f"\n### Key Formulas\n{formulas}\n" if info.get("formulas") else "")
        + "\n---\n"
        "Full textbook: https://mlsysbook.ai | Harvard CS249r course site"
    )


# ─── Main ─────────────────────────────────────────────────────────────────────

def main():
    mcp.run()


if __name__ == "__main__":
    main()
