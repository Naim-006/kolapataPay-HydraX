"""CQRS Event Sourcing replay engine reconstructing incident state from domain_events."""
from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime
from typing import Any

from backend.domain.models import DomainEvent, IncidentStatus, ReviewStatus


@dataclass(frozen=True)
class ReplayedIncidentState:
    status: IncidentStatus
    review_status: ReviewStatus
    cause_removed: bool
    symptom_resolved: bool
    budget_consumed_pct: float
    reopen_count: int
    last_event_at: datetime | None
    closure_history: list[dict[str, Any]]


def replay_incident_events(events: list[DomainEvent]) -> ReplayedIncidentState:
    """Deterministically reconstruct incident projection from append-only domain_events."""
    status = IncidentStatus.DETECTED
    review_status = ReviewStatus.NONE
    cause_removed = False
    symptom_resolved = False
    budget_consumed_pct = 0.0
    reopen_count = 0
    last_event_at: datetime | None = None
    closure_history: list[dict[str, Any]] = []

    for ev in sorted(events, key=lambda e: e.sequence_no):
        last_event_at = ev.occurred_at
        payload = ev.payload
        to_status = payload.get("to_status")
        if to_status:
            status = IncidentStatus(str(to_status))
        if ev.event_type == "review_status_changed" and "review_status" in payload:
            review_status = ReviewStatus(str(payload["review_status"]))
        if ev.event_type == "verification_recorded":
            cause_removed = bool(payload.get("cause_removed", cause_removed))
            symptom_resolved = bool(payload.get("symptom_resolved", symptom_resolved))
        if ev.event_type == "incident_closed":
            budget_consumed_pct = float(payload.get("budget_consumed_pct", budget_consumed_pct))
            closure_history.append(
                {
                    "closed_by": ev.actor,
                    "role": ev.actor_role,
                    "closed_at": ev.occurred_at.isoformat(),
                    "budget_consumed_pct": budget_consumed_pct,
                }
            )
        if ev.event_type == "incident_reopened":
            reopen_count += 1
            cause_removed = False
            symptom_resolved = False

    return ReplayedIncidentState(
        status=status,
        review_status=review_status,
        cause_removed=cause_removed,
        symptom_resolved=symptom_resolved,
        budget_consumed_pct=budget_consumed_pct,
        reopen_count=reopen_count,
        last_event_at=last_event_at,
        closure_history=closure_history,
    )
