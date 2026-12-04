"""Bulkhead concurrency limiter for isolating outbound adapter calls."""
from __future__ import annotations

import threading
from contextlib import contextmanager
from typing import Any, Callable, Iterator, TypeVar

T = TypeVar("T")


class BulkheadFullError(RuntimeError):
    """Raised when the bulkhead has no available concurrency slots."""

    def __init__(self, name: str, max_concurrent: int) -> None:
        super().__init__(f"Bulkhead '{name}' is full (max_concurrent={max_concurrent})")
        self.name = name
        self.max_concurrent = max_concurrent


class Bulkhead:
    """Bounded-concurrency semaphore isolating outbound dependencies."""

    def __init__(self, name: str, max_concurrent: int = 4, acquire_timeout_seconds: float = 0.25) -> None:
        if max_concurrent < 1:
            raise ValueError("max_concurrent must be >= 1")
        self.name = name
        self.max_concurrent = max_concurrent
        self.acquire_timeout_seconds = acquire_timeout_seconds
        self._sem = threading.BoundedSemaphore(max_concurrent)
        self._lock = threading.Lock()
        self._active = 0
        self._rejected = 0

    @contextmanager
    def enter(self) -> Iterator[None]:
        acquired = self._sem.acquire(timeout=self.acquire_timeout_seconds)
        if not acquired:
            with self._lock:
                self._rejected += 1
            raise BulkheadFullError(self.name, self.max_concurrent)
        with self._lock:
            self._active += 1
        try:
            yield
        finally:
            with self._lock:
                self._active -= 1
            self._sem.release()

    def execute(self, fn: Callable[..., T], *args: Any, **kwargs: Any) -> T:
        with self.enter():
            return fn(*args, **kwargs)

    def status(self) -> dict[str, Any]:
        with self._lock:
            return {
                "name": self.name,
                "max_concurrent": self.max_concurrent,
                "active": self._active,
                "rejected": self._rejected,
            }
