from core.versioning.compatibility import (
    CompatibilityPolicy,
    ContractCompatibilityChecker,
    Version,
)


def test_exact_supported_version() -> None:
    result = ContractCompatibilityChecker().check("goal", "0.1.0")
    assert result.supported
    assert result.reason == ""


def test_unsupported_version_is_reported_not_raised() -> None:
    result = ContractCompatibilityChecker().check("goal", "0.2.0")
    assert not result.supported
    assert "0.2.0" in result.reason


def test_invalid_semver_is_reported() -> None:
    result = ContractCompatibilityChecker().check("plan", "not-a-version")
    assert not result.supported


def test_check_instance_reads_schema_version() -> None:
    checker = ContractCompatibilityChecker()
    assert checker.check_instance("task", {"schema_version": "0.1.0"}).supported
    assert not checker.check_instance("task", {}).supported


def test_major_line_policy_when_not_exact() -> None:
    checker = ContractCompatibilityChecker(
        CompatibilityPolicy(require_exact=False, supported_majors=frozenset({0}))
    )
    assert checker.check("plan", "0.9.3").supported
    assert not checker.check("plan", "1.0.0").supported


def test_version_roundtrip() -> None:
    assert str(Version.parse("1.2.3")) == "1.2.3"
