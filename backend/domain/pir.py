"""Pure-stdlib Post-Incident Review (PIR) generator from Event Sourcing stream (R14)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any

from backend.domain.models import DomainEvent, format_bst


@dataclass(frozen=True)
class PostIncidentReviewDocument:
    summary: str
    timeline: list[dict[str, Any]]
    root_cause: dict[str, Any]
    impact: dict[str, Any]
    lessons_learned: list[str]
    calibration_snapshot: dict[str, Any]


def build_post_incident_review(
    *,
    incident_key: str,
    title: str,
    service: str,
    severity: str,
    budget_consumed_pct: float,
    blast_radius: dict[str, Any],
    attribution: dict[str, Any] | None,
    events: list[DomainEvent],
    corrections_count: int = 0,
) -> PostIncidentReviewDocument:
    """Draft a factual PIR directly from persisted domain_events and attribution records."""
    timeline = [
        {
            "seq": ev.sequence_no,
            "event_type": ev.event_type,
            "actor": ev.actor,
            "role": ev.actor_role,
            "timestamp_utc": ev.occurred_at.isoformat(),
            "timestamp_bst": format_bst(ev.occurred_at),
            "detail": ev.payload,
        }
        for ev in sorted(events, key=lambda e: e.sequence_no)
    ]

    rc = attribution or {"summary": "Unattributed / pending operator determination"}
    lessons = [
        f"Recorded {len(timeline)} immutable audit events for {incident_key} ({service}).",
        f"User-visible budget consumed: {budget_consumed_pct:.4f}%.",
    ]
    if corrections_count > 0:
        lessons.append(f"Incorporated {corrections_count} operator correction(s) into learning memory.")
    if attribution and attribution.get("object_name"):
        lessons.append(
            f"Verify pre-merge policy guard on {attribution.get('object_kind')}/{attribution.get('object_name')} ({attribution.get('field')})."
        )

    return PostIncidentReviewDocument(
        summary=f"[{severity}] {incident_key}: {title} on {service} (budget consumed: {budget_consumed_pct:.4f}%).",
        timeline=timeline,
        root_cause=rc,
        impact={"severity": severity, "budget_consumed_pct": budget_consumed_pct, "blast_radius": blast_radius},
        lessons_learned=lessons,
        calibration_snapshot={"operator_corrections_recorded": corrections_count},
    )
