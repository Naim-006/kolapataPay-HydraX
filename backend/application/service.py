"""IncidentCommand driving-port application service orchestrating all 8 stages."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from backend.adapters.persistence.orm import (
    AttributionRow,
    ChangeEventRow,
    EvidenceItemRow,
    IncidentRow,
    OperatorCorrectionRow,
    PostIncidentReviewRow,
    RemediationActionRow,
    RemediationPlanRow,
    SloDefinitionRow,
    SloEvaluationRow,
)
from backend.adapters.persistence.store import PostgresAuditStore
from backend.application.fixture_loader import load_fixture_bundle
from backend.application.pipeline import DomainEventBus
from backend.domain.attribution import attribute_incident
from backend.domain.calibration import find_reusable_corrections
from backend.domain.correlation import correlate_signals
from backend.domain.models import (
    AutonomyLevel,
    ChangeEventRecord,
    ConflictDomainError,
    DomainEvent,
    IncidentStatus,
    NotFoundDomainError,
    ReviewStatus,
    Severity,
    ensure_utc,
    format_bst,
)
from backend.domain.pir import build_post_incident_review
from backend.domain.ports import Clock, RemediationPort
from backend.domain.recovery_ladder import propose_recovery_ladder
from backend.domain.safety_gate import SafetyContext, evaluate_safety_chain
from backend.domain.severity import compute_blast_radius_and_severity
from backend.domain.sli import (
    BurnTierSpec,
    DEFAULT_BURN_TIERS,
    DEFAULT_EXCLUSIONS,
    ExclusionRuleConfig,
    SloEvaluationResult,
    build_contingency_counts,
    evaluate_dual_path_slo,
    evaluate_from_contingency,
)
from backend.domain.slo_72h import evaluate_72h_counters
from backend.domain.verification import evaluate_two_part_verification


def _exclusions_from_rows(raw_rules: list[dict[str, Any]] | None) -> list[ExclusionRuleConfig]:
    if not raw_rules:
        return list(DEFAULT_EXCLUSIONS)
    return [
        ExclusionRuleConfig(
            id=str(r["id"]),
            enabled=bool(r.get("enabled", True)),
            description=str(r.get("description", "")),
            match=dict(r.get("match") or {}),
        )
        for r in raw_rules
    ]


def _tiers_from_rows(raw_tiers: list[dict[str, Any]] | None) -> list[BurnTierSpec]:
    if not raw_tiers:
        return list(DEFAULT_BURN_TIERS)
    return [
        BurnTierSpec(
            tier=int(t["tier"]),
            long_label=str(t["long"]),
            short_label=str(t["short"]),
            long_minutes=int(t.get("long_minutes", 60)),
            short_minutes=int(t.get("short_minutes", 5)),
            factor=float(t["factor"]),
            action=str(t.get("action", "page")),
        )
        for t in raw_tiers
    ]


def _serialize_slo_eval(res: SloEvaluationResult) -> dict[str, Any]:
    return {
        "service": res.service,
        "on_edge_path": res.on_edge_path,
        "objective": res.objective,
        "window_days": res.window_days,
        "budgeting_method": res.budgeting_method,
        "raw_total": res.raw_total,
        "raw_errors": res.raw_errors,
        "raw_sli": res.raw_sli,
        "user_visible_total": res.user_visible_total,
        "user_visible_errors": res.user_visible_errors,
        "user_visible_sli": res.user_visible_sli,
        "user_visible_error_rate": res.user_visible_error_rate,
        "metric_path_sli": res.metric_path_sli,
        "discrepancy_pct": res.discrepancy_pct,
        "excluded_counts": res.excluded_counts,
        "exclusions_detail": [
            {
                "rule_id": e.rule_id,
                "enabled": e.enabled,
                "removed_total": e.removed_total,
                "removed_errors": e.removed_errors,
                "sli_without_this_rule": e.sli_without_this_rule,
                "explanation": e.explanation,
            }
            for e in res.exclusions_detail
        ],
        "canary_error_rate": res.canary_error_rate,
        "canary_total": res.canary_total,
        "canary_errors": res.canary_errors,
        "shed_rate": res.shed_rate,
        "shed_count": res.shed_count,
        "retry_attempts": res.retry_attempts,
        "internal_total_attempts": res.internal_total_attempts,
        "internal_failed_attempts": res.internal_failed_attempts,
        "internal_error_rate": res.internal_error_rate,
        "load_amplification": res.load_amplification,
        "budget_consumed_pct": res.budget_consumed_pct,
        "budget_remaining_pct": res.budget_remaining_pct,
        "burn_rate_short": res.burn_rate_short,
        "firing_tier": res.firing_tier,
        "burn_tiers": [
            {
                "tier": b.tier,
                "long": b.long_label,
                "short": b.short_label,
                "threshold": b.threshold_factor,
                "long_burn": b.long_burn_rate,
                "short_burn": b.short_burn_rate,
                "firing": b.firing,
                "action": b.action,
                "decision_reason": b.decision_reason,
            }
            for b in res.burn_tiers
        ],
        "long_window_assumption": res.long_window_assumption,
    }


class IncidentCommandService:
    """Driving port implementation orchestrating Collect -> Learn with PostgreSQL persistence."""

    def __init__(
        self,
        *,
        session_factory: sessionmaker[Session],
        store: PostgresAuditStore,
        remediation: RemediationPort,
        clock: Clock,
        fixtures_dir: str = "fixtures",
        bus: DomainEventBus | None = None,
    ) -> None:
        self._sf = session_factory
        self._store = store
        self._remediation = remediation
        self._clock = clock
        self._fixtures_dir = fixtures_dir
        self._bus = bus or DomainEventBus()

    def run_telemetry_bundle(
        self,
        bundle: dict[str, Any],
        *,
        actor: str,
        actor_role: str,
        primary_service: str = "payments-api",
        scenario_ref: str | None = None,
        initial_autonomy: AutonomyLevel = AutonomyLevel.L2,
    ) -> dict[str, Any]:
        """Run Collect -> Observe -> Correlate -> Attribute -> Decide on an ingested bundle."""
        now_utc = self._clock.now_utc()
        observations = bundle["observations"]
        metrics = bundle["metrics"]
        logs = bundle["logs"]
        spans = bundle["spans"]
        changes: list[ChangeEventRecord] = bundle["changes"]
        context = bundle["context"]

        with self._sf() as session:
            with session.begin():
                slo_def = self._store.get_slo_definition(session, primary_service)
                objective = slo_def.objective if slo_def else 0.999
                window_days = slo_def.window_days if slo_def else 30
                budgeting_method = slo_def.budgeting_method if slo_def else "occurrences"
                exclusions = _exclusions_from_rows(slo_def.exclusions_config if slo_def else None)
                burn_tiers = _tiers_from_rows(slo_def.burn_tiers if slo_def else None)

                # Observe (R1 or R8 72h counters)
                observed_minutes = max(
                    1.0,
                    (bundle["end_dt"] - bundle["start_dt"]).total_seconds() / 60.0,
                )
                slo_res = evaluate_dual_path_slo(
                    service=primary_service,
                    observations=observations,
                    metrics=metrics,
                    objective=objective,
                    window_days=window_days,
                    budgeting_method=budgeting_method,
                    exclusions=exclusions,
                    burn_tiers=burn_tiers,
                    observed_window_minutes=observed_minutes,
                )

                # Correlate (R9)
                corr = correlate_signals(logs=logs, spans=spans)

                # Check pod crash / DB pool context flags derived strictly from telemetry
                pod_metrics = [m for m in metrics if m.name == "kube_pod_status_ready" and (m.value or 0) == 0]
                dep_ready = next(
                    (int(m.value) for m in metrics if m.name == "kube_deployment_status_replicas_ready" and m.labels.get("deployment") == primary_service),
                    None,
                )
                dep_spec = next(
                    (int(m.value) for m in metrics if m.name == "kube_deployment_spec_replicas" and m.labels.get("deployment") == primary_service),
                    None,
                )
                pod_crash_only = bool(pod_metrics and dep_spec and dep_ready is not None and (dep_spec - dep_ready) == 1)
                affected_pods = [str(m.labels.get("pod", "")) for m in pod_metrics if m.labels.get("pod")]

                # Detect DB saturation vs mesh fault dynamically from logs + changes
                db_pool_sat = any("db" in l.message.lower() and "pool" in l.message.lower() for l in logs) and not any(
                    l.response_flags in {"UO", "UH", "UC", "RL", "URX"} for l in logs
                )

                # R14: Find prior operator corrections for reuse
                stored_corrs = [
                    {
                        "id": str(c.id),
                        "corrected_claim": c.corrected_claim,
                        "reason": c.reason,
                    }
                    for c in session.scalars(select(OperatorCorrectionRow)).all()
                ]
                cand_objs = {c.object_name for c in changes if c.object_name}
                reusable = find_reusable_corrections(
                    service=primary_service,
                    candidate_objects=cand_objs,
                    stored_corrections=stored_corrs,
                )

                scrape_gap = bool(
                    bundle["counters"]
                    and any(None in (c.get("values") or []) for c in bundle["counters"])
                    and not spans
                )
                proxy_regexps = (context.get("proxy_stats_matcher") or {}).get("inclusionRegexps")

                # Attribute (R2, R10)
                attr_decision = attribute_incident(
                    changes=changes,
                    metrics=metrics,
                    logs=logs,
                    spans=spans,
                    correlation=corr,
                    protocol=str(context.get("protocol", "HTTP/1.1")),
                    proxy_stats_matcher=proxy_regexps,
                    scrape_gap_over_change=scrape_gap,
                    pod_crash_only=pod_crash_only,
                    db_pool_saturated=db_pool_sat,
                    prior_corrections=reusable,
                )

                # Blast radius & severity (R3)
                blast = compute_blast_radius_and_severity(
                    slo_result=slo_res,
                    observations=observations,
                    correlated_services=corr.correlated_services,
                    affected_pods=affected_pods,
                    abstained=attr_decision.abstained,
                    total_replicas=dep_spec,
                    unhealthy_replicas=(dep_spec - dep_ready) if (dep_spec is not None and dep_ready is not None) else None,
                )

                inc_key = f"INC-{uuid.uuid4().hex[:6].upper()}"
                blast_dict = {
                    "affected_services": blast.affected_services,
                    "affected_routes": blast.affected_routes,
                    "affected_pods": blast.affected_pods,
                    "user_visible_errors": blast.user_visible_errors,
                    "user_visible_error_rate": blast.user_visible_error_rate,
                    "internal_failed_attempts": blast.internal_failed_attempts,
                    "internal_error_rate": blast.internal_error_rate,
                    "retry_amplification": blast.retry_amplification,
                    "severity_reason": blast.severity_reason,
                    "context": {
                        "controllers": context.get("controllers", []),
                        "sync_windows": context.get("sync_windows", []),
                        "decision_time": context.get("decision_time"),
                        "remediation_attempt": context.get("remediation_attempt"),
                    },
                }

                inc = self._store.create_incident(
                    session,
                    incident_key=inc_key,
                    title=bundle["title"],
                    service=primary_service,
                    scenario_ref=scenario_ref,
                    severity=blast.severity,
                    autonomy_level=initial_autonomy,
                    blast_radius=blast_dict,
                    actor=actor,
                    actor_role=actor_role,
                    opened_at=now_utc,
                )

                # Persist SLO Evaluation with lossless contingency counts for live recomputation
                assumption_payload = dict(slo_res.long_window_assumption)
                assumption_payload["contingency_counts"] = build_contingency_counts(observations)
                assumption_payload["observation_window_end"] = bundle["end_dt"].isoformat()

                slo_eval_row = SloEvaluationRow(
                    incident_id=inc.id,
                    slo_definition_id=slo_def.id if slo_def else None,
                    evaluation_mode=budgeting_method,
                    raw_total=slo_res.raw_total,
                    raw_errors=slo_res.raw_errors,
                    excluded_counts=slo_res.excluded_counts,
                    user_visible_total=slo_res.user_visible_total,
                    user_visible_errors=slo_res.user_visible_errors,
                    user_visible_sli=slo_res.user_visible_sli,
                    metric_path_sli=slo_res.metric_path_sli,
                    discrepancy_pct=slo_res.discrepancy_pct,
                    burn_rates_by_tier={
                        f"tier_{b.tier}": {
                            "long": b.long_label,
                            "short": b.short_label,
                            "threshold": b.threshold_factor,
                            "long_burn": b.long_burn_rate,
                            "short_burn": b.short_burn_rate,
                            "firing": b.firing,
                            "reason": b.decision_reason,
                        }
                        for b in slo_res.burn_tiers
                    },
                    long_window_assumption=assumption_payload,
                    budget_remaining_pct=slo_res.budget_remaining_pct,
                    evaluated_at=now_utc,
                )
                session.add(slo_eval_row)

                # Persist collected evidence items
                for m in metrics:
                    session.add(
                        EvidenceItemRow(
                            incident_id=inc.id,
                            evidence_ref=m.id,
                            signal_type="metric",
                            source_query=m.name,
                            labels=m.labels,
                            summary={"value": m.value, "name": m.name},
                            is_tainted=False,
                            collected_at=now_utc,
                        )
                    )
                for l in logs:
                    session.add(
                        EvidenceItemRow(
                            incident_id=inc.id,
                            evidence_ref=l.id,
                            signal_type="log",
                            source_query=l.service,
                            labels={"response_flags": l.response_flags or "-", "reporter": l.reporter or "-"},
                            summary={"message": l.message, "trace_id": l.trace_id},
                            is_tainted=False,
                            collected_at=l.timestamp,
                        )
                    )
                for s in spans:
                    session.add(
                        EvidenceItemRow(
                            incident_id=inc.id,
                            evidence_ref=s.id,
                            signal_type="trace",
                            source_query=s.trace_id,
                            labels={"service": s.service, "span_kind": s.span_kind, "status_code": s.status_code},
                            summary=s.attributes,
                            is_tainted=False,
                            collected_at=now_utc,
                        )
                    )

                change_row_map: dict[str, ChangeEventRow] = {}
                for ch in changes:
                    ch_row = ChangeEventRow(
                        incident_id=inc.id,
                        change_ref=ch.id,
                        source=ch.source,
                        object_kind=ch.object_kind,
                        object_name=ch.object_name,
                        field=ch.field,
                        previous_value=ch.previous_value,
                        current_value=ch.current_value,
                        commit_sha=ch.commit_sha,
                        author=ch.author,
                        merged_by=ch.merged_by,
                        service_account=ch.service_account,
                        is_emergency=ch.is_emergency,
                        change_record_id=ch.change_record_id,
                        committed_at=ch.committed_at,
                        merged_at=ch.merged_at,
                        synced_at=ch.synced_at,
                        raw_payload=ch.raw_payload,
                    )
                    session.add(ch_row)
                    session.flush()
                    change_row_map[ch.id] = ch_row

                # Transition DETECTED -> ATTRIBUTING -> ATTRIBUTED or NEEDS_REVIEW
                self._store.transition_incident(
                    session,
                    inc,
                    IncidentStatus.ATTRIBUTING,
                    event_type="attribution_started",
                    actor=actor,
                    actor_role=actor_role,
                    payload={"searched_sources": attr_decision.searched_sources},
                    occurred_at=now_utc,
                )

                linked_change_id = (
                    change_row_map[attr_decision.change_event_ref].id
                    if attr_decision.change_event_ref and attr_decision.change_event_ref in change_row_map
                    else None
                )
                session.add(
                    AttributionRow(
                        incident_id=inc.id,
                        object_kind=attr_decision.object_kind,
                        object_name=attr_decision.object_name,
                        field=attr_decision.field,
                        previous_value=attr_decision.previous_value,
                        current_value=attr_decision.current_value,
                        change_event_id=linked_change_id,
                        mechanism_summary=attr_decision.mechanism_summary,
                        evidence_refs=attr_decision.evidence_refs,
                        ruled_out=[{"candidate": r.candidate, "reason": r.reason} for r in attr_decision.ruled_out],
                        missing_evidence=attr_decision.missing_evidence,
                        abstained=attr_decision.abstained,
                        confirmed_by_human=False,
                        created_at=now_utc,
                    )
                )

                if attr_decision.abstained:
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.NEEDS_REVIEW,
                        event_type="attribution_abstained",
                        actor=actor,
                        actor_role=actor_role,
                        payload={
                            "missing_evidence": attr_decision.missing_evidence,
                            "question": attr_decision.operator_question,
                        },
                        occurred_at=now_utc,
                        review_status=ReviewStatus.PENDING_CONFIRMATION,
                    )
                else:
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.ATTRIBUTED,
                        event_type="cause_attributed",
                        actor=actor,
                        actor_role=actor_role,
                        payload={
                            "object": f"{attr_decision.object_kind}/{attr_decision.object_name}",
                            "field": attr_decision.field,
                            "commit_sha": attr_decision.commit_sha,
                        },
                        occurred_at=now_utc,
                    )

                    # Decide stage: propose recovery ladder + pre-evaluate 8-guard Safety Chain
                    remediation_broken = bool((context.get("remediation_attempt") or {}).get("prior_revision_broken"))
                    proposals = propose_recovery_ladder(
                        attribution=attr_decision,
                        primary_service=primary_service,
                        pod_crash_only=pod_crash_only,
                        remediation_broken=remediation_broken,
                    )
                    target_change = next((c for c in changes if c.id == attr_decision.change_event_ref), None)
                    eval_time = ensure_utc(context["decision_time"]) if context.get("decision_time") else bundle["end_dt"]

                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.PLANNING,
                        event_type="plan_generated",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"ladder_steps": [p.ladder_step for p in proposals]},
                        occurred_at=now_utc,
                    )

                    blocked_self_heal = False
                    for prop in proposals:
                        idem_key = f"{inc.incident_key}:{prop.action_type}:{prop.target}"
                        safety_ctx = SafetyContext(
                            action_type=prop.action_type,
                            target=prop.target,
                            idempotency_key=idem_key,
                            is_idempotent=prop.is_idempotent,
                            is_reversible=prop.is_reversible,
                            dry_run=False,
                            now_utc=eval_time,
                            incident_autonomy=initial_autonomy,
                            kill_switch_active=False,
                            has_human_approval=False,
                            approved_by=None,
                            target_change=target_change,
                            all_target_changes=changes,
                            controllers=list(context.get("controllers") or []),
                            sync_windows=list(context.get("sync_windows") or []),
                        )
                        gate = evaluate_safety_chain(safety_ctx)
                        if gate.blocked_by_guard == "self_heal_ownership":
                            blocked_self_heal = True

                        plan_row = RemediationPlanRow(
                            incident_id=inc.id,
                            ladder_step=prop.ladder_step,
                            ladder_rank=prop.ladder_rank,
                            safety_verdicts=[
                                {"guard": v.guard_name, "passed": v.passed, "reason": v.reason, "details": v.details}
                                for v in gate.verdicts
                            ],
                            blocked_by_guard=gate.blocked_by_guard,
                            status="BLOCKED" if gate.blocked_by_guard in {"self_heal_ownership", "REVERT_CONFLICT"} else "PROPOSED",
                            created_at=now_utc,
                        )
                        session.add(plan_row)
                        session.flush()
                        session.add(
                            RemediationActionRow(
                                plan_id=plan_row.id,
                                incident_id=inc.id,
                                action_type=prop.action_type,
                                target=prop.target,
                                parameters={**prop.parameters, "remediation_broken": remediation_broken},
                                idempotency_key=idem_key,
                                is_idempotent=prop.is_idempotent,
                                is_reversible=prop.is_reversible,
                                dry_run=False,
                                approval_status="PENDING",
                                execution_status="PENDING",
                                saga_state={},
                                result_payload={},
                                created_at=now_utc,
                            )
                        )

                    if blocked_self_heal or remediation_broken:
                        self._store.transition_incident(
                            session,
                            inc,
                            IncidentStatus.ESCALATED,
                            event_type="incident_escalated",
                            actor=actor,
                            actor_role=actor_role,
                            payload={"reason": "Self-healing controller conflict or broken prior revision"},
                            occurred_at=now_utc,
                        )
                    else:
                        self._store.transition_incident(
                            session,
                            inc,
                            IncidentStatus.AWAITING_APPROVAL,
                            event_type="awaiting_approval",
                            actor=actor,
                            actor_role=actor_role,
                            payload={"reason": "Action held at safety gate awaiting human approval"},
                            occurred_at=now_utc,
                        )

                result_inc_id = inc.id

        return self.get_incident_detail(str(result_inc_id))

    def trigger_scenario(
        self,
        scenario_id: str,
        *,
        variant: str | None = None,
        corrected: bool = True,
        actor: str = "system",
        actor_role: str = "SRE On-Call",
    ) -> dict[str, Any]:
        bundle = load_fixture_bundle(self._fixtures_dir, scenario_id, variant=variant, corrected=corrected)
        return self.run_telemetry_bundle(
            bundle,
            actor=actor,
            actor_role=actor_role,
            scenario_ref=variant or scenario_id.upper(),
        )

    def recompute_slo(
        self,
        *,
        service: str,
        objective: float | None = None,
        window_days: int | None = None,
        exclusions_override: list[dict[str, Any]] | None = None,
    ) -> dict[str, Any]:
        """Recompute SLI, exclusions, budget, and 4 burn tiers from stored PostgreSQL data without re-ingesting."""
        now_utc = self._clock.now_utc()
        with self._sf() as session:
            with session.begin():
                slo_def = self._store.get_slo_definition(session, service)
                if slo_def is None:
                    raise NotFoundDomainError("ServiceSLO", service)

                if objective is not None:
                    slo_def.objective = float(objective)
                if window_days is not None:
                    slo_def.window_days = int(window_days)
                if exclusions_override is not None:
                    slo_def.exclusions_config = exclusions_override
                slo_def.updated_at = now_utc

                latest_eval = session.scalar(
                    select(SloEvaluationRow)
                    .join(IncidentRow, SloEvaluationRow.incident_id == IncidentRow.id)
                    .where(IncidentRow.service == service)
                    .order_by(SloEvaluationRow.evaluated_at.desc())
                )
                if latest_eval is None:
                    latest_eval = session.scalar(
                        select(SloEvaluationRow).order_by(SloEvaluationRow.evaluated_at.desc())
                    )
                if latest_eval is None:
                    raise NotFoundDomainError("SloEvaluation", service)

                assumption = dict(latest_eval.long_window_assumption or {})
                contingency = assumption.get("contingency_counts")
                if not contingency:
                    raise ConflictDomainError(
                        "MISSING_CONTINGENCY_DATA",
                        "Stored evaluation lacks contingency counts for recomputation.",
                        "Run a scenario or ingest observations first.",
                    )

                recomputed = evaluate_from_contingency(
                    service=service,
                    contingency=contingency,
                    objective=slo_def.objective,
                    window_days=slo_def.window_days,
                    budgeting_method=slo_def.budgeting_method,
                    exclusions=_exclusions_from_rows(slo_def.exclusions_config),
                    burn_tiers=_tiers_from_rows(slo_def.burn_tiers),
                    observed_window_minutes=float(assumption.get("observed_window_minutes", 5.0)),
                    prior_baseline_error_rate=float(assumption.get("prior_baseline_error_rate", 0.0)),
                    metric_path_sli=latest_eval.metric_path_sli,
                )

                new_eval = SloEvaluationRow(
                    incident_id=latest_eval.incident_id,
                    slo_definition_id=slo_def.id,
                    evaluation_mode=recomputed.budgeting_method,
                    raw_total=recomputed.raw_total,
                    raw_errors=recomputed.raw_errors,
                    excluded_counts=recomputed.excluded_counts,
                    user_visible_total=recomputed.user_visible_total,
                    user_visible_errors=recomputed.user_visible_errors,
                    user_visible_sli=recomputed.user_visible_sli,
                    metric_path_sli=recomputed.metric_path_sli,
                    discrepancy_pct=recomputed.discrepancy_pct,
                    burn_rates_by_tier={
                        f"tier_{b.tier}": {
                            "long": b.long_label,
                            "short": b.short_label,
                            "threshold": b.threshold_factor,
                            "long_burn": b.long_burn_rate,
                            "short_burn": b.short_burn_rate,
                            "firing": b.firing,
                            "reason": b.decision_reason,
                        }
                        for b in recomputed.burn_tiers
                    },
                    long_window_assumption=recomputed.long_window_assumption,
                    budget_remaining_pct=recomputed.budget_remaining_pct,
                    evaluated_at=now_utc,
                )
                session.add(new_eval)
                return _serialize_slo_eval(recomputed)

    def list_incidents(self, *, status: str | None = None, severity: str | None = None, service: str | None = None) -> list[dict[str, Any]]:
        with self._sf() as session:
            rows = self._store.list_incidents(session, status=status, severity=severity, service=service)
            return [
                {
                    "id": str(r.id),
                    "incident_key": r.incident_key,
                    "scenario_ref": r.scenario_ref,
                    "title": r.title,
                    "service": r.service,
                    "status": r.status,
                    "review_status": r.review_status,
                    "severity": r.severity,
                    "autonomy_level": r.autonomy_level,
                    "cause_removed": r.cause_removed,
                    "symptom_resolved": r.symptom_resolved,
                    "budget_consumed_pct": r.budget_consumed_pct,
                    "opened_at_utc": r.opened_at.isoformat(),
                    "opened_at_bst": format_bst(r.opened_at),
                    "closed_at_bst": format_bst(r.closed_at) if r.closed_at else None,
                }
                for r in rows
            ]

    def get_incident_detail(self, identifier: str) -> dict[str, Any]:
        with self._sf() as session:
            inc = self._store.resolve_incident_row(session, identifier)
            b = self._store.get_incident_bundle(session, inc.id)
            slo_ev = b["slo_evaluation"]
            attr = b["attribution"]
            return {
                "id": str(inc.id),
                "incident_key": inc.incident_key,
                "scenario_ref": inc.scenario_ref,
                "title": inc.title,
                "service": inc.service,
                "status": inc.status,
                "review_status": inc.review_status,
                "severity": inc.severity,
                "autonomy_level": inc.autonomy_level,
                "cause_removed": inc.cause_removed,
                "symptom_resolved": inc.symptom_resolved,
                "budget_consumed_pct": inc.budget_consumed_pct,
                "blast_radius": inc.blast_radius,
                "opened_at_utc": inc.opened_at.isoformat(),
                "opened_at_bst": format_bst(inc.opened_at),
                "closed_at_bst": format_bst(inc.closed_at) if inc.closed_at else None,
                "slo_evaluation": (
                    {
                        "raw_total": slo_ev.raw_total,
                        "raw_errors": slo_ev.raw_errors,
                        "excluded_counts": slo_ev.excluded_counts,
                        "user_visible_total": slo_ev.user_visible_total,
                        "user_visible_errors": slo_ev.user_visible_errors,
                        "user_visible_sli": slo_ev.user_visible_sli,
                        "metric_path_sli": slo_ev.metric_path_sli,
                        "discrepancy_pct": slo_ev.discrepancy_pct,
                        "burn_rates_by_tier": slo_ev.burn_rates_by_tier,
                        "budget_remaining_pct": slo_ev.budget_remaining_pct,
                        "long_window_assumption": slo_ev.long_window_assumption,
                    }
                    if slo_ev
                    else None
                ),
                "attribution": (
                    {
                        "id": str(attr.id),
                        "object_kind": attr.object_kind,
                        "object_name": attr.object_name,
                        "field": attr.field,
                        "previous_value": attr.previous_value,
                        "current_value": attr.current_value,
                        "mechanism_summary": attr.mechanism_summary,
                        "evidence_refs": attr.evidence_refs,
                        "ruled_out": attr.ruled_out,
                        "missing_evidence": attr.missing_evidence,
                        "abstained": attr.abstained,
                        "confirmed_by_human": attr.confirmed_by_human,
                    }
                    if attr
                    else None
                ),
                "evidence": [
                    {
                        "id": str(e.id),
                        "evidence_ref": e.evidence_ref,
                        "signal_type": e.signal_type,
                        "labels": e.labels,
                        "summary": e.summary,
                        "is_tainted": e.is_tainted,
                        "collected_at_bst": format_bst(e.collected_at),
                    }
                    for e in b["evidence"]
                ],
                "changes": [
                    {
                        "id": str(c.id),
                        "change_ref": c.change_ref,
                        "source": c.source,
                        "object_kind": c.object_kind,
                        "object_name": c.object_name,
                        "field": c.field,
                        "previous_value": c.previous_value,
                        "current_value": c.current_value,
                        "commit_sha": c.commit_sha,
                        "author": c.author,
                        "merged_by": c.merged_by,
                        "service_account": c.service_account,
                        "is_emergency": c.is_emergency,
                        "change_record_id": c.change_record_id,
                        "committed_at_bst": format_bst(c.committed_at),
                    }
                    for c in b["changes"]
                ],
                "plans": [
                    {
                        "id": str(p.id),
                        "ladder_step": p.ladder_step,
                        "ladder_rank": p.ladder_rank,
                        "safety_verdicts": p.safety_verdicts,
                        "blocked_by_guard": p.blocked_by_guard,
                        "status": p.status,
                    }
                    for p in b["plans"]
                ],
                "actions": [
                    {
                        "id": str(a.id),
                        "plan_id": str(a.plan_id),
                        "action_type": a.action_type,
                        "target": a.target,
                        "parameters": a.parameters,
                        "idempotency_key": a.idempotency_key,
                        "approval_status": a.approval_status,
                        "approved_by": a.approved_by,
                        "execution_status": a.execution_status,
                        "result_payload": a.result_payload,
                    }
                    for a in b["actions"]
                ],
                "audit_events": [
                    {
                        "id": str(ev.id),
                        "sequence_no": ev.sequence_no,
                        "event_type": ev.event_type,
                        "actor": ev.actor,
                        "actor_role": ev.actor_role,
                        "payload": ev.payload,
                        "occurred_at_bst": format_bst(ev.occurred_at),
                    }
                    for ev in b["events"]
                ],
            }

    def confirm_or_correct_attribution(
        self,
        identifier: str,
        *,
        action: str,  # confirm | correct | decline
        actor: str,
        actor_role: str,
        reason: str,
        corrected_claim: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        now_utc = self._clock.now_utc()
        with self._sf() as session:
            with session.begin():
                inc = self._store.resolve_incident_row(session, identifier)
                attr = session.scalar(
                    select(AttributionRow)
                    .where(AttributionRow.incident_id == inc.id)
                    .order_by(AttributionRow.created_at.desc())
                )
                if action == "decline":
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.NEEDS_REVIEW,
                        event_type="attribution_declined",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"reason": reason},
                        occurred_at=now_utc,
                        review_status=ReviewStatus.DECLINED,
                    )
                elif action == "correct":
                    if not corrected_claim:
                        raise ConflictDomainError("VALIDATION_ERROR", "corrected_claim is required when action='correct'.")
                    orig = (
                        {
                            "object_kind": attr.object_kind,
                            "object_name": attr.object_name,
                            "field": attr.field,
                            "previous_value": attr.previous_value,
                            "current_value": attr.current_value,
                        }
                        if attr
                        else {}
                    )
                    session.add(
                        OperatorCorrectionRow(
                            incident_id=inc.id,
                            correction_type="attribution",
                            original_claim=orig,
                            corrected_claim={**corrected_claim, "service": inc.service},
                            operator_name=actor,
                            operator_role=actor_role,
                            reason=reason,
                            reused_count=0,
                            created_at=now_utc,
                        )
                    )
                    if attr:
                        attr.object_kind = corrected_claim.get("object_kind", attr.object_kind)
                        attr.object_name = corrected_claim.get("object_name", attr.object_name)
                        attr.field = corrected_claim.get("field", attr.field)
                        attr.abstained = False
                        attr.confirmed_by_human = True
                    target_st = (
                        IncidentStatus.ATTRIBUTED
                        if IncidentStatus(inc.status) in {IncidentStatus.NEEDS_REVIEW, IncidentStatus.ATTRIBUTING}
                        else IncidentStatus(inc.status)
                    )
                    if target_st != IncidentStatus(inc.status):
                        self._store.transition_incident(
                            session,
                            inc,
                            target_st,
                            event_type="attribution_corrected",
                            actor=actor,
                            actor_role=actor_role,
                            payload={"reason": reason, "corrected_claim": corrected_claim},
                            occurred_at=now_utc,
                            review_status=ReviewStatus.CORRECTED,
                        )
                else:
                    if attr:
                        attr.confirmed_by_human = True
                    inc.review_status = ReviewStatus.CONFIRMED.value
                    self._store.append_event_in_session(
                        session,
                        DomainEvent(
                            stream_type="incident",
                            stream_id=inc.id,
                            event_type="attribution_confirmed",
                            actor=actor,
                            actor_role=actor_role,
                            payload={"reason": reason},
                            occurred_at=now_utc,
                        ),
                    )
                inc_id = inc.id
        return self.get_incident_detail(str(inc_id))

    def record_approval(
        self,
        identifier: str,
        *,
        action_id: str | None,
        decision: str,  # approve | reject | escalate
        actor: str,
        actor_role: str,
        reason: str,
    ) -> dict[str, Any]:
        now_utc = self._clock.now_utc()
        with self._sf() as session:
            with session.begin():
                inc = self._store.resolve_incident_row(session, identifier)
                if action_id:
                    try:
                        act_uuid = uuid.UUID(action_id)
                    except ValueError as exc:
                        raise NotFoundDomainError("RemediationAction", action_id) from exc
                    act = session.get(RemediationActionRow, act_uuid)
                    if act is None or act.incident_id != inc.id:
                        raise NotFoundDomainError("RemediationAction", action_id)
                else:
                    act = session.scalar(
                        select(RemediationActionRow)
                        .where(RemediationActionRow.incident_id == inc.id)
                        .order_by(RemediationActionRow.created_at.asc())
                    )
                    if act is None:
                        raise NotFoundDomainError("RemediationAction", "default")

                if decision == "approve":
                    act.approval_status = "APPROVED"
                    act.approved_by = actor
                    self._store.append_event_in_session(
                        session,
                        DomainEvent(
                            stream_type="incident",
                            stream_id=inc.id,
                            event_type="action_approved",
                            actor=actor,
                            actor_role=actor_role,
                            payload={"action_id": str(act.id), "reason": reason},
                            occurred_at=now_utc,
                        ),
                    )
                elif decision == "reject":
                    act.approval_status = "REJECTED"
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.PLANNING,
                        event_type="action_rejected",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"action_id": str(act.id), "reason": reason},
                        occurred_at=now_utc,
                    )
                else:
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.ESCALATED,
                        event_type="incident_escalated",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"reason": reason},
                        occurred_at=now_utc,
                    )
                inc_id = inc.id
        return self.get_incident_detail(str(inc_id))

    def execute_action(
        self,
        identifier: str,
        *,
        action_id: str | None,
        idempotency_key: str,
        dry_run: bool,
        actor: str,
        actor_role: str,
    ) -> tuple[int, dict[str, Any]]:
        """Execute approved action enforcing exact Steps 2-5 of API Validation Order."""
        now_utc = self._clock.now_utc()
        with self._sf() as session:
            with session.begin():
                # Step 2: Identifier resolution (404)
                inc = self._store.resolve_incident_row(session, identifier)
                if action_id:
                    try:
                        act_uuid = uuid.UUID(action_id)
                    except ValueError as exc:
                        raise NotFoundDomainError("RemediationAction", action_id) from exc
                    act = session.get(RemediationActionRow, act_uuid)
                    if act is None or act.incident_id != inc.id:
                        raise NotFoundDomainError("RemediationAction", action_id)
                else:
                    act = session.scalar(
                        select(RemediationActionRow)
                        .where(RemediationActionRow.incident_id == inc.id)
                        .order_by(RemediationActionRow.created_at.asc())
                    )
                    if act is None:
                        raise NotFoundDomainError("RemediationAction", "default")

                # Step 3: Idempotency check BEFORE approval & state checks (works even if VERIFYING/RESOLVED)
                replay = self._store.lookup_idempotency(
                    session,
                    idempotency_key=idempotency_key,
                    incident_id=inc.id,
                    actor=actor,
                    actor_role=actor_role,
                    occurred_at=now_utc,
                )
                if replay is not None:
                    return replay

                # Step 4: Safety gate (human recency, emergency, self-heal, approval)
                changes = list(
                    session.scalars(select(ChangeEventRow).where(ChangeEventRow.incident_id == inc.id)).all()
                )
                change_records = [
                    ChangeEventRecord(
                        id=c.change_ref,
                        source=c.source,
                        object_kind=c.object_kind,
                        object_name=c.object_name,
                        field=c.field,
                        previous_value=c.previous_value,
                        current_value=c.current_value,
                        commit_sha=c.commit_sha,
                        author=c.author,
                        merged_by=c.merged_by,
                        service_account=c.service_account,
                        committed_at=ensure_utc(c.committed_at),
                        message=str((c.raw_payload or {}).get("message", "")),
                        is_emergency=c.is_emergency,
                        change_record_id=c.change_record_id,
                    )
                    for c in changes
                ]
                target_ref = str((act.parameters or {}).get("change_event", ""))
                target_ch = next((c for c in change_records if c.id == target_ref), None)
                ctx_meta = (inc.blast_radius or {}).get("context") or {}
                eval_now = ensure_utc(ctx_meta["decision_time"]) if ctx_meta.get("decision_time") else now_utc

                gate = evaluate_safety_chain(
                    SafetyContext(
                        action_type=act.action_type,
                        target=act.target,
                        idempotency_key=idempotency_key,
                        is_idempotent=act.is_idempotent,
                        is_reversible=act.is_reversible,
                        dry_run=dry_run,
                        now_utc=eval_now,
                        incident_autonomy=AutonomyLevel(inc.autonomy_level),
                        kill_switch_active=(inc.autonomy_level == AutonomyLevel.L0.value),
                        has_human_approval=(act.approval_status == "APPROVED"),
                        approved_by=act.approved_by,
                        target_change=target_ch,
                        all_target_changes=change_records,
                        controllers=list(ctx_meta.get("controllers") or []),
                        sync_windows=list(ctx_meta.get("sync_windows") or []),
                    )
                )
                if not gate.allowed:
                    self._store.append_event_in_session(
                        session,
                        DomainEvent(
                            stream_type="incident",
                            stream_id=inc.id,
                            event_type="action_refused",
                            actor=actor,
                            actor_role=actor_role,
                            payload={
                                "guard": gate.blocked_by_guard,
                                "code": gate.failure_code,
                                "reason": gate.failure_message,
                            },
                            occurred_at=now_utc,
                        ),
                        emit_outbox=False,
                    )
                    session.commit()
                    raise ConflictDomainError(
                        gate.failure_code or "SAFETY_GATE_REFUSED",
                        gate.failure_message or "Action blocked by safety chain.",
                        gate.failure_detail or "",
                    )

                # Step 5: State preconditions (must be in AWAITING_APPROVAL or PLANNING or EXECUTING)
                if not dry_run:
                    current_st = IncidentStatus(inc.status)
                    if current_st not in {IncidentStatus.AWAITING_APPROVAL, IncidentStatus.PLANNING}:
                        raise ConflictDomainError(
                            "INVALID_STATE_TRANSITION",
                            f"Cannot execute action while incident is in '{current_st.value}'.",
                            f"Current status '{current_st.value}' retained.",
                        )
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.EXECUTING,
                        event_type="action_executing",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"action_id": str(act.id), "idempotency_key": idempotency_key},
                        occurred_at=now_utc,
                    )

                result = self._remediation.execute_action(
                    action_type=act.action_type,
                    target=act.target,
                    parameters={**(act.parameters or {}), "human_approved": act.approval_status == "APPROVED"},
                    dry_run=dry_run,
                    idempotency_key=idempotency_key,
                )
                act.dry_run = dry_run
                act.result_payload = result
                act.executed_at = now_utc

                if dry_run:
                    act.execution_status = "DRY_RUN_OK"
                    resp_body = {"status": "dry_run_ok", "incident_status": inc.status, "result": result, "replayed": False}
                    self._store.save_idempotency(
                        session,
                        idempotency_key=idempotency_key,
                        scope=f"incident:{inc.id}",
                        request_payload={"action_id": str(act.id), "dry_run": dry_run},
                        status_code=200,
                        response_body=resp_body,
                    )
                    return 200, resp_body

                if result.get("status") == "failed":
                    act.execution_status = "FAILED"
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.ESCALATED,
                        event_type="remediation_failed",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"result": result},
                        occurred_at=now_utc,
                    )
                else:
                    act.execution_status = "EXECUTED"
                    inc.cause_removed = bool(result.get("cause_removed", True))
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.VERIFYING,
                        event_type="action_executed",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"result": result},
                        occurred_at=now_utc,
                    )

                resp_body = {
                    "status": act.execution_status.lower(),
                    "incident_status": inc.status,
                    "result": result,
                    "replayed": False,
                }
                self._store.save_idempotency(
                    session,
                    idempotency_key=idempotency_key,
                    scope=f"incident:{inc.id}",
                    request_payload={"action_id": str(act.id), "dry_run": dry_run},
                    status_code=200,
                    response_body=resp_body,
                )
                return 200, resp_body

    def record_verification(
        self,
        identifier: str,
        *,
        post_action_error_rate: float,
        post_action_retry_ratio: float = 0.0,
        hold_elapsed_seconds: int = 120,
        actor: str,
        actor_role: str,
    ) -> dict[str, Any]:
        now_utc = self._clock.now_utc()
        with self._sf() as session:
            with session.begin():
                inc = self._store.resolve_incident_row(session, identifier)
                if IncidentStatus(inc.status) != IncidentStatus.VERIFYING:
                    raise ConflictDomainError(
                        "INVALID_STATE_TRANSITION",
                        f"Verification requires VERIFYING state; current state is '{inc.status}'.",
                    )
                slo_def = self._store.get_slo_definition(session, inc.service)
                ver = evaluate_two_part_verification(
                    cause_removed=inc.cause_removed,
                    post_action_error_rate=post_action_error_rate,
                    objective=slo_def.objective if slo_def else 0.999,
                    post_action_retry_ratio=post_action_retry_ratio,
                    hold_elapsed_seconds=hold_elapsed_seconds,
                )
                inc.cause_removed = ver.cause_removed
                inc.symptom_resolved = ver.symptom_resolved
                self._store.append_event_in_session(
                    session,
                    DomainEvent(
                        stream_type="incident",
                        stream_id=inc.id,
                        event_type="verification_recorded",
                        actor=actor,
                        actor_role=actor_role,
                        payload={
                            "cause_removed": ver.cause_removed,
                            "symptom_resolved": ver.symptom_resolved,
                            "retry_storm_detected": ver.retry_storm_detected,
                            "note": ver.note,
                        },
                        occurred_at=now_utc,
                    ),
                )
                if not ver.symptom_resolved:
                    self._store.transition_incident(
                        session,
                        inc,
                        IncidentStatus.PLANNING,
                        event_type="verification_failed_replan",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"next_action_hint": ver.next_action_hint, "note": ver.note},
                        occurred_at=now_utc,
                    )
                return {
                    "incident_status": inc.status,
                    "cause_removed": ver.cause_removed,
                    "symptom_resolved": ver.symptom_resolved,
                    "hold_satisfied": ver.hold_satisfied,
                    "retry_storm_detected": ver.retry_storm_detected,
                    "next_action_hint": ver.next_action_hint,
                    "note": ver.note,
                }

    def close_incident(
        self,
        identifier: str,
        *,
        actor: str,
        actor_role: str,
        summary: str,
        budget_consumed_pct: float | None = None,
    ) -> dict[str, Any]:
        now_utc = self._clock.now_utc()
        with self._sf() as session:
            with session.begin():
                inc = self._store.resolve_incident_row(session, identifier)
                slo_ev = session.scalar(
                    select(SloEvaluationRow)
                    .where(SloEvaluationRow.incident_id == inc.id)
                    .order_by(SloEvaluationRow.evaluated_at.desc())
                )
                consumed = (
                    budget_consumed_pct
                    if budget_consumed_pct is not None
                    else (round(100.0 - slo_ev.budget_remaining_pct, 4) if slo_ev else (inc.budget_consumed_pct or 0.0))
                )
                self._store.transition_incident(
                    session,
                    inc,
                    IncidentStatus.RESOLVED,
                    event_type="incident_closed",
                    actor=actor,
                    actor_role=actor_role,
                    payload={"summary": summary, "budget_consumed_pct": consumed},
                    occurred_at=now_utc,
                    budget_consumed_pct=consumed,
                )
                inc_id = inc.id
        return self.get_incident_detail(str(inc_id))

    def generate_pir(self, identifier: str, *, actor: str, actor_role: str) -> dict[str, Any]:
        now_utc = self._clock.now_utc()
        with self._sf() as session:
            with session.begin():
                inc = self._store.resolve_incident_row(session, identifier)
                b = self._store.get_incident_bundle(session, inc.id)
                attr = b["attribution"]
                attr_dict = (
                    {
                        "object_kind": attr.object_kind,
                        "object_name": attr.object_name,
                        "field": attr.field,
                        "previous_value": attr.previous_value,
                        "current_value": attr.current_value,
                        "mechanism_summary": attr.mechanism_summary,
                    }
                    if attr
                    else None
                )
                domain_events = self._store.list_events(inc.id)
                pir_doc = build_post_incident_review(
                    incident_key=inc.incident_key,
                    title=inc.title,
                    service=inc.service,
                    severity=inc.severity,
                    budget_consumed_pct=inc.budget_consumed_pct or 0.0,
                    blast_radius=inc.blast_radius,
                    attribution=attr_dict,
                    events=domain_events,
                    corrections_count=len(b["corrections"]),
                )
                existing = b["pir"]
                if existing is None:
                    existing = PostIncidentReviewRow(
                        incident_id=inc.id,
                        summary=pir_doc.summary,
                        timeline=pir_doc.timeline,
                        root_cause=pir_doc.root_cause,
                        impact=pir_doc.impact,
                        lessons_learned=pir_doc.lessons_learned,
                        calibration_snapshot=pir_doc.calibration_snapshot,
                        generated_at=now_utc,
                    )
                    session.add(existing)
                else:
                    existing.summary = pir_doc.summary
                    existing.timeline = pir_doc.timeline
                    existing.root_cause = pir_doc.root_cause
                    existing.impact = pir_doc.impact
                    existing.lessons_learned = pir_doc.lessons_learned
                    existing.calibration_snapshot = pir_doc.calibration_snapshot
                    existing.generated_at = now_utc
                self._store.append_event_in_session(
                    session,
                    DomainEvent(
                        stream_type="incident",
                        stream_id=inc.id,
                        event_type="pir_generated",
                        actor=actor,
                        actor_role=actor_role,
                        payload={"summary": pir_doc.summary},
                        occurred_at=now_utc,
                    ),
                    emit_outbox=False,
                )
                return {
                    "incident_id": str(inc.id),
                    "summary": pir_doc.summary,
                    "timeline": pir_doc.timeline,
                    "root_cause": pir_doc.root_cause,
                    "impact": pir_doc.impact,
                    "lessons_learned": pir_doc.lessons_learned,
                    "calibration_snapshot": pir_doc.calibration_snapshot,
                    "generated_at_bst": format_bst(now_utc),
                }
