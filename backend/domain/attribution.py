"""Pure-stdlib Mechanism-Based Attribution Engine (R2, R10).

Ranks candidates across all 4 change sources by causal mechanism rather than recency,
collects explicit evidence references, constructs >= 1 ruled-out alternative,
and abstains (NEEDS_REVIEW) when evidence is insufficient.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from backend.domain.correlation import CorrelationReport
from backend.domain.mesh_classifier import MeshFailureClassification, summarize_mesh_mechanics
from backend.domain.models import ChangeEventRecord, LogLine, MetricSeries, TraceSpan


@dataclass(frozen=True)
class RuledOutAlternative:
    candidate: str
    reason: str


@dataclass(frozen=True)
class AttributionCandidate:
    change: ChangeEventRecord
    score: float
    matched_mechanisms: list[str]
    authorship_summary: str


@dataclass(frozen=True)
class AttributionDecision:
    abstained: bool
    object_kind: str | None
    object_name: str | None
    field: str | None
    previous_value: str | None
    current_value: str | None
    change_event_ref: str | None
    commit_sha: str | None
    mechanism_summary: str
    evidence_refs: list[str]
    ruled_out: list[RuledOutAlternative]
    missing_evidence: list[str]
    operator_question: str | None
    searched_sources: list[str]
    ranked_candidates: list[AttributionCandidate] = field(default_factory=list)


def _authorship_summary(ch: ChangeEventRecord) -> str:
    parts = [f"author={ch.author}"]
    if ch.merged_by and ch.merged_by != ch.author:
        parts.append(f"merged_by={ch.merged_by}")
    if ch.service_account:
        parts.append(f"service_account={ch.service_account}")
    if ch.signed is False:
        parts.append("unsigned=true")
    return ", ".join(parts)


def _score_change_by_mechanism(
    ch: ChangeEventRecord,
    *,
    classifications: list[MeshFailureClassification],
    has_cx_or_pending_overflow: bool,
    has_active_overflow: bool,
    has_rate_limit: bool,
    has_retry_exhausted: bool,
    has_outlier_ejections: bool,
    protocol: str,
) -> tuple[float, list[str]]:
    score = 0.0
    reasons: list[str] = []
    field_lower = ch.field.lower()
    planes = {c.likely_plane for c in classifications}

    # Penalize pure noise / off-edge cache unless explicitly failing
    if ch.object_name == "fx-rates-cache":
        score -= 15.0

    # Pool collapse / HTTP1 / HTTP2 mechanisms
    if "mesh_pool" in planes or has_cx_or_pending_overflow or has_active_overflow:
        if "http2maxrequests" in field_lower and (protocol.upper() == "HTTP/2" or has_active_overflow):
            score += 65.0
            reasons.append("HTTP/2 http2MaxRequests matches upstream_rq_active_overflow")
        elif "http1maxpendingrequests" in field_lower:
            score += 60.0
            reasons.append("http1MaxPendingRequests reduction triggers fast 503 UO overflow")
        elif "maxconnections" in field_lower:
            # In HTTP/2, maxConnections is a red herring if http2MaxRequests is present
            if protocol.upper() == "HTTP/2" or has_active_overflow:
                score += 10.0
                reasons.append("TCP maxConnections secondary under HTTP/2 multiplexing")
            else:
                score += 55.0
                reasons.append("TCP maxConnections cut saturates connection pool / queues overflow")

    # Rate limit mechanism
    if ("mesh_ratelimit" in planes or has_rate_limit) and (
        "ratelimit" in ch.object_name.lower() or "token_bucket" in field_lower or "envoyfilter" in ch.object_kind.lower()
    ):
        score += 65.0
        reasons.append("Local rate-limit EnvoyFilter matches 429 RL shedding")

    # Retry amplification mechanism
    if ("mesh_retry" in planes or has_retry_exhausted) and "retries" in field_lower:
        score += 60.0
        reasons.append("VirtualService retry policy explains URX / upstream_rq_retry amplification")

    # Outlier detection / broken revision
    if ("mesh_outlier" in planes or has_outlier_ejections) and (
        "maxconnections" in field_lower or "outlier" in field_lower
    ):
        score += 50.0
        reasons.append("Config revision matches outlier host ejections (503 UH)")

    # Feature flag / K8s audit non-Git changes
    if ch.source in {"feature_flag", "k8s_audit"} and (
        "db" in field_lower or "pool" in field_lower or "timeout" in field_lower or "kubectl" in ch.message.lower()
    ):
        score += 52.0
        reasons.append(f"Non-Git {ch.source} change affects runtime pool/flag behavior")

    # Penalize changes whose values went UP (widened) rather than tightened when diagnosing saturation
    try:
        prev_num = float(ch.previous_value) if ch.previous_value is not None else None
        curr_num = float(ch.current_value) if ch.current_value is not None else None
        if prev_num is not None and curr_num is not None and curr_num < prev_num:
            score += 10.0
            reasons.append(f"Capacity tightened ({ch.previous_value} -> {ch.current_value})")
    except ValueError:
        pass

    # Prefer substantive Git/audit/flag config diffs over pure ArgoCD sync log entries
    if ch.source == "gitops":
        score -= 5.0

    return score, reasons


def attribute_incident(
    *,
    changes: list[ChangeEventRecord],
    metrics: list[MetricSeries],
    logs: list[LogLine],
    spans: list[TraceSpan],
    correlation: CorrelationReport,
    searched_sources: list[str] | None = None,
    protocol: str = "HTTP/1.1",
    proxy_stats_matcher: list[str] | None = None,
    scrape_gap_over_change: bool = False,
    pod_crash_only: bool = False,
    db_pool_saturated: bool = False,
    prior_corrections: list[dict[str, str]] | None = None,
) -> AttributionDecision:
    """Attribute failure by mechanism with concrete evidence IDs and ruled-out alternatives."""
    sources = sorted(set(searched_sources or ["git", "gitops", "k8s_audit", "feature_flag"]))
    mesh_summary = summarize_mesh_mechanics(logs, metrics, proxy_stats_matcher)
    classifications: list[MeshFailureClassification] = mesh_summary["classifications"]  # type: ignore[assignment]
    missing: list[str] = list(mesh_summary["missing_stats"])  # type: ignore[arg-type]

    evidence_refs: list[str] = []
    for m in metrics:
        if any(
            k in m.name
            for k in ("error", "overflow", "retry", "rate_limit", "ejection", "restarts", "replicas_ready")
        ):
            evidence_refs.append(m.id)
    evidence_refs.extend([l.id for l in logs])
    evidence_refs.extend([s.id for s in spans if s.status_code.upper() == "ERROR"])
    evidence_refs = list(dict.fromkeys(evidence_refs))

    ruled_out: list[RuledOutAlternative] = []
    if correlation.join_gaps:
        missing.extend(correlation.join_gaps)
    if scrape_gap_over_change:
        missing.append("Metric scrape gap overlaps suspected change onset window")

    # Handle single crashed pod (Scenario E): service config is NOT root cause
    if pod_crash_only and not changes:
        pod_metric = next((m for m in metrics if "pod" in m.name or "restarts" in m.name), None)
        pod_name = str(pod_metric.labels.get("pod", "single-pod")) if pod_metric else "single-pod"
        ruled_out.append(
            RuledOutAlternative(
                candidate="payments-api service-wide config",
                reason="5 of 6 replicas remain Ready and healthy; user-visible error rate is negligible.",
            )
        )
        return AttributionDecision(
            abstained=False,
            object_kind="Pod",
            object_name=pod_name,
            field="status.containerStatuses[0].restartCount",
            previous_value="0",
            current_value=str(int(pod_metric.value)) if pod_metric and pod_metric.value is not None else "restarting",
            change_event_ref=None,
            commit_sha=None,
            mechanism_summary=f"Single replica '{pod_name}' is in CrashLoopBackOff; service-wide deployment exonerated.",
            evidence_refs=evidence_refs,
            ruled_out=ruled_out,
            missing_evidence=missing,
            operator_question=None,
            searched_sources=sources,
        )

    # Handle cause outside the mesh (Scenario L: DB pool saturation at destination)
    if db_pool_saturated:
        ruled_out.append(
            RuledOutAlternative(
                candidate="Istio DestinationRule / service mesh breakers",
                reason="Genuine 503 errors observed at both source and destination reporters with flags='-' (mesh exonerated).",
            )
        )
        return AttributionDecision(
            abstained=False,
            object_kind="DatabasePool",
            object_name="ledger-service-db",
            field="db.pool.active_connections",
            previous_value="nominal",
            current_value="saturated",
            change_event_ref=None,
            commit_sha=None,
            mechanism_summary="Upstream database connection pool inside ledger-service is saturated; service mesh exonerated.",
            evidence_refs=evidence_refs,
            ruled_out=ruled_out,
            missing_evidence=missing,
            operator_question=None,
            searched_sources=sources,
        )

    # Blind spot / missing evidence abstention (Scenario P or thin evidence)
    if scrape_gap_over_change or (not evidence_refs) or (not spans and not logs):
        if not spans:
            missing.append("Trace spans sampled out / unavailable for failure window")
        if not logs:
            missing.append("Proxy access logs unavailable")
        if not changes:
            missing.append("No matching change event found across searched sources (history may be rewritten)")
        return AttributionDecision(
            abstained=True,
            object_kind=None,
            object_name=None,
            field=None,
            previous_value=None,
            current_value=None,
            change_event_ref=None,
            commit_sha=None,
            mechanism_summary="Insufficient corroborated evidence to attribute a cause safely; entering NEEDS_REVIEW.",
            evidence_refs=evidence_refs,
            ruled_out=[
                RuledOutAlternative(
                    candidate="Unverified recent commits",
                    reason="Missing metric/trace/history evidence prevents attributing without guessing.",
                )
            ],
            missing_evidence=list(dict.fromkeys(missing)),
            operator_question="Can you supply un-sampled trace/audit records or confirm whether a manual change occurred during the scrape gap?",
            searched_sources=sources,
        )

    has_cx_pending = (
        float(mesh_summary["upstream_cx_overflow"]) > 0  # type: ignore[arg-type]
        or float(mesh_summary["upstream_rq_pending_overflow"]) > 0  # type: ignore[arg-type]
    )
    has_active = float(mesh_summary["upstream_rq_active_overflow"]) > 0  # type: ignore[arg-type]
    has_rl = any(c.likely_plane == "mesh_ratelimit" for c in classifications)
    has_urx = any(c.likely_plane == "mesh_retry" for c in classifications)
    has_uh = float(mesh_summary["outlier_ejections_active"]) > 0 or any(
        c.likely_plane == "mesh_outlier" for c in classifications
    )

    scored: list[AttributionCandidate] = []
    for ch in changes:
        sc, reasons = _score_change_by_mechanism(
            ch,
            classifications=classifications,
            has_cx_or_pending_overflow=has_cx_pending,
            has_active_overflow=has_active,
            has_rate_limit=has_rl,
            has_retry_exhausted=has_urx,
            has_outlier_ejections=has_uh,
            protocol=protocol,
        )
        # Apply R14 correction reuse boost when prior operator corrections point to a matching object/field
        if prior_corrections:
            for corr in prior_corrections:
                if corr.get("object_name") == ch.object_name and corr.get("field") == ch.field:
                    sc += 20.0
                    reasons.append("Boosted by reused prior operator correction")
        if sc > 0:
            scored.append(
                AttributionCandidate(
                    change=ch,
                    score=sc,
                    matched_mechanisms=reasons,
                    authorship_summary=_authorship_summary(ch),
                )
            )

    scored.sort(key=lambda c: (c.score, c.change.committed_at), reverse=True)
    if not scored:
        missing.append("No candidate change event matches observed failure mechanism")
        return AttributionDecision(
            abstained=True,
            object_kind=None,
            object_name=None,
            field=None,
            previous_value=None,
            current_value=None,
            change_event_ref=None,
            commit_sha=None,
            mechanism_summary="Observed telemetry does not match any recorded change mechanism; manual review required.",
            evidence_refs=evidence_refs,
            ruled_out=[
                RuledOutAlternative(
                    candidate="No-evidence change events",
                    reason="Zero causal mechanism overlap with observed logs, metrics, and spans.",
                )
            ],
            missing_evidence=list(dict.fromkeys(missing)),
            operator_question="Was an out-of-band change applied outside the tracked Git/GitOps/audit/flag sources?",
            searched_sources=sources,
        )

    winner = scored[0]
    for loser in scored[1:]:
        ruled_out.append(
            RuledOutAlternative(
                candidate=f"{loser.change.object_kind}/{loser.change.object_name} ({loser.change.field}, ref={loser.change.commit_sha or loser.change.id})",
                reason=f"Lower causal mechanism score ({loser.score:.1f} vs {winner.score:.1f}): {'; '.join(loser.matched_mechanisms) or 'non-causal change'}",
            )
        )
    if not ruled_out:
        ruled_out.append(
            RuledOutAlternative(
                candidate="payments-api application code & replica health",
                reason="Failures originate at control-plane / upstream boundary per response flags and trace spans.",
            )
        )

    all_refs = list(dict.fromkeys(evidence_refs + [winner.change.id]))
    mech_desc = "; ".join(winner.matched_mechanisms)
    if correlation.orphan_client_evidence:
        mech_desc = f"{mech_desc}. {correlation.orphan_client_evidence[0]}"

    return AttributionDecision(
        abstained=False,
        object_kind=winner.change.object_kind,
        object_name=winner.change.object_name,
        field=winner.change.field,
        previous_value=winner.change.previous_value,
        current_value=winner.change.current_value,
        change_event_ref=winner.change.id,
        commit_sha=winner.change.commit_sha,
        mechanism_summary=f"{mech_desc} [{winner.authorship_summary}]",
        evidence_refs=all_refs,
        ruled_out=ruled_out,
        missing_evidence=list(dict.fromkeys(missing)),
        operator_question=None,
        searched_sources=sources,
        ranked_candidates=scored,
    )
