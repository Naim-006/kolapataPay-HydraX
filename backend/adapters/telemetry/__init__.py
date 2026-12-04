"""Telemetry adapters (Fixture vs Live Prometheus/Loki/Tempo via TELEMETRY_ADAPTER env)."""
from __future__ import annotations

from typing import Literal

TelemetryMode = Literal["fixture", "live"]


def resolve_telemetry_mode(configured: str) -> TelemetryMode:
    if configured not in ("fixture", "live"):
        raise ValueError(f"Unsupported TELEMETRY_ADAPTER: {configured!r} (expected 'fixture' or 'live')")
    return configured  # type: ignore[return-value]
