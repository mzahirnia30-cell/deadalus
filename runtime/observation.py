"""Observation Layer — materialize contract-valid observations from scene state."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from typing import Any

from core.contracts.validation import ContractValidator


@dataclass(frozen=True, slots=True)
class SceneObject:
    """One observed object in a tool scene (tool-agnostic)."""

    name: str
    kind: str = "mesh"
    location: tuple[float, float, float] = (0.0, 0.0, 0.0)


@dataclass
class SceneState:
    """Mutable observed scene; frozen snapshots are taken for observations."""

    objects: dict[str, SceneObject] = field(default_factory=dict)

    def object_names(self) -> tuple[str, ...]:
        return tuple(sorted(self.objects))

    def has_object(self, name: str) -> bool:
        return name in self.objects

    def snapshot(self) -> dict[str, Any]:
        return {
            "object_count": len(self.objects),
            "objects": [
                {
                    "name": obj.name,
                    "kind": obj.kind,
                    "location": list(obj.location),
                }
                for obj in sorted(self.objects.values(), key=lambda item: item.name)
            ],
        }


class ObservationLayer:
    """Build Phase 1 ``observation`` envelopes from scene state."""

    def __init__(self, *, validator: ContractValidator | None = None) -> None:
        self._validator = validator or ContractValidator()
        self._counter = 0

    def from_scene(
        self,
        *,
        scene: SceneState,
        action_id: str,
        plan: Mapping[str, Any],
        adapter_id: str,
        adapter_version: str = "0.1.0",
        tool_version: str = "in-memory",
    ) -> dict[str, Any]:
        self._counter += 1
        observation: dict[str, Any] = {
            "schema_version": "0.1.0",
            "id": f"obs-runtime-{self._counter:04d}",
            "run_id": str(plan.get("run_id", "")),
            "correlation_id": str(plan.get("correlation_id", "")),
            "created_at": str(plan.get("created_at", "")),
            "action_id": action_id,
            "subject": "scene",
            "observer": {
                "adapter_id": adapter_id,
                "adapter_version": adapter_version,
                "tool_version": tool_version,
            },
            "payload_schema": "https://daedalus.local/schemas/0.1.0/scene-observation.json",
            "payload": scene.snapshot(),
        }
        self._validator.validate("observation", observation)
        return observation
