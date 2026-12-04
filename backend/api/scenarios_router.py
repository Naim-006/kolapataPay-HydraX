"""Scenario replay router triggering the 8-stage pipeline from fixture bundles."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any
import uuid

from fastapi import APIRouter, Depends
from pydantic import BaseModel, Field

from backend.api.deps import get_incident_service
from backend.application.service import IncidentCommandService
from backend.auth.dependencies import AuthenticatedUser, require_perm
from backend.domain.models import ChangeEventRecord, LogLine, MetricSeries, RequestObservation

router = APIRouter(prefix="/scenarios", tags=["scenarios"])


class RunScenarioRequest(BaseModel):
    variant: str | None = None
    corrected: bool = True


class CustomScenarioRequest(BaseModel):
    title: str = Field(min_length=3, max_length=200)
    service: str = Field(default="payments-api", min_length=2, max_length=128)
    error_rate: float = Field(default=0.14, ge=0.0, le=1.0)
    total_requests: int = Field(default=1000, ge=50, le=100000)
    response_flags: str = Field(default="UO", max_length=32)
    log_message: str = Field(
        default="upstream_cx_overflow: Envoy connection pool exhausted while calling ledger-service",
        min_length=3,
        max_length=1000,
    )
    changed_object: str = Field(default="payments-api-dest-rule", max_length=128)
    changed_field: str = Field(default="maxConnections", max_length=128)
    previous_value: str = Field(default="200", max_length=128)
    new_value: str = Field(default="20", max_length=128)
    author: str = Field(default="ci-gitops", max_length=128)
    is_emergency: bool = False
    commit_sha: str | None = Field(default=None, max_length=64)
    create_real_commit: bool = True


@router.post("/custom")
def run_custom_scenario(
    payload: CustomScenarioRequest,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("scenarios:run")),
) -> dict[str, Any]:
    """Ingest a user-defined custom telemetry & change bundle into PostgreSQL."""
    now = datetime.now(timezone.utc)
    start_dt = now - timedelta(minutes=5)
    err_count = max(1, int(round(payload.total_requests * payload.error_rate)))
    ok_count = max(0, payload.total_requests - err_count)

    # Represent request volume compactly (100 samples) preserving exact error_rate ratio
    sample_total = 100
    sample_err = max(1, min(sample_total, int(round(sample_total * payload.error_rate))))
    observations = [
        RequestObservation(
            id=f"REQ-ERR-{i}",
            timestamp=start_dt + timedelta(seconds=i * 2),
            route="/v1/payments",
            service=payload.service,
            outcome="503" if payload.response_flags in {"UO", "UH", "UC"} else "504",
            latency_ms=850.0 if payload.response_flags == "UT" else 42.0,
        )
        for i in range(sample_err)
    ] + [
        RequestObservation(
            id=f"REQ-OK-{i}",
            timestamp=start_dt + timedelta(seconds=i * 2),
            route="/v1/payments",
            service=payload.service,
            outcome="200",
            latency_ms=28.0,
        )
        for i in range(sample_total - sample_err)
    ]

    metric_name = (
        "envoy_cluster_upstream_cx_overflow"
        if payload.response_flags == "UO"
        else "istio_requests_total_5xx"
    )
    metrics = [
        MetricSeries(
            id="MET-CUSTOM-1",
            name=metric_name,
            labels={
                "service": payload.service,
                "response_flags": payload.response_flags,
                "ok_count": str(ok_count),
                "err_count": str(err_count),
            },
            window_start=start_dt,
            window_end=now,
            value=float(err_count),
        )
    ]
    logs = [
        LogLine(
            id="LOG-CUSTOM-1",
            timestamp=now - timedelta(minutes=2),
            service=payload.service,
            level="ERROR",
            message=payload.log_message,
            response_flags=None if payload.response_flags == "NONE" else payload.response_flags,
            upstream_cluster=f"outbound|80||{payload.service}.kolapata.svc.cluster.local",
        )
    ]
    object_kind = "DestinationRule" if payload.changed_field == "maxConnections" else "ConfigMap"
    object_name = payload.changed_object or payload.service
    resolved_sha = (payload.commit_sha or "").strip() or None
    if not resolved_sha:
        from backend.adapters.changes.github_client import (
            create_gitops_config_commit,
            fetch_github_commits,
        )
        from backend.config import get_settings

        settings = get_settings()
        if payload.create_real_commit and settings.github_token.strip():
            created = create_gitops_config_commit(
                repo=settings.github_repo,
                branch=settings.github_branch,
                token=settings.github_token,
                object_kind=object_kind,
                object_name=object_name,
                field=payload.changed_field,
                previous_value=payload.previous_value,
                current_value=payload.new_value,
                author=payload.author,
            )
            if created:
                resolved_sha = str(created["full_sha"])
        if not resolved_sha:
            _, recent = fetch_github_commits(
                settings.github_repo,
                limit=1,
                token=settings.github_token,
            )
            if recent:
                resolved_sha = str(recent[0].get("full_sha") or recent[0].get("sha") or "")
        if not resolved_sha:
            resolved_sha = uuid.uuid4().hex[:8]

    changes = [
        ChangeEventRecord(
            id=f"CHG-{uuid.uuid4().hex[:6].upper()}",
            source="gitops" if not payload.is_emergency else "k8s_audit",
            object_kind=object_kind,
            object_name=object_name,
            field=payload.changed_field,
            previous_value=payload.previous_value,
            current_value=payload.new_value,
            commit_sha=resolved_sha,
            author=payload.author,
            merged_by=payload.author,
            service_account=None,
            committed_at=now - timedelta(minutes=6),
            is_emergency=payload.is_emergency,
            change_record_id="EMERGENCY-CUSTOM-01" if payload.is_emergency else None,
        )
    ]
    bundle = {
        "title": payload.title,
        "service": payload.service,
        "start_dt": start_dt,
        "end_dt": now,
        "observations": observations,
        "metrics": metrics,
        "logs": logs,
        "spans": [],
        "changes": changes,
        "counters": [],
        "context": {
            "protocol": "HTTP/1.1",
            "controllers": [],
            "sync_windows": [],
        },
    }
    return svc.run_telemetry_bundle(
        bundle,
        actor=user.email,
        actor_role=user.role.value,
        primary_service=payload.service,
        scenario_ref="CUSTOM",
    )


@router.post("/{scenario_id}/run")
def run_scenario(
    scenario_id: str,
    payload: RunScenarioRequest | None = None,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("scenarios:run")),
) -> dict[str, Any]:
    req = payload or RunScenarioRequest()
    return svc.trigger_scenario(
        scenario_id,
        variant=req.variant,
        corrected=req.corrected,
        actor=user.email,
        actor_role=user.role.value,
    )
