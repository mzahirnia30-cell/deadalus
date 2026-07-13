"""Import-boundary architecture validation gate."""

from __future__ import annotations

import ast
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

FORBIDDEN: dict[str, frozenset[str]] = {
    "core": frozenset(
        {"planner", "executor", "uncertainty", "cognition", "runtime", "integrations"}
    ),
    "planner": frozenset({"executor", "cognition", "runtime", "integrations"}),
    "executor": frozenset({"cognition", "runtime", "integrations"}),
    "uncertainty": frozenset({"cognition", "runtime", "integrations"}),
    "cognition": frozenset({"planner", "executor", "runtime", "integrations"}),
    "runtime": frozenset({"cognition", "integrations", "planner"}),
    "integrations": frozenset({"cognition", "planner"}),
}


def _package_name(path: Path) -> str | None:
    rel = path.relative_to(ROOT)
    if not rel.parts or rel.parts[0] not in FORBIDDEN:
        return None
    return rel.parts[0]


def _imports_in_file(path: Path) -> list[str]:
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    found: list[str] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                found.append(alias.name.split(".")[0])
        elif isinstance(node, ast.ImportFrom) and node.module:
            found.append(node.module.split(".")[0])
    return found


def main() -> int:
    errors: list[str] = []
    for py_file in ROOT.rglob("*.py"):
        if any(part in {".venv", "build", "dist", "tests"} for part in py_file.parts):
            continue
        package = _package_name(py_file)
        if package is None:
            continue
        banned = FORBIDDEN[package]
        for imported in _imports_in_file(py_file):
            if imported in banned:
                errors.append(f"{py_file.relative_to(ROOT)}: forbidden import '{imported}'")

    if errors:
        for item in sorted(errors):
            print(item, file=sys.stderr)
        return 1

    print("architecture validation OK (import boundaries)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
