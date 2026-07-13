"""Deterministic structured JSON logging for DAEDALUS.

Emits one canonical JSON object per record with sorted keys, so output is stable
and machine-parseable. Context such as ``run_id`` and ``correlation_id`` is bound
once and attached to every record. Built only on the standard library: no logging
vendor, framework, or transport is assumed.
"""

from __future__ import annotations

import json
import logging
from collections.abc import Mapping, MutableMapping
from datetime import UTC, datetime
from typing import Any

_RESERVED = frozenset({"level", "logger", "message", "timestamp"})


class JsonFormatter(logging.Formatter):
    """Render a log record as a single canonical JSON line."""

    def __init__(self, *, include_timestamp: bool = True) -> None:
        super().__init__()
        self._include_timestamp = include_timestamp

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if self._include_timestamp:
            payload["timestamp"] = datetime.fromtimestamp(record.created, tz=UTC).isoformat()
        context = getattr(record, "context", None)
        if isinstance(context, Mapping):
            for key, value in context.items():
                if key not in _RESERVED:
                    payload[str(key)] = value
        return json.dumps(payload, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


class _ContextAdapter(logging.LoggerAdapter):  # type: ignore[type-arg]
    """Merge bound context with per-call extra under a single ``context`` field."""

    def process(
        self, msg: Any, kwargs: MutableMapping[str, Any]
    ) -> tuple[Any, MutableMapping[str, Any]]:
        bound: dict[str, Any] = dict(self.extra or {})
        extra = kwargs.get("extra")
        if isinstance(extra, Mapping):
            bound.update(extra)
        kwargs["extra"] = {"context": bound}
        return msg, kwargs


def configure_logging(
    *, stream: Any = None, level: int = logging.INFO, include_timestamp: bool = True
) -> logging.Handler:
    """Attach a JSON handler to the root logger and return it."""
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter(include_timestamp=include_timestamp))
    root = logging.getLogger()
    root.setLevel(level)
    root.addHandler(handler)
    return handler


def get_logger(
    name: str,
    *,
    run_id: str | None = None,
    correlation_id: str | None = None,
    **context: Any,
) -> logging.LoggerAdapter:  # type: ignore[type-arg]
    """Return a logger adapter with bound, deterministic context fields."""
    bound: dict[str, Any] = {}
    if run_id is not None:
        bound["run_id"] = run_id
    if correlation_id is not None:
        bound["correlation_id"] = correlation_id
    bound.update(context)
    return _ContextAdapter(logging.getLogger(name), bound)
