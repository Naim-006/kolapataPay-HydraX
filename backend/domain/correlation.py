"""Pure-stdlib Cross-Signal Correlation & Orphan CLIENT Span Detector (R9)."""
from __future__ import annotations

from dataclasses import dataclass, field

from backend.domain.models import LogLine, TraceSpan


@dataclass(frozen=True)
class CorrelatedTraceEvidence:
    trace_id: str
    root_service: str
    client_services: list[str]
    server_services: list[str]
    orphan_client_spans: list[str]
    log_ids: list[str]
    span_ids: list[str]
    join_status: str  # joined | orphan_client_span | gap


@dataclass(frozen=True)
class CorrelationReport:
    correlated_traces: list[CorrelatedTraceEvidence]
    orphan_client_evidence: list[str]
    join_gaps: list[str]
    correlated_services: list[str]
    total_joined: int


def normalize_span_status_code(span: TraceSpan) -> int | None:
    """Normalize OTel semantic convention drift (`http.status_code` vs `http.response.status_code`)."""
    raw = span.attributes.get("http.response.status_code") or span.attributes.get("http.status_code")
    if raw is None:
        return None
    try:
        return int(raw)
    except (TypeError, ValueError):
        return None


def correlate_signals(
    *,
    logs: list[LogLine],
    spans: list[TraceSpan],
    expected_downstream: str | None = None,
) -> CorrelationReport:
    """Join logs and spans by trace_id / request_id and surface orphan CLIENT spans & join gaps."""
    spans_by_trace: dict[str, list[TraceSpan]] = {}
    for sp in spans:
        spans_by_trace.setdefault(sp.trace_id, []).append(sp)

    logs_by_trace: dict[str, list[LogLine]] = {}
    join_gaps: list[str] = []
    for lg in logs:
        if lg.trace_id:
            logs_by_trace.setdefault(lg.trace_id, []).append(lg)
            if lg.trace_id not in spans_by_trace:
                join_gaps.append(
                    f"Log {lg.id} references trace_id={lg.trace_id} with no matching spans (sampled out or dropped)"
                )
        else:
            join_gaps.append(f"Log {lg.id} on {lg.service} lacks trace_id for trace join")

    all_trace_ids = sorted(set(spans_by_trace.keys()) | set(logs_by_trace.keys()))
    correlated: list[CorrelatedTraceEvidence] = []
    orphan_evidence: list[str] = []
    services_seen: set[str] = set()

    for tid in all_trace_ids:
        t_spans = spans_by_trace.get(tid, [])
        t_logs = logs_by_trace.get(tid, [])
        client_svcs = [s.service for s in t_spans if s.span_kind.upper() == "CLIENT"]
        server_svcs = [s.service for s in t_spans if s.span_kind.upper() == "SERVER"]
        for s in t_spans:
            services_seen.add(s.service)

        orphans: list[str] = []
        for sp in t_spans:
            if sp.span_kind.upper() == "CLIENT" and sp.status_code.upper() == "ERROR":
                has_child_server = any(
                    child.parent_span_id == sp.span_id and child.span_kind.upper() == "SERVER"
                    for child in t_spans
                )
                if not has_child_server:
                    orphans.append(sp.id)
                    target_hint = expected_downstream or str(sp.attributes.get("peer.service", "downstream"))
                    orphan_evidence.append(
                        f"Orphan CLIENT span {sp.id} on {sp.service} (trace {tid}): no child SERVER span from {target_hint}"
                    )

        join_status = "orphan_client_span" if orphans else ("joined" if t_spans else "gap")
        root_service = t_spans[0].service if t_spans else (t_logs[0].service if t_logs else "unknown")

        correlated.append(
            CorrelatedTraceEvidence(
                trace_id=tid,
                root_service=root_service,
                client_services=sorted(set(client_svcs)),
                server_services=sorted(set(server_svcs)),
                orphan_client_spans=orphans,
                log_ids=[l.id for l in t_logs],
                span_ids=[s.id for s in t_spans],
                join_status=join_status,
            )
        )

    return CorrelationReport(
        correlated_traces=correlated,
        orphan_client_evidence=orphan_evidence,
        join_gaps=join_gaps,
        correlated_services=sorted(services_seen),
        total_joined=sum(1 for c in correlated if c.join_status in {"joined", "orphan_client_span"}),
    )
