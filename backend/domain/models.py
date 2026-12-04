"""Core domain models, value objects, errors, and timezone utilities.

Strictly pure Python standard library only.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from enum import Enum
from typing import Any
from uuid import UUID, uuid4

BST_TZ = timezone(timedelta(hours=6), name="Asia/Dhaka")


def ensure_utc(dt: datetime | str) -> datetime:
    """Parse an offset-aware ISO 8601 timestamp or datetime and normalize to UTC.

    Never silently discards timezone information: naive datetimes raise ValueError.
    """
    if isinstance(dt, str):
        parsed = datetime.fromisoformat(dt)
    else:
        parsed = dt
    if parsed.tzinfo is None or parsed.utcoffset() is None:
        raise ValueError(f"Timestamp must be offset-aware ISO 8601, got naive: {dt!r}")
    return parsed.astimezone(timezone.utc)


def format_bst(dt: datetime | str) -> str:
    """Format a UTC or offset-aware timestamp in Bangladesh Standard Time (+06:00)."""
    utc_dt = ensure_utc(dt)
    return utc_dt.astimezone(BST_TZ).isoformat()


class Role(str, Enum):
    SRE_ON_CALL = "SRE On-Call"
    PLATFORM_ENGINEER = "Platform Engineer (Mesh/GitOps)"
    SERVICE_OWNER = "Service Owner"
    ENGINEERING_MANAGER = "Engineering Manager"


class IncidentStatus(str, Enum):
    DETECTED = "DETECTED"
    ATTRIBUTING = "ATTRIBUTING"
    ATTRIBUTED = "ATTRIBUTED"
    NEEDS_REVIEW = "NEEDS_REVIEW"
    PLANNING = "PLANNING"
    AWAITING_APPROVAL = "AWAITING_APPROVAL"
    EXECUTING = "EXECUTING"
    VERIFYING = "VERIFYING"
    RESOLVED = "RESOLVED"
    ESCALATED = "ESCALATED"


class ReviewStatus(str, Enum):
    NONE = "NONE"
    PENDING_CONFIRMATION = "PENDING_CONFIRMATION"
    CONFIRMED = "CONFIRMED"
    CORRECTED = "CORRECTED"
    DECLINED = "DECLINED"
    HUMAN_TAKEOVER = "HUMAN_TAKEOVER"


class Severity(str, Enum):
    SEV_1 = "SEV-1"
    SEV_2 = "SEV-2"
    SEV_3 = "SEV-3"
    UNATTRIBUTED = "UNATTRIBUTED"


class AutonomyLevel(str, Enum):
    L0 = "L0"  # Observe (kill switch default)
    L1 = "L1"  # Suggest
    L2 = "L2"  # Act with approval
    L3 = "L3"  # Act within strict guardrails


class DomainError(Exception):
    """Base domain error mapped cleanly at API boundaries."""

    def __init__(self, code: str, message: str, detail: str = "", status_code: int = 400) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.detail = detail
        self.status_code = status_code


class ValidationDomainError(DomainError):
    def __init__(self, message: str, detail: str = "") -> None:
        super().__init__("VALIDATION_ERROR", message, detail, status_code=422)


class NotFoundDomainError(DomainError):
    def __init__(self, entity: str, identifier: str) -> None:
        super().__init__(
            "NOT_FOUND",
            f"{entity} '{identifier}' was not found.",
            "Verify the identifier; unknown IDs are never substituted.",
            status_code=404,
        )


class ForbiddenDomainError(DomainError):
    def __init__(self, message: str, detail: str = "") -> None:
        super().__init__("FORBIDDEN", message, detail, status_code=403)


class ConflictDomainError(DomainError):
    def __init__(self, code: str, message: str, detail: str = "") -> None:
        super().__init__(code, message, detail, status_code=409)


@dataclass(frozen=True)
class ServiceInfo:
    id: str
    owner: str
    edge_path: bool
    measured_at: str
    objective: float = 0.999
    window_days: int = 30


@dataclass(frozen=True)
class RequestObservation:
    id: str
    timestamp: datetime
    route: str
    service: str
    outcome: str
    attempt_number: int = 1
    is_canary: bool = False
    mesh_rejected: bool = False
    latency_ms: float = 0.0
    merchant_id: str | None = None
    response_code: int | None = None
    response_flags: str | None = None


@dataclass(frozen=True)
class MetricSeries:
    id: str
    name: str
    labels: dict[str, str]
    window_start: datetime
    window_end: datetime
    value: float | None = None
    values: list[float | None] = field(default_factory=list)
    series_type: str = "counter"


@dataclass(frozen=True)
class LogLine:
    id: str
    timestamp: datetime
    service: str
    level: str
    message: str
    trace_id: str | None = None
    response_flags: str | None = None
    upstream_cluster: str | None = None
    request_id: str | None = None
    reporter: str | None = None


@dataclass(frozen=True)
class TraceSpan:
    id: str
    trace_id: str
    span_id: str
    parent_span_id: str | None
    service: str
    span_kind: str
    status_code: str
    attributes: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class ChangeEventRecord:
    id: str
    source: str  # git | gitops | k8s_audit | feature_flag
    object_kind: str
    object_name: str
    field: str
    previous_value: str | None
    current_value: str | None
    commit_sha: str | None
    author: str
    merged_by: str | None
    service_account: str | None
    committed_at: datetime
    merged_at: datetime | None = None
    synced_at: datetime | None = None
    message: str = ""
    is_emergency: bool = False
    change_record_id: str | None = None
    signed: bool | None = None
    raw_payload: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class SafetyGuardVerdict:
    guard_name: str
    passed: bool
    reason: str
    details: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class DomainEvent:
    stream_type: str
    stream_id: UUID
    event_type: str
    actor: str
    actor_role: str
    payload: dict[str, Any]
    occurred_at: datetime
    id: UUID = field(default_factory=uuid4)
    sequence_no: int = 0
