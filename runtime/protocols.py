"""Runtime protocols — versioned seams for observing adapters (ADR-0016)."""

from __future__ import annotations

from typing import Protocol, runtime_checkable

from runtime.observation import SceneState


@runtime_checkable
class ObservingAdapter(Protocol):
    """Adapters that can report post-action scene/tool state."""

    def observe_scene(self) -> SceneState: ...
