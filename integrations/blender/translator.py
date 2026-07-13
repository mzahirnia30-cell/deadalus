"""Scene Translator — Plan actions → declarative Blender scene operations (ADR-0003).

Phase 5 additive ops (ADR-0018): ``carve_opening``, ``create_street``.
Stage 1 villa (ADR-0019): ``assign_material``.
"""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from typing import Any, Literal

SceneOp = Literal[
    "reset_scene",
    "create_cube",
    "set_transform",
    "carve_opening",
    "create_street",
    "create_housing_complex",
    "assign_material",
    "create_door_assembly",
    "create_window_assembly",
    "create_stair_flight",
    "create_rect_wall_shell",
    "create_wall_partition",
    "save",
    "validate",
]

_ALLOWED_OPS: frozenset[str] = frozenset(
    {
        "reset_scene",
        "create_cube",
        "set_transform",
        "carve_opening",
        "create_street",
        "create_housing_complex",
        "assign_material",
        "create_door_assembly",
        "create_window_assembly",
        "create_stair_flight",
        "create_rect_wall_shell",
        "create_wall_partition",
        "save",
        "validate",
    }
)


class SceneTranslator:
    """Translate Action envelopes into a versioned declarative scene plan."""

    SCHEMA_VERSION = "0.1.0"

    def translate_action(self, action: Mapping[str, Any]) -> dict[str, Any]:
        action_type = str(action.get("action_type", ""))
        if action_type not in _ALLOWED_OPS:
            raise ValueError(
                f"unsupported scene operation {action_type!r}; allowed: {sorted(_ALLOWED_OPS)}"
            )
        parameters = action.get("parameters", {})
        if not isinstance(parameters, Mapping):
            raise ValueError("action parameters must be an object")

        op: dict[str, Any] = {
            "op": action_type,
            "action_id": str(action.get("id", "")),
            "parameters": dict(parameters),
        }
        return op

    def translate_plan_actions(self, actions: Sequence[Mapping[str, Any]]) -> dict[str, Any]:
        """Build a declarative scene plan from ordered Action envelopes."""
        operations = [self.translate_action(action) for action in actions]
        return {
            "schema_version": self.SCHEMA_VERSION,
            "operations": operations,
        }
