"""DAEDALUS Deterministic JSON Profile serialization utilities."""

import json
import math
from collections.abc import Iterable, Mapping
from pathlib import Path
from typing import Any

from core.contracts.errors import DuplicateKeyError, NonFiniteNumberError

JsonValue = None | bool | int | float | str | list["JsonValue"] | dict[str, "JsonValue"]


def _reject_non_finite(value: Any, path: str = "$") -> None:
    """Reject non-finite floats recursively before serialization."""
    if isinstance(value, float) and not math.isfinite(value):
        raise NonFiniteNumberError(f"non-finite number at {path}")
    if isinstance(value, Mapping):
        for key, child in value.items():
            _reject_non_finite(child, f"{path}.{key}")
    elif isinstance(value, (list, tuple)):
        for index, child in enumerate(value):
            _reject_non_finite(child, f"{path}[{index}]")


def canonical_text(value: JsonValue) -> str:
    """Serialize JSON data using the DAEDALUS Deterministic JSON Profile.

    Output uses sorted object keys, compact separators, Unicode text, and no
    non-finite numbers. This profile is deterministic for equivalent Python
    JSON values but is intentionally not RFC 8785.
    """
    _reject_non_finite(value)
    try:
        return json.dumps(
            value,
            allow_nan=False,
            ensure_ascii=False,
            separators=(",", ":"),
            sort_keys=True,
        )
    except ValueError as error:
        raise NonFiniteNumberError(str(error)) from error


def canonical_bytes(value: JsonValue) -> bytes:
    """Return canonical JSON encoded as strict UTF-8 bytes."""
    return canonical_text(value).encode("utf-8", errors="strict")


def _unique_object(pairs: Iterable[tuple[str, Any]]) -> dict[str, Any]:
    result: dict[str, Any] = {}
    for key, value in pairs:
        if key in result:
            raise DuplicateKeyError(f"duplicate JSON object key: {key}")
        result[key] = value
    return result


def _reject_constant(value: str) -> None:
    raise NonFiniteNumberError(f"non-finite JSON number: {value}")


def loads_json(text: str) -> JsonValue:
    """Parse JSON while rejecting duplicate keys and non-finite constants."""
    value: JsonValue = json.loads(
        text,
        object_pairs_hook=_unique_object,
        parse_constant=_reject_constant,
    )
    return value


def load_json(path: str | Path) -> JsonValue:
    """Load strict UTF-8 JSON from a filesystem path."""
    return loads_json(Path(path).read_text(encoding="utf-8", errors="strict"))
