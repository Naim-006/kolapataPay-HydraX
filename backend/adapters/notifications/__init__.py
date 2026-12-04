"""Structured logging notification adapter (implements NotificationPort)."""
from __future__ import annotations

import logging
from typing import Any

logger = logging.getLogger("chabagan.notifications")


class LogNotificationAdapter:
    """Delivers incident and alert notifications cleanly to structured platform logs."""

    def __init__(self) -> None:
        self.sent_history: list[dict[str, Any]] = []

    def send(self, channel: str, title: str, payload: dict[str, Any]) -> None:
        record = {"channel": channel, "title": title, "payload": payload}
        self.sent_history.append(record)
        logger.info("[%s] %s | %s", channel, title, payload)
