"""Deterministic contract version compatibility policy.

Enforces which contract *schema versions* the platform accepts, independently of
structural JSON Schema validation (see :mod:`core.contracts.validation`). This
implements the "enforce supported contract major versions" requirement recorded
in ``docs/adr/ADR-0009-contract-compatibility-policy.md``.

The checker is pure and deterministic: identical inputs always produce identical
results. It performs no I/O and depends on no model or vendor.
"""

from __future__ import annotations

import re
from collections.abc import Mapping
from dataclasses import dataclass

_SEMVER = re.compile(r"^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$")


@dataclass(frozen=True, slots=True)
class Version:
    """A parsed, comparable semantic version (``major.minor.patch``)."""

    major: int
    minor: int
    patch: int

    @classmethod
    def parse(cls, text: str) -> Version:
        match = _SEMVER.match(text)
        if match is None:
            raise ValueError(f"invalid semantic version: {text!r}")
        return cls(int(match[1]), int(match[2]), int(match[3]))

    def __str__(self) -> str:
        return f"{self.major}.{self.minor}.{self.patch}"


@dataclass(frozen=True, slots=True)
class CompatibilityResult:
    """Explicit outcome of a single compatibility decision (never an exception)."""

    contract: str
    version: str
    supported: bool
    reason: str = ""


@dataclass(frozen=True, slots=True)
class CompatibilityPolicy:
    """Immutable policy describing which versions are accepted.

    ``supported_versions`` is the exact allow-list used while the platform pins
    the ``0.1.0`` envelopes. ``supported_majors`` documents the tolerated major
    line for when minor/patch revisions arrive under a controlled requirement
    change; it is consulted only when ``require_exact`` is ``False``.
    """

    supported_versions: frozenset[str] = frozenset({"0.1.0"})
    supported_majors: frozenset[int] = frozenset({0})
    require_exact: bool = True


class ContractCompatibilityChecker:
    """Decide whether a contract version is supported under a policy."""

    def __init__(self, policy: CompatibilityPolicy | None = None) -> None:
        self._policy = policy or CompatibilityPolicy()

    @property
    def policy(self) -> CompatibilityPolicy:
        return self._policy

    def check(self, contract: str, version: str) -> CompatibilityResult:
        """Return an explicit compatibility result; never raises for bad input."""
        try:
            parsed = Version.parse(version)
        except ValueError as exc:
            return CompatibilityResult(contract, version, supported=False, reason=str(exc))

        if self._policy.require_exact:
            supported = version in self._policy.supported_versions
            reason = (
                ""
                if supported
                else f"version {version} is not in the supported set "
                f"{sorted(self._policy.supported_versions)}"
            )
            return CompatibilityResult(contract, version, supported=supported, reason=reason)

        supported = parsed.major in self._policy.supported_majors
        reason = (
            ""
            if supported
            else f"major version {parsed.major} is unsupported "
            f"(supported majors: {sorted(self._policy.supported_majors)})"
        )
        return CompatibilityResult(contract, version, supported=supported, reason=reason)

    def check_instance(self, contract: str, instance: Mapping[str, object]) -> CompatibilityResult:
        """Check the ``schema_version`` field of a contract envelope."""
        version = instance.get("schema_version")
        if not isinstance(version, str):
            return CompatibilityResult(
                contract, "", supported=False, reason="missing or non-string schema_version"
            )
        return self.check(contract, version)
