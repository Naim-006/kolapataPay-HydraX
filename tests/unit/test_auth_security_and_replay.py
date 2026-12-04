"""Unit tests for Argon2id/JWT security primitives, RBAC roles, CQRS replay, PIR & 14B alerts."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
import uuid

from backend.adapters.remediation import build_remediation_adapter
from backend.application.replay import replay_incident_events
from backend.auth.rbac import normalize_role
from backend.auth.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    hash_refresh_token,
    verify_password,
)
from backend.domain.calibration import compute_calibration_metrics
from backend.domain.models import DomainEvent, IncidentStatus, Role
from backend.domain.pir import build_post_incident_review
from backend.domain.platform_alerts import evaluate_14b_alerts


def test_argon2id_and_jwt_roundtrip() -> None:
    digest = hash_password("ChaBagan!Test2026")
    assert digest.startswith("$argon2id$")
    assert verify_password("ChaBagan!Test2026", digest) is True
    assert verify_password("wrong-password", digest) is False

    uid = uuid.uuid4()
    tok = create_access_token(
        user_id=uid,
        email="sre@kolapatapay.demo",
        role=Role.SRE_ON_CALL.value,
        secret_key="test-secret-key-with-sufficient-entropy-32b",
        ttl_minutes=15,
    )
    claims = decode_access_token(tok, "test-secret-key-with-sufficient-entropy-32b")
    assert claims["sub"] == str(uid)
    assert claims["role"] == Role.SRE_ON_CALL.value
    assert len(hash_refresh_token("raw-refresh-token")) == 64


def test_role_alias_normalization() -> None:
    assert normalize_role("Platform Engineer") == Role.PLATFORM_ENGINEER
    assert normalize_role("Platform Engineer (Mesh/GitOps)") == Role.PLATFORM_ENGINEER
    assert normalize_role("Eng Manager") == Role.ENGINEERING_MANAGER


def test_cqrs_event_replay_preserves_closure_history_on_reopen() -> None:
    inc_id = uuid.uuid4()
    t0 = datetime(2026, 12, 3, 2, 0, tzinfo=timezone.utc)
    events = [
        DomainEvent(
            stream_type="incident",
            stream_id=inc_id,
            sequence_no=1,
            event_type="incident_detected",
            actor="sre@kolapatapay.demo",
            actor_role="SRE On-Call",
            payload={"to_status": "DETECTED"},
            occurred_at=t0,
        ),
        DomainEvent(
            stream_type="incident",
            stream_id=inc_id,
            sequence_no=2,
            event_type="verification_recorded",
            actor="sre@kolapatapay.demo",
            actor_role="SRE On-Call",
            payload={"to_status": "VERIFYING", "cause_removed": True, "symptom_resolved": True},
            occurred_at=t0 + timedelta(minutes=2),
        ),
        DomainEvent(
            stream_type="incident",
            stream_id=inc_id,
            sequence_no=3,
            event_type="incident_closed",
            actor="sre@kolapatapay.demo",
            actor_role="SRE On-Call",
            payload={"to_status": "RESOLVED", "budget_consumed_pct": 1.64},
            occurred_at=t0 + timedelta(minutes=3),
        ),
        DomainEvent(
            stream_type="incident",
            stream_id=inc_id,
            sequence_no=4,
            event_type="incident_reopened",
            actor="manager@kolapatapay.demo",
            actor_role="Engineering Manager",
            payload={"to_status": "ATTRIBUTING", "reason": "regression observed"},
            occurred_at=t0 + timedelta(minutes=10),
        ),
    ]
    state = replay_incident_events(events)
    assert state.status == IncidentStatus.ATTRIBUTING
    assert state.reopen_count == 1
    assert len(state.closure_history) == 1
    assert state.closure_history[0]["budget_consumed_pct"] == 1.64


def test_remediation_adapters_pir_calibration_and_14b_alerts() -> None:
    sim = build_remediation_adapter("simulated")
    fail_sim = sim.execute_action("roll_back", "DestinationRule/ledger-service", {"to_value": "0"}, False, "k1")
    assert fail_sim["status"] == "failed"

    gitops = build_remediation_adapter("gitops")
    ok_gitops = gitops.execute_action("open_revert_pr", "DestinationRule/ledger-service", {}, False, "k2")
    assert ok_gitops["sync_confirmed"] is True

    cal = compute_calibration_metrics(
        attributions=[
            {"abstained": False, "confirmed_by_human": True, "evidence_refs": ["MET-A1"]},
            {"abstained": True, "missing_evidence": ["traces sampled out"], "evidence_refs": []},
        ],
        known_evidence_ids={"MET-A1"},
        corrections=[{"id": "c1", "reused_count": 2}],
    )
    assert cal.attribution_precision == 1.0
    assert cal.correct_abstention_rate == 1.0
    assert cal.evidence_path_validity == 1.0
    assert cal.correction_reuse_count == 2

    pir = build_post_incident_review(
        incident_key="INC-100",
        title="Pool Collapse",
        service="payments-api",
        severity="SEV-1",
        budget_consumed_pct=1.64,
        blast_radius={"affected_services": ["payments-api", "ledger-service"]},
        attribution={"object_kind": "DestinationRule", "object_name": "ledger-service", "field": "maxConnections"},
        events=[],
    )
    assert "INC-100" in pir.summary

    alerts = evaluate_14b_alerts(
        platform_burn_rate=16.0,
        oldest_pending_outbox_age_seconds=90.0,
        self_heal_reverted_platform_action=True,
    )
    assert sum(1 for a in alerts if a.firing) == 3
