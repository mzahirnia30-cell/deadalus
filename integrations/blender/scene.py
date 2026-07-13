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

    def carve_opening(self, *, target: str, opening_id: str) -> None:
        """Record a facade opening id after a logical boolean carve (in-memory)."""
        if target not in self._state.objects:
            raise KeyError(f"unknown object: {target}")
        if opening_id in self._state.objects:
            raise ValueError(f"object already exists: {opening_id}")
        # Marker object so observation/object_exists can prove the carve occurred.
        self._state.objects[opening_id] = SceneObject(
            name=opening_id, kind="opening", location=self._state.objects[target].location
        )

    def create_street(
        self, *, name: str, location: tuple[float, float, float] = (0.0, 0.0, 0.0)
    ) -> None:
        if name in self._state.objects:
            raise ValueError(f"object already exists: {name}")
        self._state.objects[name] = SceneObject(name=name, kind="street", location=location)

    def create_housing_complex(
        self,
        *,
        units: int,
        cols: int,
        rows: int,
        floors: int,
    ) -> dict[str, int]:
        """Deterministic grid of apartment cells with door/window markers (in-memory)."""
        if units <= 0:
            raise ValueError("units must be > 0")
        if cols * rows * floors < units:
            raise ValueError("cols*rows*floors must be >= units")
        created = 0
        for floor in range(floors):
            for row in range(rows):
                for col in range(cols):
                    if created >= units:
                        break
                    created += 1
                    idx = f"{created:04d}"
                    x = float(col) * 5.5
                    y = float(row) * 6.0
                    z = float(floor) * 3.0 + 1.5
                    self._state.objects[f"Unit_{idx}"] = SceneObject(
                        name=f"Unit_{idx}", kind="unit", location=(x, y, z)
                    )
                    self._state.objects[f"Door_{idx}"] = SceneObject(
                        name=f"Door_{idx}", kind="door", location=(x, y - 2.1, z - 0.5)
                    )
                    self._state.objects[f"Window_{idx}"] = SceneObject(
                        name=f"Window_{idx}", kind="window", location=(x, y + 2.1, z + 0.3)
                    )
                if created >= units:
                    break
            if created >= units:
                break
        self._state.objects["Ground"] = SceneObject(
            name="Ground", kind="ground", location=(0.0, 0.0, 0.0)
        )
        return {"units": created, "doors": created, "windows": created}

    def assign_material(self, *, target: str, material: str) -> None:
        """Record a material assignment (in-memory; no shading)."""
        obj = self._state.objects.get(target)
        if obj is None:
            raise KeyError(f"unknown object: {target}")
        self._state.objects[target] = SceneObject(
            name=obj.name,
            kind=f"material:{material}",
            location=obj.location,
        )

    def create_door_assembly(self, *, name: str, glazed: bool = True) -> list[str]:
        from integrations.blender.worker_assemblies import expected_door_names

        names = expected_door_names(name, glazed=glazed)
        for n in names:
            if n in self._state.objects:
                raise ValueError(f"object already exists: {n}")
            self._state.objects[n] = SceneObject(name=n, kind="door_part")
        return names

    def create_window_assembly(self, *, name: str, mullion: bool = False) -> list[str]:
        from integrations.blender.worker_assemblies import expected_window_names

        names = expected_window_names(name, mullion=mullion)
        for n in names:
            if n in self._state.objects:
                raise ValueError(f"object already exists: {n}")
            self._state.objects[n] = SceneObject(name=n, kind="window_part")
        return names

    def create_stair_flight(
        self,
        *,
        name: str,
        riser_count: int = 17,
        with_handrail: bool = False,
        with_stringers: bool = False,
        with_landing: bool = True,
    ) -> list[str]:
        from integrations.blender.worker_assemblies import expected_stair_names

        names = expected_stair_names(
            name,
            riser_count=riser_count,
            with_handrail=with_handrail,
            with_stringers=with_stringers,
            with_landing=with_landing,
        )
        for n in names:
            if n in self._state.objects:
                raise ValueError(f"object already exists: {n}")
            self._state.objects[n] = SceneObject(name=n, kind="stair_part")
        return names

    def create_rect_wall_shell(
        self, *, name: str, location: tuple[float, float, float] = (0.0, 0.0, 1.5)
    ) -> None:
        """In-memory stand-in for continuous exterior wall shell (EP-001)."""
        if name in self._state.objects:
            raise ValueError(f"object already exists: {name}")
        self._state.objects[name] = SceneObject(name=name, kind="wall_shell", location=location)

    def create_wall_partition(
        self, *, name: str, location: tuple[float, float, float] = (0.0, 0.0, 1.5)
    ) -> None:
        """In-memory stand-in for interior partition with end overlap (EP-001)."""
        if name in self._state.objects:
            raise ValueError(f"object already exists: {name}")
        self._state.objects[name] = SceneObject(name=name, kind="wall_partition", location=location)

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
