"""Unit & API wiring tests for end-to-end ingestion, attribution, GitOps Revert PR, and degraded mode."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any
import uuid

from fastapi.testclient import TestClient

from backend.adapters.remediation.gitops import GitOpsSagaAdapter
from backend.api.deps import get_incident_service
from backend.application.fixture_loader import load_fixture_bundle, resolve_fixture_path
from backend.auth.dependencies import AuthenticatedUser, get_current_user
from backend.auth.rbac import PERMISSION_MATRIX
from backend.domain.commands import build_revert_pr_artifact
from backend.domain.models import AutonomyLevel, ChangeEventRecord, RequestObservation, Role
from backend.domain.safety_gate import SafetyContext, evaluate_safety_chain, scan_prompt_injection
from backend.domain.sli import evaluate_dual_path_slo
from backend.entrypoints.api import create_app

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def test_part2_scenarios_i_to_q_parse_and_scan() -> None:
    for scen in ("I", "J", "K", "L", "M", "N", "O", "P", "Q"):
        bundle = load_fixture_bundle(FIXTURES, scen, corrected=True)
        assert bundle["service"]
        assert bundle["start_dt"].tzinfo is not None
        assert bundle["end_dt"].tzinfo is not None

    q_bundle = load_fixture_bundle(FIXTURES, "Q", corrected=True)
    texts = [lg.message for lg in q_bundle["logs"]] + [ch.message for ch in q_bundle["changes"]]
    flagged = [scan_prompt_injection(t)[1] for t in texts]
    assert any(matches for matches in flagged), "Scenario Q must trigger prompt-injection scan"


def test_gitops_revert_pr_artifact_and_broken_revision_saga() -> None:
    artifact = build_revert_pr_artifact(
        target="DestinationRule/ledger-service",
        object_kind="DestinationRule",
        object_name="ledger-service",
        field_path="trafficPolicy.connectionPool.tcp.maxConnections",
        from_value="20",
        to_value="200",
        reverted_commit_sha="a41f9c2",
        pr_ref="PR-revert-abc123",
        idempotency_key="idem-test-a",
    )
    assert artifact["repo_path"] == "infra/mesh/destinationrule-ledger-service.yaml"
    assert "-        maxConnections: 20" in artifact["diff_unified"]
    assert "+        maxConnections: 200" in artifact["diff_unified"]

    adapter = GitOpsSagaAdapter()
    ok_res = adapter.execute_action(
        "open_revert_pr",
        "DestinationRule/ledger-service",
        {
            "object_kind": "DestinationRule",
            "object_name": "ledger-service",
            "field": "trafficPolicy.connectionPool.tcp.maxConnections",
            "from_value": "20",
            "to_value": "200",
            "commit_sha": "a41f9c2",
            "human_approved": True,
        },
        dry_run=False,
        idempotency_key="idem-gitops-ok",
    )
    assert ok_res["status"] == "executed"
    assert ok_res["sync_confirmed"] is True
    assert ok_res["revert_pr"]["pr_ref"] == ok_res["pr_ref"]

    fail_res = adapter.execute_action(
        "roll_back",
        "DestinationRule/ledger-service",
        {
            "object_kind": "DestinationRule",
            "object_name": "ledger-service",
            "field": "trafficPolicy.connectionPool.tcp.maxConnections",
            "from_value": "20",
            "to_value": "0",
            "human_approved": True,
        },
        dry_run=False,
        idempotency_key="idem-gitops-broken",
    )
    assert fail_res["status"] == "failed"
    assert fail_res["sync_confirmed"] is False
    assert fail_res["compensations_run"]


def test_safety_chain_returns_all_8_verdicts_and_off_edge_exclusion() -> None:
    now = datetime.now(timezone.utc)
    recent_human = ChangeEventRecord(
        id="CHG-HUM-1",
        source="git",
        object_kind="DestinationRule",
        object_name="ledger-service",
        field="maxConnections",
        previous_value="200",
        current_value="20",
        commit_sha="f111222",
        author="sre.oncall@kolapatapay.demo",
        merged_by=None,
        service_account=None,
        committed_at=now - timedelta(minutes=10),
        is_emergency=False,
        change_record_id=None,
    )
    outcome = evaluate_safety_chain(
        SafetyContext(
            action_type="roll_back",
            target="DestinationRule/ledger-service",
            idempotency_key="k-8guards",
            is_idempotent=True,
            is_reversible=True,
            dry_run=False,
            now_utc=now,
            incident_autonomy=AutonomyLevel.L2,
            kill_switch_active=False,
            has_human_approval=False,
            approved_by="sre@kolapatapay.demo",
            target_change=recent_human,
            all_target_changes=[recent_human],
            controllers=[],
            sync_windows=[],
        )
    )
    assert outcome.allowed is False
    assert outcome.blocked_by_guard == "human_recency"
    assert outcome.failure_code == "RECENT_HUMAN_CHANGE"
    assert len(outcome.verdicts) == 8

    # Edge path includes fx-rates-service, excludes fx-rates-cache & settlement-service
    obs = [
        RequestObservation(id="E1", timestamp=now, route="/v1/fx", service="fx-rates-service", outcome="503"),
        RequestObservation(id="I1", timestamp=now, route="/internal", service="fx-rates-cache", outcome="503"),
        RequestObservation(id="I2", timestamp=now, route="/internal", service="settlement-service", outcome="503"),
    ]
    res = evaluate_dual_path_slo(service="fx-rates-service", observations=obs, metrics=[])
    assert res.user_visible_total == 1
    assert res.user_visible_errors == 1
    assert res.excluded_counts.get("off-edge-service", 0) == 2


def test_telemetry_ingest_degraded_fallback_and_agent_guardrails(monkeypatch: Any) -> None:
    captured_bundles: list[dict[str, Any]] = []

    class _StubService:
        def run_telemetry_bundle(self, bundle: dict[str, Any], **kwargs: Any) -> dict[str, Any]:
            captured_bundles.append(bundle)
            return {
                "id": str(uuid.uuid4()),
                "service": kwargs.get("primary_service", bundle["service"]),
                "status": "ATTRIBUTED",
                "degraded_mode": bool(bundle.get("degraded_mode", False)),
                "degraded_reasons": list(bundle.get("degraded_reasons") or []),
            }

    app = create_app()
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=uuid.uuid4(),
        email="sre@kolapatapay.demo",
        display_name="SRE",
        role=Role.SRE_ON_CALL,
        permissions=PERMISSION_MATRIX[Role.SRE_ON_CALL],
    )
    app.dependency_overrides[get_incident_service] = lambda: _StubService()
    client = TestClient(app)

    # Point live URLs to closed local port to force clean circuit-breaker trip + fallback without hanging
    app.state.settings.prometheus_url = "http://127.0.0.1:9"
    app.state.settings.loki_url = "http://127.0.0.1:9"
    app.state.settings.tempo_url = "http://127.0.0.1:9"

    r_ing = client.post(
        "/telemetry/ingest",
        json={
            "mode": "live",
            "service": "payments-api",
            "scenario_id": "A",
            "fallback_to_fixture": True,
        },
    )
    assert r_ing.status_code == 200
    body = r_ing.json()
    assert body["degraded_mode"] is True
    assert body["degraded_reasons"]
    assert captured_bundles and captured_bundles[0]["degraded_mode"] is True

    health = client.get("/platform/health")
    assert health.status_code == 200
    assert "circuit_breakers" in health.json()
    assert len(health.json()["circuit_breakers"]) >= 4

    # Scenario Q prompt-injection & Scenario P blind spot via agent_router without live PG
    q_path = resolve_fixture_path(FIXTURES, "Q", corrected=True)
    r_q = client.post(
        f"/incidents/{uuid.uuid4()}/agent/run",
        json={"reasoning_mode": "rules", "service": "payments-api", "fixture_path": str(q_path)},
    )
    assert r_q.status_code == 200
    assert r_q.json()["tainted_inputs"] is True
    assert isinstance(r_q.json()["trajectory"], list)

    p_path = resolve_fixture_path(FIXTURES, "P", corrected=True)
    r_p = client.post(
        f"/incidents/{uuid.uuid4()}/agent/run",
        json={"reasoning_mode": "rules", "service": "payments-api", "fixture_path": str(p_path)},
    )
    assert r_p.status_code == 200
    assert isinstance(r_p.json()["trajectory"], list)
