"""PostgreSQL 16 integration tests for Auth/RBAC, 5-step validation order, idempotency & closure gate.

Requires a running PostgreSQL 16 database matching DATABASE_URL.
If PostgreSQL is unavailable in the local environment, tests skip cleanly with explicit reason
(never faking database persistence).
"""
from __future__ import annotations

import uuid

import pytest
from fastapi.testclient import TestClient

from backend.adapters.persistence.database import Base, check_db_connectivity, create_session_factory
from backend.auth.seed import seed_rbac_and_users, seed_slo_definitions
from backend.config import get_settings, load_yaml_config
from backend.entrypoints.api import create_app


@pytest.fixture(scope="module")
def pg_client():
    settings = get_settings()
    sf = create_session_factory(settings.database_url)
    ok, detail = check_db_connectivity(sf)
    if not ok:
        pytest.skip(f"PostgreSQL 16 unavailable at configured DATABASE_URL: {detail}")
    engine = sf.kw["bind"]
    Base.metadata.create_all(bind=engine)
    slo_cfg = load_yaml_config(settings.slo_config_path)
    with sf() as session:
        with session.begin():
            seed_rbac_and_users(session)
            seed_slo_definitions(session, slo_cfg)
    app = create_app()
    with TestClient(app) as client:
        yield client


def test_pg16_auth_login_refresh_rotation_and_rbac(pg_client: TestClient) -> None:
    r_login = pg_client.post("/auth/login", json={"email": "sre@kolapatapay.demo", "password": "ChaBagan!SRE2026"})
    assert r_login.status_code == 200
    assert r_login.json()["user"]["role"] == "SRE On-Call"

    # Refresh token rotation succeeds once; reusing old token triggers TOKEN_REUSE_DETECTED
    old_refresh = pg_client.cookies.get("chabagan_refresh")
    r_ref = pg_client.post("/auth/refresh")
    assert r_ref.status_code == 200

    r_reuse = pg_client.post("/auth/refresh", json={"refresh_token": old_refresh})
    assert r_reuse.status_code == 401
    assert r_reuse.json()["error"] == "TOKEN_REUSE_DETECTED"

    # Signup creates user, issues cookies, rejects duplicates with 409
    new_email = f"op-{uuid.uuid4().hex[:8]}@kolapatapay.demo"
    r_signup = pg_client.post(
        "/auth/signup",
        json={
            "email": new_email,
            "display_name": "Nadia Test",
            "password": "StrongPassword!2026",
            "role": "SRE On-Call",
        },
    )
    assert r_signup.status_code == 201
    assert r_signup.json()["user"]["email"] == new_email
    assert r_signup.json()["user"]["role"] == "SRE On-Call"

    r_me = pg_client.get("/auth/me")
    assert r_me.status_code == 200
    assert r_me.json()["email"] == new_email

    r_dup = pg_client.post(
        "/auth/signup",
        json={
            "email": new_email,
            "display_name": "Nadia Dup",
            "password": "StrongPassword!2026",
        },
    )
    assert r_dup.status_code == 409
    assert r_dup.json()["error"] == "EMAIL_ALREADY_REGISTERED"


def test_pg16_scenario_a_validation_order_idempotency_and_closure(pg_client: TestClient) -> None:
    r_login = pg_client.post("/auth/login", json={"email": "sre@kolapatapay.demo", "password": "ChaBagan!SRE2026"})
    assert r_login.status_code == 200

    # Run Scenario A
    r_run = pg_client.post("/scenarios/A/run", json={"corrected": True})
    assert r_run.status_code == 200
    inc = r_run.json()
    inc_id = inc["id"]
    assert inc["status"] == "AWAITING_APPROVAL"
    assert inc["slo_evaluation"]["user_visible_errors"] == 4260

    # Live recompute 99.9% -> 99% without re-ingest
    r_recomp = pg_client.post("/slo/recompute", json={"service": "payments-api", "objective": 0.99})
    assert r_recomp.status_code == 200
    assert round(r_recomp.json()["burn_rate_short"], 1) == 14.2

    # Validation order Step 2: unknown incident -> 404
    r_404 = pg_client.post(
        f"/incidents/{uuid.uuid4()}/actions",
        json={"idempotency_key": "idem-missing-inc", "dry_run": False},
    )
    assert r_404.status_code == 404

    # Validation order Step 4: missing approval -> 409 APPROVAL_REQUIRED
    r_unapproved = pg_client.post(
        f"/incidents/{inc_id}/actions",
        json={"idempotency_key": f"idem-{inc_id}-1", "dry_run": False},
    )
    assert r_unapproved.status_code == 409
    assert r_unapproved.json()["error"] == "APPROVAL_REQUIRED"

    # Approve and execute
    r_app = pg_client.post(
        f"/incidents/{inc_id}/approvals",
        json={"decision": "approve", "reason": "Confirmed DestinationRule regression"},
    )
    assert r_app.status_code == 200

    idem_key = f"idem-{inc_id}-exec"
    r_exec = pg_client.post(f"/incidents/{inc_id}/actions", json={"idempotency_key": idem_key, "dry_run": False})
    assert r_exec.status_code == 200
    assert r_exec.json()["incident_status"] == "VERIFYING"

    # Closure before verification -> 409 VERIFICATION_REQUIRED
    r_close_early = pg_client.post(f"/incidents/{inc_id}/closure", json={"summary": "Premature close"})
    assert r_close_early.status_code == 409
    assert r_close_early.json()["error"] == "VERIFICATION_REQUIRED"

    # Record verification and close
    r_ver = pg_client.post(
        f"/incidents/{inc_id}/verification",
        json={"post_action_error_rate": 0.0001, "hold_elapsed_seconds": 180},
    )
    assert r_ver.status_code == 200
    assert r_ver.json()["symptom_resolved"] is True

    r_close = pg_client.post(f"/incidents/{inc_id}/closure", json={"summary": "Verified recovery"})
    assert r_close.status_code == 200
    assert r_close.json()["status"] == "RESOLVED"

    # Validation order Step 3: Idempotent replay STILL returns 200 even after RESOLVED
    r_replay = pg_client.post(f"/incidents/{inc_id}/actions", json={"idempotency_key": idem_key, "dry_run": False})
    assert r_replay.status_code == 200
    assert r_replay.json()["replayed"] is True
