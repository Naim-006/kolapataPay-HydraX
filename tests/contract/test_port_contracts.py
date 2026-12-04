"""Contract tests verifying ports, lifecycle state machine, RBAC matrix, agent allowlist, and API auth contract."""
from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from backend import ports
from backend.adapters.reasoning import resolve_reasoning_mode
from backend.adapters.remediation import resolve_remediation_mode
from backend.adapters.telemetry import resolve_telemetry_mode
from backend.agent.tools import ALLOWLISTED_TOOLS, WriteToolArgs
from backend.auth.rbac import has_permission, require_permission
from backend.domain.lifecycle import validate_transition
from backend.domain.models import ConflictDomainError, ForbiddenDomainError, IncidentStatus, Role
from backend.entrypoints.api import create_app


def test_ports_package_exports_all_protocols() -> None:
    expected = {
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
    }
    assert expected.issubset(set(ports.__all__))


def test_lifecycle_transition_and_closure_gate() -> None:
    assert validate_transition(IncidentStatus.DETECTED, IncidentStatus.ATTRIBUTING) == IncidentStatus.ATTRIBUTING
    assert validate_transition(IncidentStatus.VERIFYING, IncidentStatus.PLANNING) == IncidentStatus.PLANNING
    assert validate_transition(IncidentStatus.ESCALATED, IncidentStatus.PLANNING) == IncidentStatus.PLANNING
    assert validate_transition(IncidentStatus.RESOLVED, IncidentStatus.ATTRIBUTING) == IncidentStatus.ATTRIBUTING

    with pytest.raises(ConflictDomainError) as invalid_exc:
        validate_transition(IncidentStatus.DETECTED, IncidentStatus.RESOLVED)
    assert invalid_exc.value.code == "INVALID_STATE_TRANSITION"

    with pytest.raises(ConflictDomainError) as unverified_exc:
        validate_transition(
            IncidentStatus.VERIFYING,
            IncidentStatus.RESOLVED,
            cause_removed=True,
            symptom_resolved=False,
        )
    assert unverified_exc.value.code == "VERIFICATION_REQUIRED"

    assert (
        validate_transition(
            IncidentStatus.VERIFYING,
            IncidentStatus.RESOLVED,
            cause_removed=True,
            symptom_resolved=True,
        )
        == IncidentStatus.RESOLVED
    )


def test_rbac_permission_matrix_enforcement() -> None:
    assert has_permission(Role.SRE_ON_CALL, "agent:kill_switch") is True
    assert has_permission(Role.SERVICE_OWNER, "agent:kill_switch") is False
    assert has_permission(Role.ENGINEERING_MANAGER, "actions:approve_sev1_or_override") is True
    assert has_permission(Role.PLATFORM_ENGINEER, "actions:approve_gitops") is True

    with pytest.raises(ForbiddenDomainError):
        require_permission(Role.SERVICE_OWNER, "actions:execute")


def test_adapter_mode_resolvers_reject_unknown() -> None:
    assert resolve_telemetry_mode("fixture") == "fixture"
    assert resolve_reasoning_mode("fault") == "fault"
    assert resolve_remediation_mode("gitops") == "gitops"
    with pytest.raises(ValueError):
        resolve_telemetry_mode("unknown")


def test_agent_tool_allowlist_and_write_schema() -> None:
    assert "query_metrics" in ALLOWLISTED_TOOLS
    assert "kubectl_delete_namespace" not in ALLOWLISTED_TOOLS
    args = WriteToolArgs(
        action="open_revert_pr",
        target="DestinationRule/ledger-service",
        dry_run=True,
        idempotency_key="revert-ledger-1",
    )
    assert args.dry_run is True


def test_auth_router_enforces_structured_validation_error() -> None:
    app = create_app()
    client = TestClient(app)
    resp = client.post("/auth/login", json={"email": "x", "password": ""})
    assert resp.status_code == 422
    body = resp.json()
    assert body["error"] == "VALIDATION_ERROR"
    assert "message" in body and "detail" in body
