---
name: design-stairs-landings-guards
description: >-
  Designs stairs with landings (پاگرد), guards/parapets (جان‌پناه), and handrails
  (نرده) for DAEDALUS — pitched rails, posts on treads, no fake floor stringers.
  Use when building or fixing stair flights, mezzanine edges, or create_stair_flight.
---

# Design — Stairs, Landings & Guards

**Phase:** 2 — requires Phase 1 (scale + adapter QA). Persian: پاگرد، جان‌پناه، نرده.

**Knowledge:** `knowledge/14-stair-design/` (rise-going, landings-pagard, railings-nardeh, handrails-guards-landings, curriculum); `knowledge/15-building-elements-details/stair-geometry-rules-why.md`, `parapet-janpanah.md`; `knowledge/16-mezzanine-half-floor/`  
**Evidence:** `experiments/stair-readable-2026-07-13/`, `landings-parapets-railings-2026-07-13/`, `stair-plan-corrected-2026-07-13/`, `roadmap-clean-duplex-stair-2026-07-13/`  
**Op:** `create_stair_flight` (ADR-0020)

## When to use

- Any stair between floors / mezzanine.
- Landings (پاگرد) at top/bottom or mid-flight turns.
- Open edges needing guards / parapets (جان‌پناه).
- Fixing past failure modes: floor-level fake stringers, unpitched rails, missing landing depth.

## Procedure — geometry first

```
- [ ] 1. Story-to-story height ΔZ known
- [ ] 2. Choose type: straight / L / U (spiral = researched only unless requested)
- [ ] 3. Uniform risers; going ≥ 0.28 m (مبحث ۴ educational)
- [ ] 4. If riser_count > 12 → MUST insert mid-flight پاگرد (or L/U). Top landing alone is NOT enough.
- [ ] 5. Landing depth ≥ stair width cue (IBC §1011.6 / مبحث ۴ secondary)
- [ ] 6. Headroom clear along nosing line
- [ ] 7. Apply Scale on all stair parts
```

**ملکه ذهن:** ~3.0 m FTF → ~16–17 risers → auto mid پاگرد (e.g. 8+8). Fatigue + accessibility cue (max 12 risers between landings).
## Procedure — create_stair_flight

1. Per-step **risers + treads** (readable stair, not a ramp cube).
2. **Stringers off by default** — do not enable decorative floor bars.
3. `with_handrail=True` → pitched **Handrail**, **Baluster_*** on treads, landing rail/posts on open پاگرد edge.
4. Landing object at top/mid as required by plan.
5. Materials: tread/riser vs metal rail contrast.

## Procedure — پاگرد (landing)

- Level platform; width ⊥ travel ≥ stair width (researched IBC cue).
- Depth ∥ travel ≥ stair width (need not exceed 48 in / 1219 mm per cited IBC).
- Door swing must not destroy required landing width.
- Intermediate landing for L/U and long flights (accessibility: secondary Iranian cue max ~12 risers between landings — verify jurisdiction).

## Procedure — نرده / جان‌پناه

| Element | Rule |
|---|---|
| Handrail (نرده) | Follows pitch of stair; graspable cue height |
| Balusters / posts | Rise from **treads or landing** — never horizontal bars on the floor |
| Parapet / guard (جان‌پناه) | Protects open mezzanine/roof/stair edges; height per code research — do not invent mm |
| Stringers | Structural sides optional; **not** a substitute for handrail |

## Procedure — readability (architect eye)

A stair that exists in the outliner but cannot be **read** fails.

```
- [ ] Clear approach zone empty ≥ 1.2 m in front of first tread (no wall AABB in zone)
- [ ] Entry arrow / Empty marker at approach (name e.g. StairEntry_Arrow)
- [ ] Destination obvious: landing (پاگرد) + L1 floor opening in same narrative as flight
- [ ] Eye-level approach render keeps defining walls visible (NO hide cheats)
- [ ] Dedicated destination render: landing flush with L1, well carved
- [ ] Path story: Entry door → approach → treads → landing → corridor/bedrooms
```

## QA gates (stairs)

```
- [ ] Uniform risers; no “last weird step” unless documented
- [ ] Pitched handrail present when rail claimed
- [ ] No floor-level fake stringer bars
- [ ] Landing present and deep enough to read as پاگرد
- [ ] No clipping with walls / slabs
- [ ] Mezzanine open edge has parapet/guard when occupied
- [ ] Scale baked
- [ ] Approach ≥1.2 m clear; circulation samples not inside wall solids
- [ ] Proof PNGs show where you enter and where you arrive
```

## Anti-patterns

| Bad | Why | Do instead |
|---|---|---|
| Fake stringers / floor bars | Unreadable + unsafe cue | Pitched rail + tread posts |
| Missing پاگرد on turns | Cramped / non-compliant cue | Add landing ≥ width |
| Floating stair with no floor connection | Clipping / fiction | Align to slab Z; check plan |
| Ramp-cube as stair | Not architecture | Per-step treads/risers |
| Claiming code pass from mesh alone | Overclaim | Cite knowledge + jurisdiction gaps |
| Hide south wall in “stair proof” camera | False QA pass | Camera inside clear volume; walls stay |
| Flight only; landing off-frame forever | Unclear destination | Destination + approach pair |

## Related skills

- Adapter QA: `design-daedalus-blender-adapter`
- Plans: `design-villa-to-lowrise-plans`
- Visual QA: `design-architect-visual-qa`
- Details: `design-building-elements-details`
