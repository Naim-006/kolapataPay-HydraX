"""Telemetry adapters (Fixture vs Live Prometheus/Loki/Tempo via TELEMETRY_ADAPTER env)."""
from __future__ import annotations

from pathlib import Path
from typing import Any, Literal

from backend.adapters.resilience import CircuitBreaker
from backend.adapters.telemetry.fixture import FixtureTelemetryAdapter
from backend.adapters.telemetry.live import LokiLogAdapter, PrometheusMetricsAdapter, TempoTraceAdapter
from backend.config import Settings, get_settings
from backend.domain.ports import LogQuery, MetricsQuery, TraceQuery

TelemetryMode = Literal["fixture", "live"]


def resolve_telemetry_mode(configured: str) -> TelemetryMode:
    if configured not in ("fixture", "live"):
        raise ValueError(f"Unsupported TELEMETRY_ADAPTER: {configured!r} (expected 'fixture' or 'live')")
    return configured  # type: ignore[return-value]


def create_telemetry_adapters(
    settings: Settings | None = None,
    *,
    fixture_data: dict[str, Any] | None = None,
    fixture_path: str | Path | None = None,
    mode: str | None = None,
    prometheus_breaker: CircuitBreaker | None = None,
    loki_breaker: CircuitBreaker | None = None,
    tempo_breaker: CircuitBreaker | None = None,
) -> tuple[MetricsQuery, LogQuery, TraceQuery]:
    """Instantiate (MetricsQuery, LogQuery, TraceQuery) for the configured TELEMETRY_ADAPTER mode."""
    cfg = settings or get_settings()
    resolved = resolve_telemetry_mode(mode or cfg.telemetry_adapter)
    if resolved == "fixture":
        adapter = FixtureTelemetryAdapter(fixture_data=fixture_data, fixture_path=fixture_path)
        return adapter, adapter, adapter
    return (
        PrometheusMetricsAdapter(cfg.prometheus_url, circuit_breaker=prometheus_breaker),
        LokiLogAdapter(cfg.loki_url, circuit_breaker=loki_breaker),
        TempoTraceAdapter(cfg.tempo_url, circuit_breaker=tempo_breaker),
    )


__all__ = [
    "FixtureTelemetryAdapter",
    "LokiLogAdapter",
    "PrometheusMetricsAdapter",
    "TelemetryMode",
    "TempoTraceAdapter",
    "create_telemetry_adapters",
    "resolve_telemetry_mode",
]
