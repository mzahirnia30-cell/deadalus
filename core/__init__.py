"""DAEDALUS deterministic platform core.

Contains contracts, validation, graph analysis, versioning, and observability.
Nothing in ``core`` may import from ``planner``, ``executor``, or
``uncertainty`` (dependency rule, see docs/architecture/PLATFORM-ARCHITECTURE.md).
"""
