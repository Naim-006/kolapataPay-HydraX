"""Pure-stdlib Blast Radius & Severity Assessment (R3)."""
from __future__ import annotations

from dataclasses import dataclass

from backend.domain.models import RequestObservation, Severity
from backend.domain.sli import SloEvaluationResult


@dataclass(frozen=True)
class BlastRadiusReport:
    affected_services: list[str]
    affected_routes: list[str]
    affected_pods: list[str]
    user_visible_errors: int
    user_visible_error_rate: float
    internal_failed_attempts: int
    internal_error_rate: float
    retry_amplification: float
    severity: Severity
    severity_reason: str


def compute_blast_radius_and_severity(
    *,
    slo_result: SloEvaluationResult,
    observations: list[RequestObservation],
    correlated_services: list[str],
    affected_pods: list[str] | None = None,
    abstained: bool = False,
    total_replicas: int | None = None,
    unhealthy_replicas: int | None = None,
) -> BlastRadiusReport:
    """Measure affected scope, separate retry amplification, and assign SEV-1..3 / UNATTRIBUTED."""
    pods = list(affected_pods or [])
    err_routes = sorted(
        {o.route for o in observations if o.outcome.lower() in {"error", "fail", "failed", "5xx"} and not o.is_canary and not o.mesh_rejected}
    )
    svcs = sorted(set(correlated_services) | {slo_result.service})

    if abstained:
        severity = Severity.UNATTRIBUTED
        reason = "Insufficient corroborated evidence; classified UNATTRIBUTED pending operator review."
    elif unhealthy_replicas is not None and total_replicas is not None and unhealthy_replicas == 1 and total_replicas >= 2 and slo_result.firing_tier is None:
        severity = Severity.SEV_2
        reason = f"Single crashed replica ({unhealthy_replicas}/{total_replicas}) isolated; no SLO burn breach."
    elif slo_result.firing_tier in {1, 2} or slo_result.user_visible_error_rate >= 0.01:
        severity = Severity.SEV_1
        reason = (
            f"User-visible error rate {slo_result.user_visible_error_rate:.2%} "
            f"(burn {slo_result.burn_rate_short:.1f}x, tier={slo_result.firing_tier}) on edge path."
        )
    elif slo_result.firing_tier in {3, 4} or slo_result.user_visible_error_rate >= 0.001:
        severity = Severity.SEV_2
        reason = f"Elevated edge error rate {slo_result.user_visible_error_rate:.2%} burning budget (tier={slo_result.firing_tier})."
    else:
        severity = Severity.SEV_3
        reason = f"Contained impact ({slo_result.user_visible_error_rate:.3%} user-visible error rate)."

    return BlastRadiusReport(
        affected_services=svcs,
        affected_routes=err_routes,
        affected_pods=pods,
        user_visible_errors=slo_result.user_visible_errors,
        user_visible_error_rate=slo_result.user_visible_error_rate,
        internal_failed_attempts=slo_result.internal_failed_attempts,
        internal_error_rate=slo_result.internal_error_rate,
        retry_amplification=slo_result.load_amplification,
        severity=severity,
        severity_reason=reason,
    )
