"""Clean JSON schema loader for compact, corrected, and advanced telemetry payloads.

Parses by schema keys rather than scenario IDs so any --seed or renamed IDs work identically.
"""
from __future__ import annotations

from datetime import datetime, timedelta
import json
from pathlib import Path
from typing import Any

from backend.domain.models import (
    ChangeEventRecord,
    LogLine,
    MetricSeries,
    NotFoundDomainError,
    RequestObservation,
    TraceSpan,
    ensure_utc,
)


def resolve_fixture_path(fixtures_dir: str | Path, scenario_id: str, variant: str | None = None, corrected: bool = True) -> Path:
    base = Path(fixtures_dir)
    if variant:
        p = base / "advanced" / "variants" / f"{variant}.json"
        if p.exists():
            return p
        raise NotFoundDomainError("ScenarioVariant", variant)

    sid = scenario_id.strip().upper()
    candidates: list[Path] = []
    if corrected:
        candidates.append(base / "corrected" / f"scenario-{sid}.compact.json")
    candidates.extend(
        [
            base / f"scenario-{sid}.compact.json",
            base / "advanced" / f"scenario-{sid}.json",
        ]
    )
    for c in candidates:
        if c.exists():
            return c
    raise NotFoundDomainError("Scenario", scenario_id)


def parse_telemetry_bundle(raw: dict[str, Any]) -> dict[str, Any]:
    """Normalize Part I compact/corrected OR Part II advanced JSON into domain objects."""
    window = raw.get("window") or {}
    start_str = window.get("start")
    end_str = window.get("end")
    end_dt = ensure_utc(end_str) if end_str else datetime(2026, 12, 2, 20, 5, 0, tzinfo=ensure_utc("2026-12-03T02:05:00+06:00").tzinfo)
    start_dt = ensure_utc(start_str) if start_str else (end_dt - timedelta(minutes=5))

    observations: list[RequestObservation] = []
    req_obs = raw.get("request_observations")
    if isinstance(req_obs, dict) and "columns" in req_obs and "rows" in req_obs:
        cols = list(req_obs["columns"])
        idx = {c: i for i, c in enumerate(cols)}
        for row_num, row in enumerate(req_obs["rows"], start=1):
            offset_sec = float(row[idx["timestamp"]]) if "timestamp" in idx else 0.0
            observations.append(
                RequestObservation(
                    id=f"REQ-{row_num:05d}",
                    timestamp=start_dt + timedelta(seconds=offset_sec),
                    route=str(row[idx["route"]]) if "route" in idx else "/v1/payments/charge",
                    service=str(row[idx["service"]]) if "service" in idx else "payments-api",
                    outcome=str(row[idx["outcome"]]) if "outcome" in idx else "success",
                    attempt_number=int(row[idx["attempt_number"]]) if "attempt_number" in idx else 1,
                    is_canary=bool(row[idx["is_canary"]]) if "is_canary" in idx else False,
                    mesh_rejected=bool(row[idx["mesh_rejected"]]) if "mesh_rejected" in idx else False,
                    latency_ms=float(row[idx["latency_ms"]]) if "latency_ms" in idx else 0.0,
                )
            )
    elif isinstance(req_obs, list):
        for row_num, item in enumerate(req_obs, start=1):
            observations.append(
                RequestObservation(
                    id=str(item.get("id", f"REQ-{row_num:05d}")),
                    timestamp=ensure_utc(item["timestamp"]),
                    route=str(item.get("route", "/v1/payments/charge")),
                    service=str(item.get("service", "payments-api")),
                    outcome=str(item.get("outcome", "success")),
                    attempt_number=int(item.get("attempt_number", 1)),
                    is_canary=bool(item.get("is_canary", False)),
                    mesh_rejected=bool(item.get("mesh_rejected", False)),
                    latency_ms=float(item.get("latency_ms", 0.0)),
                )
            )

    metrics: list[MetricSeries] = []
    for m in raw.get("metric_series", []):
        metrics.append(
            MetricSeries(
                id=str(m["id"]),
                name=str(m["name"]),
                labels={str(k): str(v) for k, v in (m.get("labels") or {}).items()},
                window_start=ensure_utc(m.get("window_start") or start_dt),
                window_end=ensure_utc(m.get("window_end") or end_dt),
                value=float(m["value"]) if m.get("value") is not None else None,
            )
        )

    logs: list[LogLine] = []
    for l in raw.get("log_lines", []):
        logs.append(
            LogLine(
                id=str(l["id"]),
                timestamp=ensure_utc(l["timestamp"]),
                service=str(l["service"]),
                level=str(l.get("level", "info")),
                message=str(l.get("message", "")),
                trace_id=l.get("trace_id"),
                response_flags=l.get("response_flags"),
                upstream_cluster=l.get("upstream_cluster"),
                request_id=l.get("request_id"),
                reporter=l.get("reporter"),
            )
        )

    spans: list[TraceSpan] = []
    for s in raw.get("trace_spans", []):
        spans.append(
            TraceSpan(
                id=str(s["id"]),
                trace_id=str(s["trace_id"]),
                span_id=str(s["span_id"]),
                parent_span_id=s.get("parent_span_id"),
                service=str(s["service"]),
                span_kind=str(s.get("span_kind", "INTERNAL")),
                status_code=str(s.get("status_code", "OK")),
                attributes=dict(s.get("attributes") or {}),
            )
        )

    changes: list[ChangeEventRecord] = []
    for idx, ch in enumerate(raw.get("config_revisions", []), start=1):
        changes.append(
            ChangeEventRecord(
                id=str(ch.get("id", f"CFG-{idx:03d}")),
                source="git",
                object_kind=str(ch.get("object_kind", "Config")),
                object_name=str(ch.get("object_name", "")),
                field=str(ch.get("field", "")),
                previous_value=str(ch["previous_value"]) if ch.get("previous_value") is not None else None,
                current_value=str(ch["current_value"]) if ch.get("current_value") is not None else None,
                commit_sha=ch.get("commit_sha"),
                author=str(ch.get("author", "unknown")),
                merged_by=ch.get("merged_by"),
                service_account=ch.get("service_account"),
                committed_at=ensure_utc(ch["committed_at"]),
                merged_at=ensure_utc(ch["merged_at"]) if ch.get("merged_at") else None,
                synced_at=ensure_utc(ch["synced_at"]) if ch.get("synced_at") else None,
                message=str(ch.get("message", "")),
                is_emergency=bool(ch.get("is_emergency", False)),
                change_record_id=ch.get("change_record"),
                signed=ch.get("signed"),
                raw_payload=dict(ch),
            )
        )
    for idx, ch in enumerate(raw.get("change_events", []), start=1):
        path = str(ch.get("path", ""))
        obj_name = path.split("/")[-1].replace(".yaml", "") if path else str(ch.get("flag", ch.get("app", "unknown")))
        obj_kind = "DestinationRule" if "destinationrule" in path.lower() else (
            "FeatureFlag" if ch.get("source") == "feature_flag" else (
                "ConfigMap" if ch.get("source") == "k8s_audit" else "Application"
            )
        )
        changes.append(
            ChangeEventRecord(
                id=str(ch.get("id", f"CHG-{idx:03d}")),
                source=str(ch.get("source", "git")),
                object_kind=str(ch.get("object_kind", obj_kind)),
                object_name=str(ch.get("object_name", obj_name)),
                field=str(ch.get("field", ch.get("flag", ch.get("event", "")))),
                previous_value=str(ch["previous"]) if ch.get("previous") is not None else None,
                current_value=str(ch["current"]) if ch.get("current") is not None else None,
                commit_sha=ch.get("sha") or ch.get("revision"),
                author=str(ch.get("author", ch.get("actor", ch.get("initiated_by", "unknown")))),
                merged_by=ch.get("merged_by"),
                service_account=ch.get("service_account"),
                committed_at=ensure_utc(ch["at"]),
                message=str(ch.get("message", "")),
                is_emergency=bool(ch.get("is_emergency", False)),
                change_record_id=ch.get("change_record"),
                signed=ch.get("signed"),
                raw_payload=dict(ch),
            )
        )

    return {
        "title": str(raw.get("title", "Service Mesh Incident")),
        "scenario": raw.get("scenario"),
        "reading": raw.get("reading", "part1"),
        "start_dt": start_dt,
        "end_dt": end_dt,
        "context": dict(raw.get("context") or {}),
        "observations": observations,
        "metrics": metrics,
        "logs": logs,
        "spans": spans,
        "changes": changes,
        "counters": list(raw.get("counters") or []),
    }


def load_fixture_bundle(fixtures_dir: str | Path, scenario_id: str, variant: str | None = None, corrected: bool = True) -> dict[str, Any]:
    path = resolve_fixture_path(fixtures_dir, scenario_id, variant=variant, corrected=corrected)
    raw = json.loads(path.read_text(encoding="utf-8"))
    return parse_telemetry_bundle(raw)
