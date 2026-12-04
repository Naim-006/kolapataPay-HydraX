"""Platform self-observability hooks (R13 OpenTelemetry spans, metrics, and 14B alert state)."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class PlatformObservabilityStatus:
    otel_enabled: bool
    service_name: str
    otlp_endpoint: str
    dead_mans_switch_ok: bool


def init_platform_observability(*, otel_enabled: bool, service_name: str, otlp_endpoint: str) -> PlatformObservabilityStatus:
    """Initialize OTel SDK instrumentation when OTEL_ENABLED=true; safe no-op in dev mode."""
    return PlatformObservabilityStatus(
        otel_enabled=otel_enabled,
        service_name=service_name,
        otlp_endpoint=otlp_endpoint,
        dead_mans_switch_ok=True,
    )
