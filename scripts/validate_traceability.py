"""Requirements traceability validation gate."""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

IMPLEMENTED: dict[str, str] = {
    "ARCH-NFR-002": "core/contracts/schemas/",
    "ARCH-NFR-003": "planner/core.py",
    "ARCH-FR-001": "core/validation/report.py",
    "ARCH-NFR-004": "core/versioning/compatibility.py",
    "ARCH-NFR-001": "docs/architecture/DEPENDENCY-RULES.md",
    "COG-FR-001": "cognition/experience/",
    "COG-FR-002": "cognition/reflection/",
    "COG-FR-003": "cognition/metacognition/",
    "COG-FR-004": "cognition/learning/",
    "COG-FR-005": "cognition/knowledge/",
    "COG-FR-006": "cognition/confidence/",
    "COG-FR-007": "cognition/growth/",
    "COG-FR-008": "cognition/metrics/",
    "COG-FR-009": "cognition/memory/",
    "COG-FR-010": "cognition/proposals/",
    "COG-FR-011": "cognition/research/",
}


DEFERRED_IDS = frozenset(
    {
        "ARCH-OR-001",
        "ARCH-IR-001",
        "ARCH-SR-001",
        "ARCH-NFR-005",
    }
)
DEFERRED_PREFIXES = ("BLN-", "EBP-")


def main() -> int:
    rtm = (ROOT / "docs/requirements/RTM.md").read_text(encoding="utf-8")
    req_ids = sorted(set(re.findall(r"[A-Z]{3,}-[A-Z]{2,}-\d{3}", rtm)))
    errors: list[str] = []

    for req_id in req_ids:
        if req_id.startswith(DEFERRED_PREFIXES) or req_id in DEFERRED_IDS:
            continue
        if req_id not in IMPLEMENTED:
            errors.append(f"RTM requirement {req_id} has no implementation mapping")

    for req_id, path in IMPLEMENTED.items():
        if not (ROOT / path).exists():
            errors.append(f"mapping for {req_id} points to missing path: {path}")

    if errors:
        for item in errors:
            print(item, file=sys.stderr)
        return 1

    print(f"traceability validation OK ({len(req_ids)} RTM ids scanned)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
