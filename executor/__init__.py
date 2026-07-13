"""DAEDALUS execution foundation: adapter seam and deterministic simulator.

The core executor knows nothing about specific external tools (Blender, shells,
HTTP services). All real execution happens behind
:class:`~executor.adapters.ExecutionAdapter` implementations registered in an
:class:`~executor.adapters.AdapterRegistry` (ADR-0012).
"""

from executor.adapters import (
    ActionOutcome,
    AdapterRegistry,
    ExecutionAdapter,
    SimulatedAdapter,
)
from executor.simulator import ExecutionSimulator, SimulationResult

__all__ = [
    "ActionOutcome",
    "AdapterRegistry",
    "ExecutionAdapter",
    "ExecutionSimulator",
    "SimulatedAdapter",
    "SimulationResult",
]
