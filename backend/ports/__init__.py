"""Hexagonal Ports facade for application and adapter modules.

Canonical Protocol definitions remain in pure stdlib inside backend.domain.ports
so domain boundaries remain inviolate (enforced by tests/test_architecture.py).
"""
from __future__ import annotations

from backend.domain.ports import (
    AuditStore,
    ChangeEventPort,
    Clock,
    IncidentCommand,
    LogQuery,
    MetricsQuery,
    NotificationPort,
    ReasoningPort,
    RemediationPort,
    TraceQuery,
)

__all__ = [
    "AuditStore",
    "ChangeEventPort",
    "Clock",
    "IncidentCommand",
    "LogQuery",
    "MetricsQuery",
    "NotificationPort",
    "ReasoningPort",
    "RemediationPort",
    "TraceQuery",
]
