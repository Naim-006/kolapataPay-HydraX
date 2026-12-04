"""Clock adapter implementations (SystemClock and deterministic TestClock)."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone


class SystemClock:
    def now_utc(self) -> datetime:
        return datetime.now(timezone.utc)


class TestClock:
    __test__ = False

    def __init__(self, initial: datetime | None = None) -> None:
        self._now = (initial or datetime(2026, 12, 2, 20, 5, 0, tzinfo=timezone.utc)).astimezone(timezone.utc)

    def now_utc(self) -> datetime:
        return self._now

    def advance(self, seconds: int = 0, minutes: int = 0) -> datetime:
        self._now = self._now + timedelta(seconds=seconds, minutes=minutes)
        return self._now
