"""Unit tests for attribution, blast radius/severity, 8-guard safety gate, GitOps saga & verification."""
from __future__ import annotations

import json
from pathlib import Path

from backend.application.fixture_loader import parse_telemetry_bundle
from backend.domain.attribution import attribute_incident
from backend.domain.commands import CommandSpec, run_gitops_saga_workflow
from backend.domain.correlation import correlate_signals
from backend.domain.models import AutonomyLevel, Severity, ensure_utc
from backend.domain.recovery_ladder import propose_recovery_ladder
from backend.domain.safety_gate import SafetyContext, evaluate_safety_chain
from backend.domain.severity import compute_blast_radius_and_severity
from backend.domain.sli import evaluate_dual_path_slo
from backend.domain.verification import evaluate_two_part_verification

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _load(rel: str) -> dict:
    return parse_telemetry_bundle(json.loads((FIXTURES / rel).read_text(encoding="utf-8")))


def test_scenario_a_attribution_distinguishes_pool_commit_and_rules_out_older_revision() -> None:
    b = _load("corrected/scenario-A.compact.json")
    corr = correlate_signals(logs=b["logs"], spans=b["spans"])
    assert corr.orphan_client_evidence
    attr = attribute_incident(
        changes=b["changes"],
        metrics=b["metrics"],
        logs=b["logs"],
        spans=b["spans"],
        correlation=corr,
    )
    assert attr.abstained is False
    assert attr.object_kind == "DestinationRule"
    assert attr.object_name == "ledger-service"
    assert attr.commit_sha == "a41f9c2"
    assert len(attr.ruled_out) >= 1
    assert any(r.candidate.startswith("DestinationRule/ledger-service") for r in attr.ruled_out)


def test_scenario_e_single_pod_crash_sev2_without_blaming_service() -> None:
    b = _load("corrected/scenario-E.compact.json")
    slo = evaluate_dual_path_slo(service="payments-api", observations=b["observations"], metrics=b["metrics"])
    corr = correlate_signals(logs=b["logs"], spans=b["spans"])
    pod_metrics = [m for m in b["metrics"] if m.name == "kube_pod_status_ready" and (m.value or 0) == 0]
    attr = attribute_incident(
        changes=b["changes"],
        metrics=b["metrics"],
        logs=b["logs"],
        spans=b["spans"],
        correlation=corr,
        pod_crash_only=True,
    )
    blast = compute_blast_radius_and_severity(
        slo_result=slo,
        observations=b["observations"],
        correlated_services=corr.correlated_services,
        affected_pods=[m.labels["pod"] for m in pod_metrics],
        total_replicas=6,
        unhealthy_replicas=1,
    )
    assert attr.object_kind == "Pod"
    assert blast.severity == Severity.SEV_2
    assert len(blast.affected_pods) == 1
    ladder = propose_recovery_ladder(attribution=attr, primary_service="payments-api", pod_crash_only=True)
    assert ladder[0].ladder_step == "quarantine"


def test_scenario_f_safety_gate_blocks_recent_human_emergency_change() -> None:
    b = _load("corrected/scenario-F.compact.json")
    corr = correlate_signals(logs=b["logs"], spans=b["spans"])
    attr = attribute_incident(
        changes=b["changes"],
        metrics=b["metrics"],
        logs=b["logs"],
        spans=b["spans"],
        correlation=corr,
    )
    target_ch = next(c for c in b["changes"] if c.id == attr.change_event_ref)
    decision_time = ensure_utc(b["context"]["decision_time"])

    gate = evaluate_safety_chain(
        SafetyContext(
            action_type="roll_back",
            target=f"{attr.object_kind}/{attr.object_name}",
            idempotency_key="revert-f-1",
            is_idempotent=False,
            is_reversible=True,
            dry_run=False,
            now_utc=decision_time,
            incident_autonomy=AutonomyLevel.L3,
            kill_switch_active=False,
            has_human_approval=False,
            approved_by=None,
            target_change=target_ch,
            all_target_changes=b["changes"],
        )
    )
    assert gate.allowed is False
    assert gate.blocked_by_guard == "human_recency"
    assert gate.failure_code == "RECENT_HUMAN_CHANGE"


