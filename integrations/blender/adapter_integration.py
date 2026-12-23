"""IMP-002/IMP-003 adapter integration — thin wrapper over frozen BASELINE-001.



Delegates parameter validation and geometry to BASELINE-001 (default) or

IMP-003 Geometry Nodes backend when ``backend: "geometry_nodes"`` is set.



Change ID: CC-IMP-002-001, CC-IMP-003-001, CC-IMP-004-001

Decision ID: ED-CURTAIN-IMP-002-001, ED-CURTAIN-IMP-003-001, ED-CURTAIN-IMP-004-001

"""

from __future__ import annotations

import importlib.util
import sys
from pathlib import Path
from typing import Any

_BASELINE_MODULE = "daedalus_curtain_baseline_001"

_BASELINE_PATH = (
    Path(__file__).resolve().parents[2]
    / "experiments"
    / "curtain-system-imp-001"
    / "create_curtain_panel.py"
)

_GN_BACKEND_MODULE = "daedalus_gn_curtain_backend_003"

_GN_BACKEND_PATH = (
    Path(__file__).resolve().parents[2]
    / "experiments"
    / "curtain-system-imp-003"
    / "gn_curtain_backend.py"
)

_LIBRARY_LOADER_MODULE = "daedalus_curtain_library_loader_004"

_LIBRARY_LOADER_PATH = (
    Path(__file__).resolve().parents[2]
    / "experiments"
    / "curtain-system-imp-004"
    / "library_loader.py"
)


BACKEND_PYTHON = "python"

BACKEND_GEOMETRY_NODES = "geometry_nodes"

ALLOWED_BACKENDS = frozenset({BACKEND_PYTHON, BACKEND_GEOMETRY_NODES})


class CurtainPanelAdapterError(Exception):
    """Adapter boundary error wrapping BASELINE-001 CurtainPanelError."""

    def __init__(self, curtain_error: Exception) -> None:

        self.curtain_error = curtain_error

        super().__init__(getattr(curtain_error, "message", str(curtain_error)))

    def to_dict(self) -> dict[str, Any]:

        if hasattr(self.curtain_error, "to_dict"):
            return self.curtain_error.to_dict()  # type: ignore[no-any-return]

        return {
            "ok": False,
            "error": {
                "code": "CURTAIN_BLENDER_ERROR",
                "stage": "S0",
                "message": str(self.curtain_error),
            },
        }


def _load_baseline_module() -> Any:
    """Load frozen BASELINE-001 module by path (no source mutation)."""

    cached = sys.modules.get(_BASELINE_MODULE)

    if cached is not None:
        return cached

    if not _BASELINE_PATH.is_file():
        raise FileNotFoundError(f"BASELINE-001 not found: {_BASELINE_PATH}")

    spec = importlib.util.spec_from_file_location(_BASELINE_MODULE, _BASELINE_PATH)

    if spec is None or spec.loader is None:
        raise ImportError(f"Cannot load baseline module from {_BASELINE_PATH}")

    mod = importlib.util.module_from_spec(spec)

    sys.modules[_BASELINE_MODULE] = mod

    spec.loader.exec_module(mod)

    return mod


def _load_gn_backend_module() -> Any:
    """Load IMP-003 GN backend module by path."""

    cached = sys.modules.get(_GN_BACKEND_MODULE)

    if cached is not None:
        return cached

    if not _GN_BACKEND_PATH.is_file():
        raise FileNotFoundError(f"IMP-003 GN backend not found: {_GN_BACKEND_PATH}")

    spec = importlib.util.spec_from_file_location(_GN_BACKEND_MODULE, _GN_BACKEND_PATH)

    if spec is None or spec.loader is None:
        raise ImportError(f"Cannot load GN backend from {_GN_BACKEND_PATH}")

    mod = importlib.util.module_from_spec(spec)

    sys.modules[_GN_BACKEND_MODULE] = mod

    spec.loader.exec_module(mod)

    return mod


def baseline_source_path() -> Path:
    """Return frozen baseline source path for audit."""

    return _BASELINE_PATH


def gn_backend_source_path() -> Path:
    """Return IMP-003 GN backend source path for audit."""

    return _GN_BACKEND_PATH


def library_loader_source_path() -> Path:
    """Return IMP-004 library loader source path for audit."""

    return _LIBRARY_LOADER_PATH


def _load_library_loader_module() -> Any:
    """Load IMP-004 preset resolver by path (optional wrapper)."""

    cached = sys.modules.get(_LIBRARY_LOADER_MODULE)

    if cached is not None:
        return cached

    if not _LIBRARY_LOADER_PATH.is_file():
        raise FileNotFoundError(f"IMP-004 library loader not found: {_LIBRARY_LOADER_PATH}")

    spec = importlib.util.spec_from_file_location(_LIBRARY_LOADER_MODULE, _LIBRARY_LOADER_PATH)

    if spec is None or spec.loader is None:
        raise ImportError(f"Cannot load library loader from {_LIBRARY_LOADER_PATH}")

    mod = importlib.util.module_from_spec(spec)

    sys.modules[_LIBRARY_LOADER_MODULE] = mod

    spec.loader.exec_module(mod)

    return mod


def _apply_preset_if_present(params: dict[str, Any]) -> dict[str, Any]:
    """Expand optional ``preset`` key via IMP-004 library (wrapper only)."""

    if "preset" not in params:
        return params

    loader = _load_library_loader_module()

    return loader.resolve_preset_to_params(params)


def _resolve_backend(params: dict[str, Any]) -> tuple[str, dict[str, Any]]:
    """Extract backend selector; return (backend, params without backend key)."""

    backend = params.get("backend", BACKEND_PYTHON)

    clean = {k: v for k, v in params.items() if k != "backend"}

    if backend not in ALLOWED_BACKENDS:
        baseline = _load_baseline_module()

        raise baseline.CurtainPanelError(
            "CURTAIN_INVALID_PARAM",
            f"backend must be one of {sorted(ALLOWED_BACKENDS)}",
            stage="S0",
        )

    return backend, clean


def invoke_create_curtain_panel(params: dict[str, Any]) -> dict[str, Any]:
    """Adapter entry — python baseline (default) or opt-in geometry_nodes backend."""

    resolved = _apply_preset_if_present(params)

    backend, clean = _resolve_backend(resolved)

    mod = _load_baseline_module()

    try:
        if backend == BACKEND_GEOMETRY_NODES:
            gn = _load_gn_backend_module()

            return gn.create_curtain_panel_gn(clean)

        return mod.create_curtain_panel(clean)

    except mod.CurtainPanelError as exc:
        raise CurtainPanelAdapterError(exc) from exc
