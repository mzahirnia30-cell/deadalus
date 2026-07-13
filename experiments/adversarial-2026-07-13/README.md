# Adversarial Red Team Experiment — 2026-07-13

Independent attempt to invalidate DAEDALUS invariants. No redesign; executable attacks only.

## How to reproduce

```powershell
cd C:\Users\Mohammadamain\Desktop\deadalus
python experiments\adversarial-2026-07-13\run_adversarial_suite.py
```

Artifacts land in `artifacts/` (`summary.json`, per-attack `Axx.json`, stdout captures).

## Result snapshot (this host)

- Attacks attempted: 24
- Successful attacks (system failed incorrectly / gate broken): 10
- Defenses held: 14
- Blender: **ABSENT** (`where blender` empty; `DAEDALUS_BLENDER` unset)

Full audit: `docs/assessment/2026-07-13-adversarial-red-team-audit.md`
