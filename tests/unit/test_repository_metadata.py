"""Repository metadata guards (EQ-07 / EQ-15 follow-up)."""

from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]


def test_jsonschema_upper_bound_in_pyproject() -> None:
    text = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    assert "jsonschema>=4.21,<5" in text


def test_jsonschema_upper_bound_in_requirements_base() -> None:
    text = (ROOT / "requirements" / "base.txt").read_text(encoding="utf-8")
    assert "jsonschema>=4.21,<5" in text


def test_dev_dependency_upper_bounds_present() -> None:
    text = (ROOT / "pyproject.toml").read_text(encoding="utf-8")
    for fragment in ("pytest>=8,<9", "mypy>=1.10,<2", "ruff==0.17.8"):
        assert fragment in text


def test_license_file_exists() -> None:
    assert (ROOT / "LICENSE").is_file()


def test_security_policy_exists() -> None:
    assert (ROOT / "SECURITY.md").is_file()


def test_governance_constitution_committed() -> None:
    assert (ROOT / "docs" / "governance" / "DAEDALUS-MASTER-CONSTITUTION.md").is_file()
    assert (ROOT / "docs" / "governance" / "DAEDALUS-CONSTITUTION-FREEZE-ORDER.md").is_file()


@pytest.mark.parametrize(
    "schema",
    [
        "goal.schema.json",
        "task.schema.json",
        "action.schema.json",
        "plan.schema.json",
    ],
)
def test_created_at_pattern_enforced(schema: str) -> None:
    """ADR-0014 / EQ-12: ISO 8601 pattern must be present on frozen envelopes."""
    text = (ROOT / "core" / "contracts" / "schemas" / schema).read_text(encoding="utf-8")
    assert '"pattern"' in text
    assert "date-time" in text
