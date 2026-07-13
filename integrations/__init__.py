"""Blender integration package — process-isolated adapter (ADR-0002, ADR-0016).

Nothing in ``core``, ``planner``, ``executor``, ``uncertainty``, ``cognition``,
or ``runtime`` imports this package. Composition roots register the adapter.
"""

from integrations.blender.adapter import BlenderAdapter
from integrations.blender.translator import SceneTranslator

__all__ = ["BlenderAdapter", "SceneTranslator"]
