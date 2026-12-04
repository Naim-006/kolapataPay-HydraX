"""FastAPI router for Bounded Agent Runs, Trajectories, Kill Switch, Autonomy & Budgets."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Literal
from uuid import UUID

from fastapi import APIRouter, Header, Request
from pydantic import BaseModel, ConfigDict, Field

from backend.adapters.changes import create_change_event_adapter
from backend.adapters.reasoning import create_reasoning_adapter
from backend.adapters.telemetry import create_telemetry_adapters
from backend.agent.loop import AgentBudgetConfig, AgentRunRequest, BoundedAgentLoop
from backend.agent.tool_registry import ToolExecutionContext
from backend.auth.rbac import require_permission
from backend.config import get_settings
from backend.domain.models import NotFoundDomainError, Role, format_bst

router = APIRouter(tags=["agent"])


class _AgentRuntimePolicyState:
    """In-process runtime policy & trajectory cache (backed by DB when available)."""

    def __init__(self) -> None:
        self.kill_switch_active: bool = False
        self.autonomy_by_incident: dict[str, str] = {}
        self.default_autonomy: str = "L1"
        self.budgets: AgentBudgetConfig = AgentBudgetConfig()
        self.trajectories: dict[str, list[dict[str, Any]]] = {}


def _get_policy_state(request: Request) -> _AgentRuntimePolicyState:
    state = getattr(request.app.state, "agent_policy_state", None)
    if state is None:
        state = _AgentRuntimePolicyState()
        request.app.state.agent_policy_state = state
    return state


def _resolve_role(x_demo_role: str | None) -> Role:
    if not x_demo_role:
        return Role.SRE_ON_CALL
    for r in Role:
        if r.value == x_demo_role or r.name == x_demo_role:
            return r
    return Role.SRE_ON_CALL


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
    x_demo_role: str | None = Header(default=None),
    x_demo_actor: str | None = Header(default="sre@kolapatapay.demo"),
) -> dict[str, Any]:
    role = _resolve_role(x_demo_role)
    require_permission(role, "agent:run")

    try:
        parsed_id = UUID(incident_id)
    except ValueError as exc:
        raise NotFoundDomainError("Incident", incident_id) from exc

    settings = getattr(request.app.state, "settings", None) or get_settings()
    policy = _get_policy_state(request)

    fix_path = Path(body.fixture_path) if body.fixture_path else None
    metrics, logs, traces = create_telemetry_adapters(settings, fixture_path=fix_path)
    changes = create_change_event_adapter(settings, fixture_path=fix_path)
    reasoning = create_reasoning_adapter(settings, mode=body.reasoning_mode, fault_id=body.fault_id)

    autonomy = "L0" if policy.kill_switch_active else policy.autonomy_by_incident.get(str(parsed_id), policy.default_autonomy)
    req = AgentRunRequest(
        incident_id=parsed_id,
        actor=x_demo_actor or "sre@kolapatapay.demo",
        actor_role=role.value,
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
    summary = loop.run(req, ctx, service=body.service, incident_key=str(parsed_id), fault_id=body.fault_id)
    policy.trajectories[str(parsed_id)] = summary.trajectory

    now = datetime.now(timezone.utc)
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
    x_demo_role: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _resolve_role(x_demo_role)
    require_permission(role, "incidents:read")
    policy = _get_policy_state(request)
    steps = policy.trajectories.get(incident_id, [])
    return {
        "incident_id": incident_id,
        "total_steps": len(steps),
        "steps": steps,
    }


@router.post("/agent/kill-switch")
def toggle_kill_switch(
    body: KillSwitchBody,
    request: Request,
    x_demo_role: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _resolve_role(x_demo_role)
    require_permission(role, "agent:kill_switch")
    policy = _get_policy_state(request)
    policy.kill_switch_active = body.active
    if body.active:
        for inc_id in list(policy.autonomy_by_incident.keys()):
            policy.autonomy_by_incident[inc_id] = "L0"
    return {
        "kill_switch_active": policy.kill_switch_active,
        "effective_default_autonomy": "L0" if policy.kill_switch_active else policy.default_autonomy,
        "reason": body.reason,
        "updated_at_bst": format_bst(datetime.now(timezone.utc)),
    }


@router.put("/agent/autonomy")
def update_autonomy(
    body: AutonomyUpdateBody,
    request: Request,
    x_demo_role: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _resolve_role(x_demo_role)
    require_permission(role, "agent:autonomy_manage")
    policy = _get_policy_state(request)
    if body.incident_id:
        policy.autonomy_by_incident[body.incident_id] = body.autonomy_level
    else:
        policy.default_autonomy = body.autonomy_level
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
    x_demo_role: str | None = Header(default=None),
) -> dict[str, Any]:
    role = _resolve_role(x_demo_role)
    require_permission(role, "agent:autonomy_manage")
    policy = _get_policy_state(request)
    policy.budgets = AgentBudgetConfig(
        max_agent_steps=body.max_agent_steps,
        max_tool_calls=body.max_tool_calls,
        max_tokens=body.max_tokens,
        max_wall_clock_seconds=body.max_wall_clock_seconds,
        max_identical_plans=body.max_identical_plans,
        max_actions_per_hour=body.max_actions_per_hour,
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
