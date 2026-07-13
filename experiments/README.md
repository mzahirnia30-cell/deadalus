# Experiments

One folder per experiment, each containing:

- `EXPERIMENT.md` — filled from `templates/experiment.md` (hypothesis, environment, before/after measurements, analysis, lessons)
- The runnable code and any data needed to reproduce it

Naming: `YYYY-MM-DD-short-name/`, e.g. `2026-07-13-lru-vs-ttl-cache/`.

Rules:

- An experiment must state its hypothesis **before** running.
- Baseline measurements are recorded before any change; results after, under the same conditions.
- Negative and inconclusive results are kept — they update confidence scores too.
