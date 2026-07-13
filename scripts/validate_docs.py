"""Lightweight documentation validation gate."""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]

REQUIRED = [
    "README.md",
    "CHANGELOG.md",
    "LICENSE",
    "SECURITY.md",
    "docs/governance/DAEDALUS-MASTER-CONSTITUTION.md",
    "docs/governance/DAEDALUS-CONSTITUTION-FREEZE-ORDER.md",
    "docs/adr/INDEX.md",
    "docs/architecture/PLATFORM-ARCHITECTURE.md",
    "docs/architecture/DEPENDENCY-RULES.md",
    "docs/risks/REGISTER.md",
    "docs/requirements/RTM.md",
    "docs/roadmap/ROADMAP.md",
]


def main() -> int:
    errors: list[str] = []
    for rel in REQUIRED:
        if not (ROOT / rel).is_file():
            errors.append(f"missing required doc: {rel}")

    adr_index = (ROOT / "docs/adr/INDEX.md").read_text(encoding="utf-8")
    for match in re.finditer(r"ADR-(\d{4})", adr_index):
        adr_id = f"ADR-{match.group(1)}"
        candidates = list((ROOT / "docs/adr").glob(f"{adr_id}*.md"))
        if not candidates:
            errors.append(f"ADR index references {adr_id} but no file found")

    if errors:
        for item in errors:
            print(item, file=sys.stderr)
        return 1

    print(f"documentation validation OK ({len(REQUIRED)} required paths)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
