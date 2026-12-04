"""Pure-stdlib Service Mesh Failure Mode Classifier (response_flags x reporter, R10)."""
from __future__ import annotations

from dataclasses import dataclass

from backend.domain.models import LogLine, MetricSeries


@dataclass(frozen=True)
class MeshFailureClassification:
    failure_mode: str
    response_flags: str
    reporter: str
    likely_plane: str  # mesh_pool | mesh_ratelimit | mesh_outlier | mesh_retry | upstream_app_or_db | deadline
    discriminator_reason: str


def classify_response_flag(response_flags: str | None, reporter: str | None = None) -> MeshFailureClassification:
    """Classify Envoy/Istio response_flags x reporter per Section 17 Errata & R10."""
    flag = (response_flags or "-").strip().upper()
    rep = (reporter or "unknown").strip().lower()

    if flag == "UO":
        return MeshFailureClassification(
            failure_mode="upstream_overflow",
            response_flags="UO",
            reporter=rep,
            likely_plane="mesh_pool",
            discriminator_reason=(
                f"Envoy overflow flag UO at reporter={rep} indicates client/waypoint circuit-breaker overflow "
                "(http1MaxPendingRequests / http2MaxRequests / maxConnections), not application-code 503."
            ),
        )
    if flag == "UH":
        return MeshFailureClassification(
            failure_mode="no_healthy_upstream_ejected",
            response_flags="UH",
            reporter=rep,
            likely_plane="mesh_outlier",
            discriminator_reason=f"Envoy UH at reporter={rep} indicates outlier detection ejected upstream hosts.",
        )
    if flag == "UC":
        return MeshFailureClassification(
            failure_mode="upstream_connection_termination",
            response_flags="UC",
            reporter=rep,
            likely_plane="mesh_pool",
            discriminator_reason=f"Envoy UC at reporter={rep} indicates upstream connection reset/termination.",
        )
    if flag == "UT":
        return MeshFailureClassification(
            failure_mode="upstream_request_timeout",
            response_flags="UT",
            reporter=rep,
            likely_plane="deadline",
            discriminator_reason=f"Envoy UT (504) at reporter={rep} indicates upstream deadline exceeded.",
        )
    if flag == "URX":
        return MeshFailureClassification(
            failure_mode="retry_limit_exceeded",
            response_flags="URX",
            reporter=rep,
            likely_plane="mesh_retry",
            discriminator_reason=f"Envoy URX at reporter={rep} indicates retry attempt budget exhausted.",
        )
    if flag == "RL":
        return MeshFailureClassification(
            failure_mode="local_rate_limited",
            response_flags="RL",
            reporter=rep,
            likely_plane="mesh_ratelimit",
            discriminator_reason=f"Envoy RL (429) at reporter={rep} indicates local rate-limiter rejection.",
        )
    return MeshFailureClassification(
        failure_mode="application_or_dependency_error",
        response_flags=flag,
        reporter=rep,
        likely_plane="upstream_app_or_db",
        discriminator_reason=(
            f"No mesh breaker flag (flags={flag}) at reporter={rep}; indicates genuine upstream application or database failure."
        ),
    )


def summarize_mesh_mechanics(
    logs: list[LogLine],
    metrics: list[MetricSeries],
    proxy_stats_matcher_regexps: list[str] | None = None,
) -> dict[str, object]:
    """Summarize overflow, outlier, rate-limit, and missing Envoy stats evidence honestly."""
    classifications = [classify_response_flag(l.response_flags, l.reporter) for l in logs]
    metric_names = {m.name: float(m.value or 0.0) for m in metrics}

    cx_overflow = metric_names.get("envoy_cluster_upstream_cx_overflow", 0.0)
    rq_pending_overflow = metric_names.get("envoy_cluster_upstream_rq_pending_overflow", 0.0)
    rq_active_overflow = metric_names.get("envoy_cluster_upstream_rq_active_overflow", 0.0)
    outlier_ejections = metric_names.get("envoy_cluster_outlier_detection_ejections_active", 0.0)

    missing_stats: list[str] = []
    if proxy_stats_matcher_regexps is not None:
        joined = " ".join(proxy_stats_matcher_regexps)
        if "pending" not in joined and "envoy_cluster_upstream_rq_pending_overflow" not in metric_names:
            missing_stats.append("envoy_cluster_upstream_rq_pending_overflow (omitted by proxyStatsMatcher)")

    return {
        "classifications": classifications,
        "upstream_cx_overflow": cx_overflow,
        "upstream_rq_pending_overflow": rq_pending_overflow,
        "upstream_rq_active_overflow": rq_active_overflow,
        "outlier_ejections_active": outlier_ejections,
        "missing_stats": missing_stats,
    }
