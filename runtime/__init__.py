"""DAEDALUS runtime platform (Phase 4, ADR-0016).

Tool-agnostic execution orchestration. Concrete tool adapters (e.g. Blender)
live under ``integrations/`` and are registered at composition time.
"""

from runtime.engine import RuntimeEngine, RuntimeResult

__all__ = ["RuntimeEngine", "RuntimeResult"]
