"""Incident lifecycle, attribution, plans, approvals, idempotent actions, verification & closure."""
from __future__ import annotations

from typing import Any
import uuid

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.adapters.persistence.orm import (
    DomainEventRow,
    RemediationActionRow,
    RemediationPlanRow,
)
from backend.api.deps import get_audit_store, get_incident_service
from backend.application.service import IncidentCommandService
from backend.auth.dependencies import AuthenticatedUser, get_db, require_perm
from backend.auth.rbac import require_permission
from backend.domain.models import (
    AutonomyLevel,
    IncidentStatus,
    NotFoundDomainError,
    ReviewStatus,
    Severity,
    format_bst,
)

router = APIRouter(tags=["incidents"])


class PatchIncidentRequest(BaseModel):
    severity: Severity | None = None
    status: IncidentStatus | None = None
    autonomy_level: AutonomyLevel | None = None
    reason: str = Field(min_length=1, max_length=500)


class AttributionDecisionRequest(BaseModel):
    action: str = Field(pattern="^(confirm|correct|decline)$")
    reason: str = Field(min_length=1, max_length=500)
    corrected_claim: dict[str, Any] | None = None


class CreatePlanRequest(BaseModel):
    ladder_step: str = Field(min_length=1, max_length=64)
    action_type: str = Field(min_length=1, max_length=64)
    target: str = Field(min_length=1, max_length=256)
    parameters: dict[str, Any] = Field(default_factory=dict)
    idempotency_key: str = Field(min_length=3, max_length=128)


class ApprovalRequest(BaseModel):
    action_id: str | None = None
    decision: str = Field(pattern="^(approve|reject|escalate)$")
    reason: str = Field(min_length=1, max_length=500)


class ExecuteActionRequest(BaseModel):
    action_id: str | None = None
    idempotency_key: str = Field(min_length=3, max_length=128)
    dry_run: bool = False


class VerificationRequest(BaseModel):
    post_action_error_rate: float = Field(ge=0.0, le=1.0)
    post_action_retry_ratio: float = Field(default=0.0, ge=0.0, le=1.0)
    hold_elapsed_seconds: int = Field(default=120, ge=0)


class ClosureRequest(BaseModel):
    summary: str = Field(min_length=1, max_length=1000)
    budget_consumed_pct: float | None = Field(default=None, ge=0.0, le=100.0)


@router.get("/incidents")
def list_incidents(
    status: str | None = Query(default=None),
    severity: str | None = Query(default=None),
    service: str | None = Query(default=None),
    svc: IncidentCommandService = Depends(get_incident_service),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    items = svc.list_incidents(status=status, severity=severity, service=service)
    return {"count": len(items), "incidents": items}


@router.get("/incidents/{incident_id}")
def get_incident(
    incident_id: str,
    svc: IncidentCommandService = Depends(get_incident_service),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    return svc.get_incident_detail(incident_id)


@router.patch("/incidents/{incident_id}")
def patch_incident(
    incident_id: str,
    payload: PatchIncidentRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("incidents:read")),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    store = svc._store
    now_utc = svc._clock.now_utc()
    with session.begin():
        inc = store.resolve_incident_row(session, incident_id)
        if payload.severity is not None:
            require_permission(user.role, "attribution:confirm_or_correct")
            inc.severity = payload.severity.value
        if payload.autonomy_level is not None:
            require_permission(user.role, "agent:autonomy_manage")
            inc.autonomy_level = payload.autonomy_level.value
        if payload.status is not None:
            if payload.status == IncidentStatus.ATTRIBUTING and IncidentStatus(inc.status) == IncidentStatus.RESOLVED:
                require_permission(user.role, "incidents:verify_and_close")
                inc.cause_removed = False
                inc.symptom_resolved = False
                store.transition_incident(
                    session,
                    inc,
                    IncidentStatus.ATTRIBUTING,
                    event_type="incident_reopened",
                    actor=user.email,
                    actor_role=user.role.value,
                    payload={"reason": payload.reason},
                    occurred_at=now_utc,
                )
            else:
                store.transition_incident(
                    session,
                    inc,
                    payload.status,
                    event_type="incident_status_updated",
                    actor=user.email,
                    actor_role=user.role.value,
                    payload={"reason": payload.reason},
                    occurred_at=now_utc,
                    review_status=(
                        ReviewStatus.PENDING_CONFIRMATION
                        if payload.status == IncidentStatus.NEEDS_REVIEW
                        else None
                    ),
                )
    return svc.get_incident_detail(incident_id)


@router.post("/incidents/{incident_id}/attribution")
def decide_attribution(
    incident_id: str,
    payload: AttributionDecisionRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("attribution:confirm_or_correct")),
) -> dict[str, Any]:
    return svc.confirm_or_correct_attribution(
        incident_id,
        action=payload.action,
        actor=user.email,
        actor_role=user.role.value,
        reason=payload.reason,
        corrected_claim=payload.corrected_claim,
    )


@router.post("/incidents/{incident_id}/plans")
def create_plan(
    incident_id: str,
    payload: CreatePlanRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("plans:propose")),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    now_utc = svc._clock.now_utc()
    with session.begin():
        inc = svc._store.resolve_incident_row(session, incident_id)
        plan = RemediationPlanRow(
            incident_id=inc.id,
            ladder_step=payload.ladder_step,
            ladder_rank=1,
            safety_verdicts=[],
            blocked_by_guard=None,
            status="PROPOSED",
            created_at=now_utc,
        )
        session.add(plan)
        session.flush()
        action = RemediationActionRow(
            plan_id=plan.id,
            incident_id=inc.id,
            action_type=payload.action_type,
            target=payload.target,
            parameters=payload.parameters,
            idempotency_key=payload.idempotency_key,
            is_idempotent=payload.action_type in {"retry_with_backoff", "refresh", "circuit_break_single_route", "load_shed"},
            is_reversible=True,
            dry_run=False,
            approval_status="PENDING",
            execution_status="PENDING",
            saga_state={},
            result_payload={},
            created_at=now_utc,
        )
        session.add(action)
    return svc.get_incident_detail(incident_id)


@router.post("/incidents/{incident_id}/approvals")
def approve_action(
    incident_id: str,
    payload: ApprovalRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("actions:approve_standard")),
) -> dict[str, Any]:
    return svc.record_approval(
        incident_id,
        action_id=payload.action_id,
        decision=payload.decision,
        actor=user.email,
        actor_role=user.role.value,
        reason=payload.reason,
    )


