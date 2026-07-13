"""Runtime metrics — versioned execution performance samples (ADR-0016)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

METRICS_VERSION = "0.1.0"


@dataclass(frozen=True, slots=True)
class RuntimeMetricSample:
    """One versioned runtime metric snapshot."""

    name: str
    version: str
    value: float
    unit: str


class RuntimeMetrics:
    """Collect deterministic runtime counters (no wall-clock dependence)."""

    def __init__(self) -> None:
        self._runs = 0
        self._successes = 0
        self._failures = 0
        self._actions = 0
        self._observations = 0

    def record_run(self, *, ok: bool, action_count: int, observation_count: int) -> None:
        self._runs += 1
        if ok:
            self._successes += 1
        else:
            self._failures += 1
        self._actions += action_count
        self._observations += observation_count

    def snapshot(self) -> tuple[RuntimeMetricSample, ...]:
        success_rate = self._successes / self._runs if self._runs else 0.0
        return (
            RuntimeMetricSample("runtime_runs", METRICS_VERSION, float(self._runs), "count"),
            RuntimeMetricSample("runtime_success_rate", METRICS_VERSION, success_rate, "ratio"),
            RuntimeMetricSample("runtime_actions", METRICS_VERSION, float(self._actions), "count"),
            RuntimeMetricSample(
                "runtime_observations",
                METRICS_VERSION,
                float(self._observations),
                "count",
            ),
        )

    def to_record(self) -> dict[str, Any]:
        return {
            "metrics_version": METRICS_VERSION,
            "samples": [
                {
                    "name": sample.name,
                    "version": sample.version,
                    "value": sample.value,
                    "unit": sample.unit,
                }
                for sample in self.snapshot()
            ],
        }
