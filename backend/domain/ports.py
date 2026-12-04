"""Hexagonal Architecture Ports (Driving and Driven Protocols).

Pure Python stdlib + backend.domain.models only.
"""
from __future__ import annotations

from datetime import datetime
from typing import Any, Protocol
from uuid import UUID

from backend.domain.models import (
    ChangeEventRecord,
    DomainEvent,
    LogLine,
    MetricSeries,
    TraceSpan,
)


class Clock(Protocol):
    """Abstraction over wall-clock time for deterministic testing."""

    def now_utc(self) -> datetime: ...


class MetricsQuery(Protocol):
    """Driven port for querying metric series (Fixture or Prometheus)."""

    def query_range(
        self,
        query: str,
        start: datetime,
        end: datetime,
        step_seconds: int = 60,
    ) -> list[MetricSeries]: ...

    def health(self) -> tuple[bool, str]: ...


class LogQuery(Protocol):
    """Driven port for querying logs (Fixture or Loki)."""

    def query_logs(
        self,
        query: str,
        start: datetime,
        end: datetime,
        limit: int = 200,
    ) -> list[LogLine]: ...

    def health(self) -> tuple[bool, str]: ...


class TraceQuery(Protocol):
    """Driven port for querying trace spans (Fixture or Tempo)."""

    def query_traces(
        self,
        query: str,
        start: datetime,
        end: datetime,
        limit: int = 100,
    ) -> list[TraceSpan]: ...

    def get_trace(self, trace_id: str) -> list[TraceSpan]: ...

    def health(self) -> tuple[bool, str]: ...


class ChangeEventPort(Protocol):
    """Driven port for querying change events across Git, GitOps, K8s audit, and feature flags."""

    def list_changes(
        self,
        start: datetime | None = None,
        end: datetime | None = None,
        object_name: str | None = None,
    ) -> tuple[list[ChangeEventRecord], list[str]]: ...


class RemediationPort(Protocol):
    """Driven port for executing or simulating remediation actions (Simulated or GitOps Saga)."""

    def execute_action(
        self,
        action_type: str,
        target: str,
        parameters: dict[str, Any],
        dry_run: bool,
        idempotency_key: str,
    ) -> dict[str, Any]: ...

    def undo_action(
        self,
        action_type: str,
        target: str,
        parameters: dict[str, Any],
        idempotency_key: str,
    ) -> dict[str, Any]: ...


class ReasoningPort(Protocol):
    """Driven port for AI/rule-based reasoning (LLM, deterministic Rules, or Fault replay)."""

    @property
    def adapter_name(self) -> str: ...

    def propose_step(self, context: dict[str, Any]) -> dict[str, Any]: ...

    def health(self) -> tuple[bool, str]: ...


class NotificationPort(Protocol):
    """Driven port for delivering operator alerts and notifications."""

    def send(self, channel: str, title: str, payload: dict[str, Any]) -> None: ...


class AuditStore(Protocol):
    """Driven port for append-only event sourcing, projections, idempotency, and outbox."""

    def append_event(self, event: DomainEvent) -> DomainEvent: ...

    def list_events(self, stream_id: UUID) -> list[DomainEvent]: ...


class IncidentCommand(Protocol):
    """Driving port exposing core incident lifecycle commands."""

    def trigger_scenario(self, scenario_id: str, variant: str | None = None, corrected: bool = True) -> dict[str, Any]: ...

    def get_incident(self, incident_id: UUID) -> dict[str, Any]: ...

    def list_incidents(self, status: str | None = None, severity: str | None = None, service: str | None = None) -> list[dict[str, Any]]: ...
