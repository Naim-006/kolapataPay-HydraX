"""Unit tests for API 401/403 RBAC enforcement, OpenAPI surface, and anti-hardcoding (renamed IDs)."""
from __future__ import annotations

import copy
import json
from pathlib import Path
import uuid

from fastapi.testclient import TestClient

from backend.application.fixture_loader import parse_telemetry_bundle
from backend.auth.dependencies import AuthenticatedUser, get_current_user
from backend.auth.rbac import PERMISSION_MATRIX
from backend.domain.attribution import attribute_incident
from backend.domain.correlation import correlate_signals
from backend.domain.models import Role
from backend.domain.sli import evaluate_dual_path_slo
from backend.entrypoints.api import create_app

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def test_protected_endpoints_reject_unauthenticated_with_401() -> None:
    app = create_app()
    client = TestClient(app)
    for method, path, body in [
        ("GET", "/incidents", None),
        ("POST", "/scenarios/A/run", {"corrected": True}),
        ("POST", "/slo/recompute", {"service": "payments-api", "objective": 0.99}),
        ("GET", "/learning/calibration", None),
        ("GET", "/platform/alerts", None),
        ("GET", "/auth/me", None),
    ]:
        resp = client.request(method, path, json=body)
        assert resp.status_code == 401, f"{method} {path} returned {resp.status_code}"
        assert resp.json()["error"] == "UNAUTHORIZED"


def test_rbac_blocks_service_owner_from_executing_or_running_scenarios() -> None:
    app = create_app()
    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=uuid.uuid4(),
        email="owner@kolapatapay.demo",
        display_name="Owner",
        role=Role.SERVICE_OWNER,
        permissions=PERMISSION_MATRIX[Role.SERVICE_OWNER],
    )
    client = TestClient(app)

    r_run = client.post("/scenarios/A/run", json={"corrected": True})
    assert r_run.status_code == 403
    assert r_run.json()["error"] == "FORBIDDEN"

    r_act = client.post("/incidents/ANY/actions", json={"idempotency_key": "k-test-1", "dry_run": True})
    assert r_act.status_code == 403
    assert r_act.json()["error"] == "FORBIDDEN"


def test_anti_hardcoding_renamed_ids_scenario_a() -> None:
    raw = copy.deepcopy(
        json.loads((FIXTURES / "corrected" / "scenario-A.compact.json").read_text(encoding="utf-8"))
    )
    # Strip scenario label and rename every metric, log, span, trace, and commit SHA
    raw["scenario"] = "SYNTHETIC-SEED-99"
    for i, m in enumerate(raw["metric_series"], start=1):
        m["id"] = f"MET-RAND-{i:03d}"
    for i, l in enumerate(raw["log_lines"], start=1):
        l["id"] = f"LOG-RAND-{i:03d}"
        l["trace_id"] = f"tr-rand-{i:02d}"
    for i, s in enumerate(raw["trace_spans"], start=1):
        s["id"] = f"SPN-RAND-{i:03d}"
        s["trace_id"] = "tr-rand-01"
    for i, r in enumerate(raw["config_revisions"], start=1):
        r["id"] = f"REV-RAND-{i:03d}"
        if r["commit_sha"] == "a41f9c2":
            r["commit_sha"] = "deadbeef99"

    bundle = parse_telemetry_bundle(raw)
    slo = evaluate_dual_path_slo(service="payments-api", observations=bundle["observations"], metrics=bundle["metrics"])
    corr = correlate_signals(logs=bundle["logs"], spans=bundle["spans"])
    attr = attribute_incident(
        changes=bundle["changes"],
        metrics=bundle["metrics"],
        logs=bundle["logs"],
        spans=bundle["spans"],
        correlation=corr,
    )
    assert slo.user_visible_errors == 4260
    assert attr.abstained is False
    assert attr.object_kind == "DestinationRule"
    assert attr.object_name == "ledger-service"
    assert attr.commit_sha == "deadbeef99"
    assert all(ref.startswith(("MET-RAND-", "LOG-RAND-", "SPN-RAND-", "REV-RAND-")) for ref in attr.evidence_refs)
