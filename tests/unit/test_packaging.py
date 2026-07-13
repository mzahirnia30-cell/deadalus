import tomllib
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_jsonschema_has_upper_bound() -> None:
    data = tomllib.loads((ROOT / "pyproject.toml").read_text(encoding="utf-8"))
    deps = data["project"]["dependencies"]
    assert any("jsonschema" in dep and "<5" in dep for dep in deps)
