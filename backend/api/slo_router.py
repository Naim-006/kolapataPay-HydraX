"""SLO configuration, live recomputation, 72h evaluation, OpenSLO export, observations & revisions."""
from __future__ import annotations

from typing import Any
import uuid

from fastapi import APIRouter, Depends, Query
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.adapters.persistence.orm import (
    ChangeEventRow,
    EvidenceItemRow,
    IncidentRow,
    SloDefinitionRow,
    SloEvaluationRow,
)
from backend.api.deps import get_incident_service
from backend.application.fixture_loader import load_fixture_bundle
from backend.application.service import IncidentCommandService
from backend.auth.dependencies import AuthenticatedUser, get_current_user, get_db, require_perm
from backend.domain.models import NotFoundDomainError, format_bst
from backend.domain.openslo_export import export_openslo_yaml, export_prometheus_rules_yaml
from backend.domain.slo_72h import evaluate_72h_counters

router = APIRouter(tags=["slo-and-telemetry"])


class SloConfigUpdate(BaseModel):
    service: str = Field(default="payments-api", min_length=1)
    objective: float | None = Field(default=None, gt=0.0, lt=1.0)
    window_days: int | None = Field(default=None, ge=1, le=90)
    exclusions: list[dict[str, Any]] | None = None


class SloRecomputeRequest(BaseModel):
    service: str = Field(default="payments-api", min_length=1)
    objective: float | None = Field(default=None, gt=0.0, lt=1.0)
    window_days: int | None = Field(default=None, ge=1, le=90)
    exclusions: list[dict[str, Any]] | None = None


@router.put("/slo/config")
def update_slo_config(
    payload: SloConfigUpdate,
    svc: IncidentCommandService = Depends(get_incident_service),
    _user: AuthenticatedUser = Depends(require_perm("slo:configure")),
) -> dict[str, Any]:
    return svc.recompute_slo(
        service=payload.service,
        objective=payload.objective,
        window_days=payload.window_days,
        exclusions_override=payload.exclusions,
    )


@router.post("/slo/recompute")
def recompute_slo(
    payload: SloRecomputeRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    _user: AuthenticatedUser = Depends(require_perm("slo:recompute")),
) -> dict[str, Any]:
    return svc.recompute_slo(
        service=payload.service,
        objective=payload.objective,
        window_days=payload.window_days,
        exclusions_override=payload.exclusions,
    )


