"""Circuit Breaker implementation for outbound LLM and Telemetry adapters (R7, R13)."""
from __future__ import annotations

import threading
import time
from dataclasses import dataclass
from enum import Enum
from typing import Any, Callable, TypeVar

T = TypeVar("T")


class CircuitState(str, Enum):
    CLOSED = "CLOSED"
    OPEN = "OPEN"
    HALF_OPEN = "HALF_OPEN"


class CircuitBreakerOpenError(RuntimeError):
    """Raised when an outbound call is attempted while the circuit breaker is OPEN."""

    def __init__(self, name: str, retry_after_seconds: float) -> None:
        super().__init__(f"Circuit breaker '{name}' is OPEN (retry after {retry_after_seconds:.1f}s)")
        self.name = name
        self.retry_after_seconds = retry_after_seconds


@dataclass(frozen=True)
class CircuitBreakerPolicy:
    failure_threshold: int = 3
    recovery_timeout_seconds: int = 30
    half_open_max_calls: int = 1


class CircuitBreaker:
    """Thread-safe three-state Circuit Breaker (CLOSED -> OPEN -> HALF_OPEN -> CLOSED)."""

    def __init__(
        self,
        name: str,
        policy: CircuitBreakerPolicy | None = None,
        monotonic_fn: Callable[[], float] | None = None,
    ) -> None:
        self.name = name
        self.policy = policy or CircuitBreakerPolicy()
        self._now = monotonic_fn or time.monotonic
        self._lock = threading.Lock()
        self._state = CircuitState.CLOSED
        self._failure_count = 0
        self._opened_at: float | None = None
        self._half_open_calls = 0
        self._last_error: str | None = None

    @property
    def state(self) -> CircuitState:
        with self._lock:
            self._maybe_transition_to_half_open()
            return self._state

    def _maybe_transition_to_half_open(self) -> None:
        if self._state == CircuitState.OPEN and self._opened_at is not None:
            elapsed = self._now() - self._opened_at
            if elapsed >= self.policy.recovery_timeout_seconds:
                self._state = CircuitState.HALF_OPEN
                self._half_open_calls = 0

    def allow_request(self) -> bool:
        with self._lock:
            self._maybe_transition_to_half_open()
            if self._state == CircuitState.CLOSED:
                return True
            if self._state == CircuitState.HALF_OPEN:
                if self._half_open_calls < self.policy.half_open_max_calls:
                    self._half_open_calls += 1
                    return True
                return False
            return False

    def record_success(self) -> None:
        with self._lock:
            self._state = CircuitState.CLOSED
            self._failure_count = 0
            self._opened_at = None
            self._half_open_calls = 0
            self._last_error = None

    def record_failure(self, error: Exception | str | None = None) -> None:
        with self._lock:
            self._failure_count += 1
            self._last_error = str(error) if error is not None else self._last_error
            if self._state == CircuitState.HALF_OPEN or self._failure_count >= self.policy.failure_threshold:
                self._state = CircuitState.OPEN
                self._opened_at = self._now()
                self._half_open_calls = 0

    def reset(self) -> None:
        self.record_success()

    def call(self, fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
        if not self.allow_request():
            retry_after = 0.0
            with self._lock:
                if self._opened_at is not None:
                    retry_after = max(0.0, self.policy.recovery_timeout_seconds - (self._now() - self._opened_at))
            raise CircuitBreakerOpenError(self.name, retry_after)
        try:
            result = fn(*args, **kwargs)
        except Exception as exc:
            self.record_failure(exc)
            raise
        self.record_success()
        return result

    def status(self) -> dict[str, Any]:
        with self._lock:
            self._maybe_transition_to_half_open()
            return {
                "name": self.name,
                "state": self._state.value,
                "failure_count": self._failure_count,
                "failure_threshold": self.policy.failure_threshold,
                "last_error": self._last_error,
            }
