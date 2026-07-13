"""In-memory Blender scene model for deterministic adapter tests (no bpy)."""

from __future__ import annotations

from collections.abc import Sequence
from typing import Any

from runtime.observation import SceneObject, SceneState


class InMemoryBlenderScene:
    """Deterministic stand-in for a Blender scene graph."""

    def __init__(self) -> None:
        self._state = SceneState()
        self._saved = False

    @property
    def state(self) -> SceneState:
        return self._state

    def reset(self) -> None:
        self._state = SceneState()
        self._saved = False

    def create_cube(
        self, *, name: str, location: tuple[float, float, float] = (0.0, 0.0, 0.0)
    ) -> None:
        if name in self._state.objects:
            raise ValueError(f"object already exists: {name}")
        self._state.objects[name] = SceneObject(name=name, kind="cube", location=location)

    def set_transform(
        self, *, name: str, location: tuple[float, float, float] | None = None
    ) -> None:
        obj = self._state.objects.get(name)
        if obj is None:
            raise KeyError(f"unknown object: {name}")
        if location is not None:
            self._state.objects[name] = SceneObject(name=obj.name, kind=obj.kind, location=location)

    def save(self) -> None:
        self._saved = True

    def validate(self) -> dict[str, Any]:
        return {
            "object_count": len(self._state.objects),
            "saved": self._saved,
            "objects": list(self._state.object_names()),
        }

    def adopt_names(self, names: Sequence[str], *, saved: bool | None = None) -> None:
        """Replace local scene objects from worker-reported names (subprocess sync)."""
        self._state = SceneState(
            objects={
                name: SceneObject(name=name, kind="object")
                for name in names
                if isinstance(name, str) and name
            }
        )
        if saved is not None:
            self._saved = saved