@router.get("/slo/72h/{service}")
def get_slo_72h(
    service: str,
    scenario: str = Query(default="I"),
    variant: str | None = Query(default=None),
    budgeting_method: str = Query(default="occurrences"),
    svc: IncidentCommandService = Depends(get_incident_service),
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    slo_def = session.scalar(select(SloDefinitionRow).where(SloDefinitionRow.service == service))
    objective = slo_def.objective if slo_def else 0.999
    bundle = load_fixture_bundle(svc._fixtures_dir, scenario, variant=variant, corrected=True)
    if not bundle["counters"]:
        raise NotFoundDomainError("CounterSeries72h", variant or scenario)
    res = evaluate_72h_counters(
        service=service,
        counters=bundle["counters"],
        objective=objective,
        budgeting_method=budgeting_method,
    )
    return {
        "service": res.service,
        "points_evaluated": res.points_evaluated,
        "budgeting_method": res.budgeting_method,
        "objective": res.objective,
        "availability_sli": res.availability_sli,
        "timeslice_good_ratio": res.timeslice_good_ratio,
        "p99_latency_ms": res.p99_latency_ms,
        "latency_sli_target_ms": res.latency_sli_target_ms,
        "latency_slo_breached": res.latency_slo_breached,
        "scrape_gaps": [
            {"series": g.series_name, "start": g.start_index, "end": g.end_index, "duration_minutes": g.duration_minutes, "alert": g.alert_message}
            for g in res.scrape_gaps
        ],
        "counter_resets": [
            {"series": r.series_name, "index": r.point_index, "prev": r.previous_value, "reset_to": r.reset_to_value}
            for r in res.counter_resets
        ],
        "merchants": [
            {
                "merchant_id": m.merchant_id,
                "total": m.total_requests,
                "failed": m.failed_requests,
                "sli": m.sli,
                "recent_window_sli": m.recent_window_sli,
                "firing_isolated_outage": m.firing_isolated_outage,
            }
            for m in res.merchant_breakdowns
        ],
        "routes": [
            {
                "route": r.route,
                "total": r.total_requests,
                "failed": r.failed_requests,
                "sli": r.sli,
                "low_traffic_guarded": r.low_traffic_guarded,
                "note": r.note,
            }
            for r in res.route_breakdowns
        ],
        "firing_tier": res.firing_tier,
        "burn_tiers": [
            {"tier": b.tier, "long": b.long_label, "short": b.short_label, "long_burn": b.long_burn_rate, "short_burn": b.short_burn_rate, "firing": b.firing}
            for b in res.burn_tiers
        ],
    }


@router.get("/slo/export")
def export_slo(
    service: str = Query(default="payments-api"),
    format: str = Query(default="openslo"),
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> PlainTextResponse:
    slo_def = session.scalar(select(SloDefinitionRow).where(SloDefinitionRow.service == service))
    objective = slo_def.objective if slo_def else 0.999
    measured_at = slo_def.measured_at if slo_def else "gateway-edge"
    window_days = slo_def.window_days if slo_def else 30
    method = slo_def.budgeting_method if slo_def else "occurrences"
    if format.lower() == "prometheus":
        body = export_prometheus_rules_yaml(service=service, objective=objective)
    else:
        body = export_openslo_yaml(
            service=service,
            measured_at=measured_at,
            objective=objective,
            window_days=window_days,
            budgeting_method=method,
        )
    return PlainTextResponse(content=body, media_type="application/yaml")


@router.get("/observations")
def list_observations(
    incident_id: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    stmt = select(EvidenceItemRow).order_by(EvidenceItemRow.collected_at.desc()).limit(limit)
    if incident_id:
        try:
            inc_uid = uuid.UUID(incident_id)
        except ValueError as exc:
            raise NotFoundDomainError("Incident", incident_id) from exc
        stmt = stmt.where(EvidenceItemRow.incident_id == inc_uid)
    rows = session.scalars(stmt).all()
    return {
        "count": len(rows),
        "items": [
            {
                "id": str(r.id),
                "incident_id": str(r.incident_id),
                "evidence_ref": r.evidence_ref,
                "signal_type": r.signal_type,
                "labels": r.labels,
                "summary": r.summary,
                "is_tainted": r.is_tainted,
                "collected_at_bst": format_bst(r.collected_at),
            }
            for r in rows
        ],
    }


@router.get("/revisions")
def list_revisions(
    object_name: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    stmt = select(ChangeEventRow).order_by(ChangeEventRow.committed_at.desc()).limit(limit)
    if object_name:
        stmt = stmt.where(ChangeEventRow.object_name == object_name)
    rows = session.scalars(stmt).all()
    return {
        "count": len(rows),
        "revisions": [
            {
                "id": str(r.id),
                "change_ref": r.change_ref,
                "source": r.source,
                "object_kind": r.object_kind,
                "object_name": r.object_name,
                "field": r.field,
                "previous_value": r.previous_value,
                "current_value": r.current_value,
                "commit_sha": r.commit_sha,
                "author": r.author,
                "merged_by": r.merged_by,
                "service_account": r.service_account,
                "is_emergency": r.is_emergency,
                "change_record_id": r.change_record_id,
                "committed_at_bst": format_bst(r.committed_at),
            }
            for r in rows
        ],
    }


_EDGE_PATH_SERVICES = {
    "gateway-edge",
    "payments-api",
    "ledger-service",
    "kyc-service",
    "fx-rates-service",
}


@router.get("/slo/services")
def list_slo_services(
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    """Return live PostgreSQL-backed SLO definitions, latest evaluations & open incident counts."""
    defs = session.scalars(select(SloDefinitionRow).order_by(SloDefinitionRow.service.asc())).all()
    open_incidents = session.scalars(
        select(IncidentRow).where(IncidentRow.status != "RESOLVED")
    ).all()
    eval_rows = session.scalars(
        select(SloEvaluationRow).order_by(SloEvaluationRow.evaluated_at.desc())
    ).all()

    latest_eval_by_def: dict[uuid.UUID, SloEvaluationRow] = {}
    for ev in eval_rows:
        if ev.slo_definition_id and ev.slo_definition_id not in latest_eval_by_def:
            latest_eval_by_def[ev.slo_definition_id] = ev

    open_by_service: dict[str, int] = {}
    for inc in open_incidents:
        open_by_service[inc.service] = open_by_service.get(inc.service, 0) + 1

    services_out: list[dict[str, Any]] = []
    default_burn_tiers: list[dict[str, Any]] = []
    for d in defs:
        if not default_burn_tiers and d.burn_tiers:
            default_burn_tiers = list(d.burn_tiers)
        ev = latest_eval_by_def.get(d.id)
        open_cnt = open_by_service.get(d.service, 0)
        burn_rates = ev.burn_rates_by_tier if ev else {}
        sli_val = float(ev.user_visible_sli) if ev else 1.0
        budget_rem = float(ev.budget_remaining_pct) if ev else 100.0
        burn_5m = float(burn_rates.get("5m", 0.0)) if isinstance(burn_rates, dict) else 0.0
        burn_1h = float(burn_rates.get("1h", 0.0)) if isinstance(burn_rates, dict) else 0.0
        services_out.append(
            {
                "service": d.service,
                "measured_at": d.measured_at,
                "on_edge_path": d.service in _EDGE_PATH_SERVICES,
                "objective": d.objective,
                "window_days": d.window_days,
                "budgeting_method": d.budgeting_method,
                "exclusions_config": d.exclusions_config,
                "burn_tiers": d.burn_tiers,
                "open_incidents": open_cnt,
                "sli": sli_val,
                "budget_remaining_pct": budget_rem,
                "burn_rate_5m": burn_5m,
                "burn_rate_1h": burn_1h,
                "evaluated_at_bst": format_bst(ev.evaluated_at) if ev else format_bst(d.updated_at),
            }
        )

    return {
        "services": services_out,
        "burn_tiers": default_burn_tiers,
        "count": len(services_out),
    }
