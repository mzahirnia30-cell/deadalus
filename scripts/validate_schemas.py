"""Validate packaged JSON Schema resources and contract fixtures."""

from __future__ import annotations

import sys
from pathlib import Path

from jsonschema import Draft202012Validator

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from core.contracts.registry import CONTRACT_NAMES, SchemaRegistry  # noqa: E402
from core.contracts.serialization import load_json  # noqa: E402
from core.contracts.validation import ContractValidator  # noqa: E402


def main() -> int:
    registry = SchemaRegistry()
    validator = ContractValidator(registry)
    errors: list[str] = []

    for name in CONTRACT_NAMES:
        schema = registry.get(name)
        try:
            Draft202012Validator.check_schema(schema)
        except Exception as exc:  # noqa: BLE001 — gate must report schema meta-errors
            errors.append(f"{name}: invalid meta-schema: {exc}")

    fixtures = ROOT / "tests" / "fixtures" / "contracts"
    for fixture in sorted(fixtures.glob("*.valid.json")):
        stem = fixture.stem.removesuffix(".valid")
        if stem not in CONTRACT_NAMES:
            continue
        try:
            validator.validate(stem, load_json(fixture))
        except Exception as exc:  # noqa: BLE001
            errors.append(f"{fixture.name}: {exc}")

    if errors:
        for item in errors:
            print(item, file=sys.stderr)
        return 1

    print(f"schema validation OK ({len(CONTRACT_NAMES)} contracts, fixtures checked)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
