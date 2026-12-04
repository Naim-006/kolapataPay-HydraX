"""Section 9 strict 10-state Incident Lifecycle state machine.

Pure Python stdlib + backend.domain.models only.
"""
from __future__ import annotations

from backend.domain.models import ConflictDomainError, IncidentStatus

ALLOWED_TRANSITIONS: dict[IncidentStatus, frozenset[IncidentStatus]] = {
    IncidentStatus.DETECTED: frozenset({IncidentStatus.ATTRIBUTING, IncidentStatus.ESCALATED}),
    IncidentStatus.ATTRIBUTING: frozenset(
        {IncidentStatus.ATTRIBUTED, IncidentStatus.NEEDS_REVIEW, IncidentStatus.ESCALATED}
    ),
    IncidentStatus.NEEDS_REVIEW: frozenset(
        {
            IncidentStatus.ATTRIBUTING,
            IncidentStatus.ATTRIBUTED,
            IncidentStatus.PLANNING,
            IncidentStatus.ESCALATED,
        }
    ),
    IncidentStatus.ATTRIBUTED: frozenset(
        {IncidentStatus.PLANNING, IncidentStatus.NEEDS_REVIEW, IncidentStatus.ESCALATED}
    ),
    IncidentStatus.PLANNING: frozenset(
        {IncidentStatus.AWAITING_APPROVAL, IncidentStatus.EXECUTING, IncidentStatus.ESCALATED}
    ),
    IncidentStatus.AWAITING_APPROVAL: frozenset(
        {IncidentStatus.EXECUTING, IncidentStatus.PLANNING, IncidentStatus.ESCALATED}
    ),
    IncidentStatus.EXECUTING: frozenset({IncidentStatus.VERIFYING, IncidentStatus.ESCALATED}),
    IncidentStatus.VERIFYING: frozenset(
        {IncidentStatus.RESOLVED, IncidentStatus.PLANNING, IncidentStatus.ESCALATED}
    ),
    IncidentStatus.ESCALATED: frozenset(
        {IncidentStatus.PLANNING, IncidentStatus.ATTRIBUTING, IncidentStatus.RESOLVED}
    ),
    IncidentStatus.RESOLVED: frozenset({IncidentStatus.ATTRIBUTING}),
}


def can_transition(current: IncidentStatus, target: IncidentStatus) -> bool:
    return target in ALLOWED_TRANSITIONS.get(current, frozenset())


def validate_transition(
    current: IncidentStatus,
    target: IncidentStatus,
    *,
    cause_removed: bool = False,
    symptom_resolved: bool = False,
) -> IncidentStatus:
    """Enforce Section 9 transition rules and verified human-only closure gate."""
    if not can_transition(current, target):
        raise ConflictDomainError(
            "INVALID_STATE_TRANSITION",
            f"Cannot transition incident from {current.value} to {target.value}.",
            f"Current status '{current.value}' is retained.",
        )
    if target == IncidentStatus.RESOLVED and not (cause_removed and symptom_resolved):
        raise ConflictDomainError(
            "VERIFICATION_REQUIRED",
            "Incident cannot be closed without verified recovery.",
            "Both cause_removed and symptom_resolved must be verified true before closure.",
        )
    return target
