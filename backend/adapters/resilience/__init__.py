"""Resilience patterns: Circuit Breaker, Bulkhead, and Retry Budget for outbound adapters."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class CircuitBreakerPolicy:
    failure_threshold: int = 3
    recovery_timeout_seconds: int = 30
    half_open_max_calls: int = 1
