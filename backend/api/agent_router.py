"""FastAPI router for Bounded Agent Runs, Trajectories, Kill Switch, Autonomy & Budgets."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from backend.adapters.changes import create_change_event_adapter
from backend.adapters.persistence.orm import (
    AgentRunRow,
    AgentTrajectoryStepRow,
    DomainEventRow,
    IncidentRow,
)
from backend.adapters.persistence.store import PostgresAuditStore
from backend.adapters.reasoning import create_reasoning_adapter
from backend.adapters.telemetry import create_telemetry_adapters
from backend.agent.loop import AgentBudgetConfig, AgentRunRequest, BoundedAgentLoop
from backend.agent.tool_registry import ToolExecutionContext
from backend.application.fixture_loader import resolve_fixture_path
from backend.auth.dependencies import AuthenticatedUser, get_db, require_perm
from backend.config import get_settings
from backend.domain.models import DomainEvent, NotFoundDomainError, format_bst

router = APIRouter(tags=["agent"])


class _AgentRuntimePolicyState:
    """In-process runtime policy & trajectory fallback when running without live DB rows."""

    def __init__(self) -> None:
        self.kill_switch_active: bool = False
        self.autonomy_by_incident: dict[str, str] = {}
        self.default_autonomy: str = "L1"
        self.budgets: AgentBudgetConfig = AgentBudgetConfig()
        self.trajectories: dict[str, list[dict[str, Any]]] = {}


_POLICY_STREAM_ID = UUID("00000000-0000-0000-0000-000000000001")


def _hydrate_policy_from_db(session: Session, policy: _AgentRuntimePolicyState) -> None:
    """Replay persisted platform_policy events from PostgreSQL so policy survives restarts."""
    try:
        rows = session.scalars(
            select(DomainEventRow)
            .where(
                DomainEventRow.stream_type == "platform_policy",
                DomainEventRow.stream_id == _POLICY_STREAM_ID,
            )
            .order_by(DomainEventRow.sequence_no.asc())
        ).all()
        for row in rows:
            p = row.payload or {}
            if row.event_type == "kill_switch_updated":
                policy.kill_switch_active = bool(p.get("active", False))
            elif row.event_type == "default_autonomy_updated" and p.get("autonomy_level"):
                policy.default_autonomy = str(p["autonomy_level"])
            elif row.event_type == "budgets_updated":
                policy.budgets = AgentBudgetConfig(
                    max_agent_steps=int(p.get("max_agent_steps", policy.budgets.max_agent_steps)),
                    max_tool_calls=int(p.get("max_tool_calls", policy.budgets.max_tool_calls)),
                    max_tokens=int(p.get("max_tokens", policy.budgets.max_tokens)),
                    max_wall_clock_seconds=int(
                        p.get("max_wall_clock_seconds", policy.budgets.max_wall_clock_seconds)
                    ),
                    max_identical_plans=int(
                        p.get("max_identical_plans", policy.budgets.max_identical_plans)
                    ),
                    max_actions_per_hour=int(
                        p.get("max_actions_per_hour", policy.budgets.max_actions_per_hour)
                    ),
                )
    except SQLAlchemyError:
        session.rollback()


def _persist_policy_event(
    request: Request,
    session: Session,
    event_type: str,
    user: AuthenticatedUser,
    payload: dict[str, Any],
) -> None:
    try:
        store = PostgresAuditStore(request.app.state.session_factory)
        store.append_event_in_session(
            session,
            DomainEvent(
                stream_type="platform_policy",
                stream_id=_POLICY_STREAM_ID,
                event_type=event_type,
                actor=user.email,
                actor_role=user.role.value,
                payload=payload,
                occurred_at=datetime.now(timezone.utc),
            ),
            emit_outbox=False,
        )
        session.commit()
    except SQLAlchemyError:
        session.rollback()


def _get_policy_state(request: Request) -> _AgentRuntimePolicyState:
    state = getattr(request.app.state, "agent_policy_state", None)
    if state is None:
        state = _AgentRuntimePolicyState()
        request.app.state.agent_policy_state = state
    return state


class AgentRunBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reasoning_mode: Literal["rules", "llm", "fault"] | None = None
    service: str = "payments-api"
    fixture_path: str | None = None
    fault_id: str | None = None


class KillSwitchBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    active: bool = True
    reason: str = Field(default="Operator activated global kill switch", min_length=3, max_length=256)


class AutonomyUpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    incident_id: str | None = None
    autonomy_level: Literal["L0", "L1", "L2", "L3"]


class BudgetsUpdateBody(BaseModel):
    model_config = ConfigDict(extra="forbid")

    max_agent_steps: int = Field(default=12, ge=1, le=50)
    max_tool_calls: int = Field(default=30, ge=1, le=100)
    max_tokens: int = Field(default=60000, ge=1000, le=500000)
    max_wall_clock_seconds: int = Field(default=300, ge=10, le=3600)
    max_identical_plans: int = Field(default=2, ge=1, le=10)
    max_actions_per_hour: int = Field(default=3, ge=1, le=20)


@router.post("/incidents/{incident_id}/agent/run")
def run_agent_for_incident(
    incident_id: str,
    body: AgentRunBody,
    request: Request,
    user: AuthenticatedUser = Depends(require_perm("agent:run")),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    try:
        parsed_id = UUID(incident_id)
    except ValueError as exc:
        raise NotFoundDomainError("Incident", incident_id) from exc

    settings = getattr(request.app.state, "settings", None) or get_settings()
    policy = _get_policy_state(request)
    _hydrate_policy_from_db(session, policy)

    db_incident: IncidentRow | None = None
    try:
        db_incident = session.get(IncidentRow, parsed_id)
    except SQLAlchemyError:
        session.rollback()

    autonomy = "L0" if policy.kill_switch_active else (
        db_incident.autonomy_level if db_incident is not None
        else policy.autonomy_by_incident.get(str(parsed_id), policy.default_autonomy)
    )

    fix_path = Path(body.fixture_path) if body.fixture_path else None
    if fix_path is None and db_incident is not None and db_incident.scenario_ref:
        ref = db_incident.scenario_ref.strip()
        try:
            if ref.lower().startswith("variant-"):
                fix_path = resolve_fixture_path(settings.fixtures_dir, "", variant=ref)
            else:
                fix_path = resolve_fixture_path(settings.fixtures_dir, ref, corrected=True)
        except NotFoundDomainError:
            fix_path = None

    resolved_service = (
        db_incident.service
        if db_incident is not None and "service" not in body.model_fields_set
        else body.service
    )

    metrics, logs, traces = create_telemetry_adapters(settings, fixture_path=fix_path)
    changes = create_change_event_adapter(settings, fixture_path=fix_path)
    reasoning = create_reasoning_adapter(settings, mode=body.reasoning_mode, fault_id=body.fault_id)

    req = AgentRunRequest(
        incident_id=parsed_id,
        actor=user.email,
        actor_role=user.role.value,
        autonomy_level=autonomy,
        kill_switch_active=policy.kill_switch_active,
        budgets=policy.budgets,
    )
    ctx = ToolExecutionContext(
        metrics=metrics,
        logs=logs,
        traces=traces,
        changes=changes,
        autonomy_level=autonomy,
    )
    loop = BoundedAgentLoop(reasoning)
    summary = loop.run(req, ctx, service=resolved_service, incident_key=str(parsed_id), fault_id=body.fault_id)
    policy.trajectories[str(parsed_id)] = summary.trajectory

    now = datetime.now(timezone.utc)
    if db_incident is not None:
        try:
            total_tokens = sum(int(step.get("tokens", 0)) for step in summary.trajectory)
            tool_calls = sum(1 for step in summary.trajectory if step.get("tool"))
            run_row = AgentRunRow(
                id=summary.run_id,
                incident_id=db_incident.id,
                adapter_name=summary.adapter_name,
                autonomy_level=autonomy,
                status=summary.status,
                total_steps=summary.total_steps,
                total_tool_calls=tool_calls,
                total_tokens=total_tokens,
                halt_reason=summary.halt_reason,
                started_at=now,
                finished_at=datetime.now(timezone.utc),
            )
            session.add(run_row)
            for idx, step in enumerate(summary.trajectory):
                session.add(
                    AgentTrajectoryStepRow(
                        run_id=summary.run_id,
                        step_index=int(step.get("step_index", idx)),
                        phase=str(step.get("phase", "OBSERVE")),
                        input_digest=str(step.get("input_digest", "")),
                        reasoning_summary=str(step.get("reasoning_summary", "")),
                        tool_name=step.get("tool"),
                        tool_args=dict(step.get("args") or {}),
                        tool_result=dict(step.get("result") or {}),
                        guardrail_verdicts=list(step.get("guardrail_verdicts") or []),
                        duration_ms=int(step.get("duration_ms", 0)),
                        tokens=int(step.get("tokens", 0)),
                        created_at=now,
                    )
                )
            store = PostgresAuditStore(request.app.state.session_factory)
            store.append_event_in_session(
                session,
                DomainEvent(
                    stream_type="incident",
                    stream_id=db_incident.id,
                    event_type="agent_run_completed",
                    actor=user.email,
                    actor_role=user.role.value,
                    payload={
                        "run_id": str(summary.run_id),
                        "adapter_name": summary.adapter_name,
                        "status": summary.status,
                        "total_steps": summary.total_steps,
                        "halt_reason": summary.halt_reason,
                    },
                    occurred_at=now,
                ),
                emit_outbox=False,
            )
            session.commit()
        except SQLAlchemyError:
            session.rollback()

    return {
        "run_id": str(summary.run_id),
        "incident_id": str(summary.incident_id),
        "adapter_name": summary.adapter_name,
        "status": summary.status,
        "effective_autonomy": autonomy,
        "total_steps": summary.total_steps,
        "halt_reason": summary.halt_reason,
        "degraded_mode": summary.degraded_mode,
        "tainted_inputs": summary.tainted_inputs,
        "proposal": summary.proposal,
        "trajectory": summary.trajectory,
        "recorded_at_bst": format_bst(now),
    }


@router.get("/incidents/{incident_id}/trajectory")
def get_incident_trajectory(
    incident_id: str,
    request: Request,
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    policy = _get_policy_state(request)
    try:
        parsed_id = UUID(incident_id)
        latest_run = session.scalar(
            select(AgentRunRow)
            .where(AgentRunRow.incident_id == parsed_id)
            .order_by(AgentRunRow.started_at.desc())
        )
        if latest_run is not None:
            rows = session.scalars(
                select(AgentTrajectoryStepRow)
                .where(AgentTrajectoryStepRow.run_id == latest_run.id)
                .order_by(AgentTrajectoryStepRow.step_index.asc())
            ).all()
            db_steps = [
                {
                    "step_index": r.step_index,
                    "phase": r.phase,
                    "input_digest": r.input_digest,
                    "reasoning_summary": r.reasoning_summary,
                    "tool": r.tool_name,
                    "args": r.tool_args,
                    "result": r.tool_result,
                    "guardrail_verdicts": r.guardrail_verdicts,
                    "duration_ms": r.duration_ms,
                    "tokens": r.tokens,
                    "created_at_bst": format_bst(r.created_at),
                }
                for r in rows
            ]
            return {
                "incident_id": incident_id,
                "run_id": str(latest_run.id),
                "total_steps": len(db_steps),
                "steps": db_steps,
            }
    except (ValueError, SQLAlchemyError):
        session.rollback()

    steps = policy.trajectories.get(incident_id, [])
    return {
        "incident_id": incident_id,
        "total_steps": len(steps),
        "steps": steps,
    }


@router.get("/agent/policy")
def get_agent_policy(
    request: Request,
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    policy = _get_policy_state(request)
    _hydrate_policy_from_db(session, policy)
    return {
        "kill_switch_active": policy.kill_switch_active,
        "default_autonomy": policy.default_autonomy,
        "effective_autonomy": "L0" if policy.kill_switch_active else policy.default_autonomy,
        "budgets": {
            "max_agent_steps": policy.budgets.max_agent_steps,
            "max_tool_calls": policy.budgets.max_tool_calls,
            "max_tokens": policy.budgets.max_tokens,
            "max_wall_clock_seconds": policy.budgets.max_wall_clock_seconds,
            "max_identical_plans": policy.budgets.max_identical_plans,
            "max_actions_per_hour": policy.budgets.max_actions_per_hour,
        },
        "checked_at_bst": format_bst(datetime.now(timezone.utc)),
    }


@router.post("/agent/kill-switch")
def toggle_kill_switch(
    body: KillSwitchBody,
    request: Request,
    user: AuthenticatedUser = Depends(require_perm("agent:kill_switch")),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    policy = _get_policy_state(request)
    _hydrate_policy_from_db(session, policy)
    policy.kill_switch_active = body.active
    if body.active:
        for inc_id in list(policy.autonomy_by_incident.keys()):
            policy.autonomy_by_incident[inc_id] = "L0"
        try:
            session.execute(
                update(IncidentRow)
                .where(IncidentRow.status != "RESOLVED")
                .values(autonomy_level="L0")
            )
            session.commit()
        except SQLAlchemyError:
            session.rollback()
    _persist_policy_event(
        request,
        session,
        "kill_switch_updated",
        user,
        {"active": body.active, "reason": body.reason},
    )

    return {
        "kill_switch_active": policy.kill_switch_active,
        "effective_default_autonomy": "L0" if policy.kill_switch_active else policy.default_autonomy,
        "activated_by": user.email,
        "reason": body.reason,
        "updated_at_bst": format_bst(datetime.now(timezone.utc)),
    }


@router.put("/agent/autonomy")
def update_autonomy(
    body: AutonomyUpdateBody,
    request: Request,
    user: AuthenticatedUser = Depends(require_perm("agent:autonomy_manage")),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    policy = _get_policy_state(request)
    _hydrate_policy_from_db(session, policy)
    if body.incident_id:
        policy.autonomy_by_incident[body.incident_id] = body.autonomy_level
        try:
            inc_uuid = UUID(body.incident_id)
            inc = session.get(IncidentRow, inc_uuid)
            if inc is not None:
                inc.autonomy_level = body.autonomy_level
                session.commit()
        except (ValueError, SQLAlchemyError):
            session.rollback()
    else:
        policy.default_autonomy = body.autonomy_level
        _persist_policy_event(
            request,
            session,
            "default_autonomy_updated",
            user,
            {"autonomy_level": body.autonomy_level},
        )
    return {
        "incident_id": body.incident_id,
        "autonomy_level": body.autonomy_level,
        "kill_switch_active": policy.kill_switch_active,
        "updated_at_bst": format_bst(datetime.now(timezone.utc)),
    }


@router.put("/policy/budgets")
def update_budgets(
    body: BudgetsUpdateBody,
    request: Request,
    user: AuthenticatedUser = Depends(require_perm("agent:autonomy_manage")),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    policy = _get_policy_state(request)
    _hydrate_policy_from_db(session, policy)
    policy.budgets = AgentBudgetConfig(
        max_agent_steps=body.max_agent_steps,
        max_tool_calls=body.max_tool_calls,
        max_tokens=body.max_tokens,
        max_wall_clock_seconds=body.max_wall_clock_seconds,
        max_identical_plans=body.max_identical_plans,
        max_actions_per_hour=body.max_actions_per_hour,
    )
    _persist_policy_event(
        request,
        session,
        "budgets_updated",
        user,
        {
            "max_agent_steps": policy.budgets.max_agent_steps,
            "max_tool_calls": policy.budgets.max_tool_calls,
            "max_tokens": policy.budgets.max_tokens,
            "max_wall_clock_seconds": policy.budgets.max_wall_clock_seconds,
            "max_identical_plans": policy.budgets.max_identical_plans,
            "max_actions_per_hour": policy.budgets.max_actions_per_hour,
        },
    )
    return {
        "budgets": {
            "max_agent_steps": policy.budgets.max_agent_steps,
            "max_tool_calls": policy.budgets.max_tool_calls,
            "max_tokens": policy.budgets.max_tokens,
            "max_wall_clock_seconds": policy.budgets.max_wall_clock_seconds,
            "max_identical_plans": policy.budgets.max_identical_plans,
            "max_actions_per_hour": policy.budgets.max_actions_per_hour,
        },
        "updated_at_bst": format_bst(datetime.now(timezone.utc)),
    }
