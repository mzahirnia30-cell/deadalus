"""Fail-closed architect visual QA status contract (EP-002).

Inventory / geometric greens are necessary but never sufficient for architect PASS.
Camera cheats that hide space-defining walls on circulation proof views block PASS.
Human PNG self-check is required for ``architect_pass``.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping, Sequence
from typing import Any

# Claim statuses — inventory-only MUST NOT equal architect_pass.
FAILED = "failed"
GEOMETRIC_OK = "geometric_ok"
BLOCKED = "blocked"
LEGACY_INVENTORY_ONLY = "legacy_inventory_only"
ARCHITECT_PASS = "architect_pass"

ALLOWED_HIDE_CLASSES = frozenset({"roof", "fenestration", "handrail", "plan_hygiene"})
PROOF_VIEW_KINDS = frozenset(
    {"approach", "destination", "circulation", "stair_approach", "stair_destination"}
)


def is_space_defining_hide(name: str) -> bool:
    """True if hiding this object would cheat a space-defining wall/slab proof."""
    n = name.lower()
    if "roof" in n:
        return False
    if n.startswith("door_") or n.startswith("win_") or "handrail" in n or "baluster" in n:
        return False
    return "wall" in n or n.startswith("l0_part") or n.startswith("l1_part")


def camera_cheat_flags(
    views: Mapping[str, Mapping[str, Any]],
    *,
    proof_views: Iterable[str] | None = None,
) -> list[str]:
    """Return cheat codes for proof cameras that hide space-defining walls.

    Accepted hygiene (not cheats): hide_roof / fenestration / handrails on plan views.
    ``hide_stair_wall=True`` on approach/destination is always a cheat.
    """
    proof = set(proof_views) if proof_views is not None else set()
    cheats: list[str] = []
    for view_name, cfg in views.items():
        kind = str(cfg.get("view_kind", ""))
        is_proof = (
            view_name in proof
            or kind in PROOF_VIEW_KINDS
            or "approach" in view_name
            or "destination" in view_name
        )
        if bool(cfg.get("hide_stair_wall")) and is_proof:
            cheats.append(f"hide_stair_wall:{view_name}")
        hidden = cfg.get("hide") or cfg.get("hide_objects") or []
        if isinstance(hidden, str):
            hidden = [hidden]
        for obj_name in hidden:
            if is_space_defining_hide(str(obj_name)) and (
                is_proof or "wall" in str(obj_name).lower()
            ):
                cheats.append(f"hide_defining:{view_name}:{obj_name}")
    # Deduplicate preserving order
    seen: set[str] = set()
    out: list[str] = []
    for c in cheats:
        if c not in seen:
            seen.add(c)
            out.append(c)
    return out


def classify_qa_status(
    *,
    geometric_ok: bool,
    camera_cheats: Sequence[str] = (),
    human_png_checked: bool = False,
    legacy_inventory_only: bool = False,
    inventory_ok: bool | None = None,
) -> str:
    """Map evidence flags → claim status (fail-closed).

    Rules:
    - ``legacy_inventory_only`` can never become ``architect_pass``.
    - Camera cheats on proof views → ``blocked`` (even if geometry is green).
    - Geometric green without human PNG Read → ``geometric_ok`` only.
    - ``architect_pass`` requires geometric_ok + no cheats + human_png_checked.
    """
    if legacy_inventory_only:
        # Explicit grandfather label — never silent PASS.
        if inventory_ok is False:
            return FAILED
        return LEGACY_INVENTORY_ONLY

    if not geometric_ok:
        return FAILED

    if camera_cheats:
        return BLOCKED

    if not human_png_checked:
        return GEOMETRIC_OK

    return ARCHITECT_PASS


def build_qa_summary(
    *,
    geometric_ok: bool,
    fails: Sequence[str] | None = None,
    camera_cheats: Sequence[str] | None = None,
    human_png_checked: bool = False,
    legacy_inventory_only: bool = False,
    inventory_ok: bool | None = None,
    extra: Mapping[str, Any] | None = None,
) -> dict[str, Any]:
    """Build a qa_summary contract that cannot launder inventory green as architect PASS."""
    cheats = list(camera_cheats or [])
    status = classify_qa_status(
        geometric_ok=geometric_ok,
        camera_cheats=cheats,
        human_png_checked=human_png_checked,
        legacy_inventory_only=legacy_inventory_only,
        inventory_ok=inventory_ok,
    )
    summary: dict[str, Any] = {
        "geometric_ok": bool(geometric_ok) and not legacy_inventory_only,
        "inventory_ok": inventory_ok if inventory_ok is not None else bool(geometric_ok),
        "camera_cheats": cheats,
        "human_png_checked": bool(human_png_checked),
        "legacy_inventory_only": bool(legacy_inventory_only),
        "status": status,
        "architect_pass": status == ARCHITECT_PASS,
        # Compatibility: all_ok means architect_pass only — never inventory green.
        "all_ok": status == ARCHITECT_PASS,
        "fails": list(fails or []),
    }
    if extra:
        for k, v in extra.items():
            if k not in summary:
                summary[k] = v
    return summary
