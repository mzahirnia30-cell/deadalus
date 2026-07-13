import io
import json
import logging

from core.observability.logging import JsonFormatter, get_logger


def test_structured_logger_emits_canonical_json() -> None:
    logger = logging.getLogger("daedalus.test.logging")
    logger.handlers.clear()
    logger.setLevel(logging.INFO)
    logger.propagate = False
    stream = io.StringIO()
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter(include_timestamp=False))
    logger.addHandler(handler)

    adapter = get_logger("daedalus.test.logging", run_id="run-1", correlation_id="corr-1")
    adapter.info("planning started", extra={"stage": "plan"})

    record = json.loads(stream.getvalue().strip())
    assert record == {
        "level": "INFO",
        "logger": "daedalus.test.logging",
        "message": "planning started",
        "run_id": "run-1",
        "correlation_id": "corr-1",
        "stage": "plan",
    }


def test_keys_are_sorted_for_determinism() -> None:
    stream = io.StringIO()
    logger = logging.getLogger("daedalus.test.logging.sorted")
    logger.handlers.clear()
    logger.setLevel(logging.INFO)
    logger.propagate = False
    handler = logging.StreamHandler(stream)
    handler.setFormatter(JsonFormatter(include_timestamp=False))
    logger.addHandler(handler)

    get_logger("daedalus.test.logging.sorted", run_id="r").warning("x")
    line = stream.getvalue().strip()
    parsed = json.loads(line)
    assert list(parsed.keys()) == sorted(parsed.keys())