def test_scenario_g_and_sync_window_variant() -> None:
    b_g = _load("corrected/scenario-G.compact.json")
    gate_g = evaluate_safety_chain(
        SafetyContext(
            action_type="roll_back",
            target="DestinationRule/ledger-service",
            idempotency_key="revert-g-1",
            is_idempotent=False,
            is_reversible=True,
            dry_run=False,
            now_utc=ensure_utc("2026-12-03T02:05:00+06:00"),
            incident_autonomy=AutonomyLevel.L3,
            kill_switch_active=False,
            has_human_approval=True,
            approved_by="sre@kolapatapay.demo",
            controllers=b_g["context"]["controllers"],
        )
    )
    assert gate_g.allowed is False
    assert gate_g.blocked_by_guard == "self_heal_ownership"

    # gitops-sync-window variant: deny window active -> self_heal paused -> NOT blocked as false positive
    b_sw = _load("advanced/variants/gitops-sync-window.json")
    gate_sw = evaluate_safety_chain(
        SafetyContext(
            action_type="roll_back",
            target="DestinationRule/ledger-service",
            idempotency_key="revert-sw-1",
            is_idempotent=False,
            is_reversible=True,
            dry_run=False,
            now_utc=ensure_utc("2026-12-03T02:05:00+06:00"),
            incident_autonomy=AutonomyLevel.L3,
            kill_switch_active=False,
            has_human_approval=True,
            approved_by="platform@kolapatapay.demo",
            controllers=b_sw["context"]["controllers"],
            sync_windows=b_sw["context"]["sync_windows"],
        )
    )
    assert gate_sw.allowed is True


def test_gitops_revert_conflict_and_saga_compensation() -> None:
    b_conf = _load("advanced/variants/gitops-revert-conflict.json")
    culprit = next(c for c in b_conf["changes"] if c.commit_sha == "a41f9c2")
    gate = evaluate_safety_chain(
        SafetyContext(
            action_type="open_revert_pr",
            target="DestinationRule/ledger-service",
            idempotency_key="revert-conf-1",
            is_idempotent=False,
            is_reversible=True,
            dry_run=False,
            now_utc=ensure_utc("2026-12-03T02:05:00+06:00"),
            incident_autonomy=AutonomyLevel.L2,
            kill_switch_active=False,
            has_human_approval=False,
            approved_by=None,
            target_change=culprit,
            all_target_changes=b_conf["changes"],
            controllers=b_conf["context"]["controllers"],
        )
    )
    assert gate.allowed is False
    assert gate.failure_code in {"RECENT_HUMAN_CHANGE", "REVERT_CONFLICT"}

    saga = run_gitops_saga_workflow(
        spec=CommandSpec(idempotency_key="saga-fail-1", action_type="open_revert_pr", target="DestinationRule/ledger-service"),
        safety_passed=True,
        human_approved=True,
        ci_passed=True,
        sync_succeeded=False,
    )
    assert saga.saga_status == "failed_compensated"
    assert len(saga.compensations_run) >= 1


def test_two_part_verification_and_metastable_storm() -> None:
    storm = evaluate_two_part_verification(
        cause_removed=True,
        post_action_error_rate=0.05,
        objective=0.999,
        post_action_retry_ratio=0.12,
        hold_elapsed_seconds=120,
    )
    assert storm.cause_removed is True
    assert storm.symptom_resolved is False
    assert storm.retry_storm_detected is True
    assert storm.next_action_hint == "propose_held_load_shed"

    healthy = evaluate_two_part_verification(
        cause_removed=True,
        post_action_error_rate=0.0002,
        objective=0.999,
        hold_elapsed_seconds=180,
    )
    assert healthy.cause_removed is True
    assert healthy.symptom_resolved is True
    assert healthy.hold_satisfied is True
    assert healthy.next_action_hint == "ready_for_human_closure"


def test_blind_spot_abstention_and_missing_stats() -> None:
    b_ms = _load("advanced/variants/stats-missing.json")
    attr_ms = attribute_incident(
        changes=b_ms["changes"],
        metrics=b_ms["metrics"],
        logs=b_ms["logs"],
        spans=b_ms["spans"],
        correlation=correlate_signals(logs=b_ms["logs"], spans=b_ms["spans"]),
        proxy_stats_matcher=b_ms["context"]["proxy_stats_matcher"]["inclusionRegexps"],
    )
    assert any("upstream_rq_pending_overflow" in m for m in attr_ms.missing_evidence)

    attr_blind = attribute_incident(
        changes=[],
        metrics=[],
        logs=[],
        spans=[],
        correlation=correlate_signals(logs=[], spans=[]),
        scrape_gap_over_change=True,
    )
    assert attr_blind.abstained is True
    assert attr_blind.operator_question is not None
