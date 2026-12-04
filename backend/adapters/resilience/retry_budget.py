"""Retry Budget to prevent outbound retry storms against degraded dependencies."""
from __future__ import annotations

import threading
import time
from collections import deque
from typing import Any, Callable


class RetryBudgetExhaustedError(RuntimeError):
    """Raised when retry budget is exhausted for a dependency."""

    def __init__(self, name: str) -> None:
        super().__init__(f"Retry budget exhausted for '{name}'")
        self.name = name


class RetryBudget:
    """Sliding-window retry budget capping retries as a fraction of total calls."""

    def __init__(
        self,
        name: str,
        *,
        window_seconds: float = 60.0,
        max_retry_ratio: float = 0.2,
        min_retries_per_window: int = 3,
        monotonic_fn: Callable[[], float] | None = None,
    ) -> None:
        self.name = name
        self.window_seconds = window_seconds
        self.max_retry_ratio = max_retry_ratio
        self.min_retries_per_window = min_retries_per_window
        self._now = monotonic_fn or time.monotonic
        self._lock = threading.Lock()
        self._calls: deque[float] = deque()
        self._retries: deque[float] = deque()

    def _prune(self, now: float) -> None:
        cutoff = now - self.window_seconds
        while self._calls and self._calls[0] < cutoff:
            self._calls.popleft()
        while self._retries and self._retries[0] < cutoff:
            self._retries.popleft()

    def record_call(self) -> None:
        now = self._now()
        with self._lock:
            self._prune(now)
            self._calls.append(now)

    def can_retry(self) -> bool:
        now = self._now()
        with self._lock:
            self._prune(now)
            if len(self._retries) < self.min_retries_per_window:
                return True
            allowed = int(len(self._calls) * self.max_retry_ratio)
            return len(self._retries) < allowed

    def record_retry(self) -> bool:
        now = self._now()
        with self._lock:
            self._prune(now)
            if len(self._retries) >= self.min_retries_per_window:
                allowed = int(len(self._calls) * self.max_retry_ratio)
                if len(self._retries) >= allowed:
                    return False
            self._retries.append(now)
            return True

    def status(self) -> dict[str, Any]:
        now = self._now()
        with self._lock:
            self._prune(now)
            return {
                "name": self.name,
                "calls_in_window": len(self._calls),
                "retries_in_window": len(self._retries),
                "max_retry_ratio": self.max_retry_ratio,
                "min_retries_per_window": self.min_retries_per_window,
            }
