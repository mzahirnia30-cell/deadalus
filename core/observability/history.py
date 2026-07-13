"""In-memory validation history and decision records.

Deterministic append-only stores: records receive logical sequence numbers, not
wall-clock timestamps, so identical runs produce identical histories. They give
every validation outcome and major decision a queryable audit trail without
assuming any storage backend.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass, field
from types import MappingProxyType
from typing import Any

_EMPTY: Mapping[str, Any] = MappingProxyType({})


@dataclass(frozen=True, slots=True)
class ValidationRecord:
    """One recorded validation outcome."""

    seq: int
    subject: str
    stage: str
    ok: bool
    issue_count: int
    detail: Mapping[str, Any] = field(default_factory=lambda: _EMPTY)


class ValidationHistory:
    """Append-only, ordered history of validation outcomes."""

    def __init__(self) -> None:
        self._records: list[ValidationRecord] = []

    def append(
        self,
        *,
        subject: str,
        stage: str,
        ok: bool,
        issue_count: int,
        detail: Mapping[str, Any] | None = None,
    ) -> ValidationRecord:
        record = ValidationRecord(
            seq=len(self._records),
            subject=subject,
            stage=stage,
            ok=ok,
            issue_count=issue_count,
            detail=MappingProxyType(dict(detail)) if detail else _EMPTY,
        )
        self._records.append(record)
        return record

    def records(self) -> tuple[ValidationRecord, ...]:
        return tuple(self._records)

    def for_subject(self, subject: str) -> tuple[ValidationRecord, ...]:
        return tuple(record for record in self._records if record.subject == subject)


class DecisionRecordLog:
    """Append-only log of major decisions (uncertainty assessments, plan choices)."""

    def __init__(self) -> None:
        self._decisions: list[Mapping[str, Any]] = []

    def append(self, decision: Mapping[str, Any]) -> int:
        """Store a decision snapshot and return its logical sequence number."""
        self._decisions.append(MappingProxyType(dict(decision)))
        return len(self._decisions) - 1

    def decisions(self) -> tuple[Mapping[str, Any], ...]:
        return tuple(self._decisions)