@router.post("/incidents/{incident_id}/actions")
def execute_action(
    incident_id: str,
    payload: ExecuteActionRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("actions:execute")),
) -> JSONResponse:
    status_code, body = svc.execute_action(
        incident_id,
        action_id=payload.action_id,
        idempotency_key=payload.idempotency_key,
        dry_run=payload.dry_run,
        actor=user.email,
        actor_role=user.role.value,
    )
    return JSONResponse(status_code=status_code, content=body)


@router.post("/incidents/{incident_id}/verification")
def verify_recovery(
    incident_id: str,
    payload: VerificationRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("incidents:verify_and_close")),
) -> dict[str, Any]:
    return svc.record_verification(
        incident_id,
        post_action_error_rate=payload.post_action_error_rate,
        post_action_retry_ratio=payload.post_action_retry_ratio,
        hold_elapsed_seconds=payload.hold_elapsed_seconds,
        actor=user.email,
        actor_role=user.role.value,
    )


@router.post("/incidents/{incident_id}/closure")
def close_incident(
    incident_id: str,
    payload: ClosureRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("incidents:verify_and_close")),
) -> dict[str, Any]:
    return svc.close_incident(
        incident_id,
        actor=user.email,
        actor_role=user.role.value,
        summary=payload.summary,
        budget_consumed_pct=payload.budget_consumed_pct,
    )


@router.get("/history/{entity_id}")
def get_entity_history(
    entity_id: str,
    session: Session = Depends(get_db),
    store=Depends(get_audit_store),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    try:
        uid = uuid.UUID(entity_id)
    except ValueError:
        inc = store.resolve_incident_row(session, entity_id)
        uid = inc.id
    rows = session.scalars(
        select(DomainEventRow)
        .where(DomainEventRow.stream_id == uid)
        .order_by(DomainEventRow.sequence_no.asc())
    ).all()
    if not rows:
        raise NotFoundDomainError("HistoryStream", entity_id)
    return {
        "entity_id": str(uid),
        "events": [
            {
                "id": str(r.id),
                "sequence_no": r.sequence_no,
                "event_type": r.event_type,
                "actor": r.actor,
                "actor_role": r.actor_role,
                "payload": r.payload,
                "occurred_at_utc": r.occurred_at.isoformat(),
                "occurred_at_bst": format_bst(r.occurred_at),
            }
            for r in rows
        ],
    }
