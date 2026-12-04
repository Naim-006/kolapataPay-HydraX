"""Pure-stdlib Dual-Path SLI, Config-Driven Exclusions (Strategy+Spec), and 4-Tier Burn Rates (R1).

Zero external framework imports.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any, Protocol

from backend.domain.models import MetricSeries, RequestObservation

EDGE_PATH_SERVICES: frozenset[str] = frozenset(
    {"gateway-edge", "payments-api", "ledger-service", "kyc-service", "fx-rates-service"}
)
INTERNAL_ONLY_SERVICES: frozenset[str] = frozenset(
    {"fx-rates-cache", "settlement-service", "notification-service"}
)


def is_edge_service(service_id: str) -> bool:
    """Explicit edge-path check; prevents name-collision traps like fx-rates-service vs fx-rates-cache."""
    return service_id in EDGE_PATH_SERVICES


@dataclass(frozen=True)
class ExclusionRuleConfig:
    id: str
    enabled: bool
    description: str = ""
    match: dict[str, Any] = field(default_factory=dict)


class ExclusionSpec(Protocol):
    rule_id: str
    description: str

    def matches(self, obs: RequestObservation) -> bool: ...


@dataclass(frozen=True)
class FieldMatchExclusionSpec:
    rule_id: str
    description: str
    match: dict[str, Any]

    def matches(self, obs: RequestObservation) -> bool:
        for key, expected in self.match.items():
            if key == "is_canary" and bool(obs.is_canary) != bool(expected):
                return False
            elif key == "mesh_rejected" and bool(obs.mesh_rejected) != bool(expected):
                return False
            elif key == "attempt_number_gt" and not (obs.attempt_number > int(expected)):
                return False
            elif key == "service_not_in_edge" and is_edge_service(obs.service) == bool(expected):
                return False
        return bool(self.match)


@dataclass(frozen=True)
class ExclusionOutcome:
    rule_id: str
    enabled: bool
    removed_total: int
    removed_errors: int
    sli_without_this_rule: float
    explanation: str


@dataclass(frozen=True)
class BurnTierSpec:
    tier: int
    long_label: str
    short_label: str
    long_minutes: int
    short_minutes: int
    factor: float
    action: str = "page"


@dataclass(frozen=True)
class BurnTierDecision:
    tier: int
    long_label: str
    short_label: str
    threshold_factor: float
    long_burn_rate: float
    short_burn_rate: float
    firing: bool
    action: str
    decision_reason: str


@dataclass(frozen=True)
class SloEvaluationResult:
    service: str
    on_edge_path: bool
    objective: float
    window_days: int
    budgeting_method: str
    raw_total: int
    raw_errors: int
    raw_sli: float
    user_visible_total: int
    user_visible_errors: int
    user_visible_sli: float
    user_visible_error_rate: float
    metric_path_total: int | None
    metric_path_errors: int | None
    metric_path_sli: float | None
    discrepancy_pct: float
    excluded_counts: dict[str, int]
    exclusions_detail: list[ExclusionOutcome]
    canary_error_rate: float
    canary_total: int
    canary_errors: int
    shed_rate: float
    shed_count: int
    retry_attempts: int
    internal_total_attempts: int
    internal_failed_attempts: int
    internal_error_rate: float
    load_amplification: float
    budget_consumed_pct: float
    budget_remaining_pct: float
    burn_rate_short: float
    burn_tiers: list[BurnTierDecision]
    long_window_assumption: dict[str, Any]
    firing_tier: int | None


DEFAULT_EXCLUSIONS: tuple[ExclusionRuleConfig, ...] = (
    ExclusionRuleConfig(
        id="canary-route",
        enabled=True,
        description="Exclude canary rollout traffic from user-visible SLO burn",
        match={"is_canary": True},
    ),
    ExclusionRuleConfig(
        id="mesh-local-rate-limit",
        enabled=True,
        description="Exclude Envoy local rate-limiter 429/RL rejections",
        match={"mesh_rejected": True},
    ),
    ExclusionRuleConfig(
        id="retried-attempt",
        enabled=True,
        description="Exclude internal retry attempts (attempt_number > 1); charge user-visible outcome",
        match={"attempt_number_gt": 1},
    ),
    ExclusionRuleConfig(
        id="off-edge-service",
        enabled=True,
        description="Exclude internal off-edge services (settlement, notification, fx-rates-cache) from edge SLI",
        match={"service_not_in_edge": True},
    ),
)

DEFAULT_BURN_TIERS: tuple[BurnTierSpec, ...] = (
    BurnTierSpec(tier=1, long_label="1h", short_label="5m", long_minutes=60, short_minutes=5, factor=14.4),
    BurnTierSpec(tier=2, long_label="6h", short_label="30m", long_minutes=360, short_minutes=30, factor=6.0),
    BurnTierSpec(tier=3, long_label="1d", short_label="2h", long_minutes=1440, short_minutes=120, factor=3.0),
    BurnTierSpec(tier=4, long_label="3d", short_label="6h", long_minutes=4320, short_minutes=360, factor=1.0),
)


def _safe_sli(total: int, errors: int) -> float:
    if total <= 0:
        return 1.0
    return max(0.0, min(1.0, (total - errors) / total))


def _is_error_outcome(outcome: str) -> bool:
    return outcome.lower() in {"error", "fail", "failed", "5xx", "503", "504"}


def _evaluate_filtered(
    observations: list[RequestObservation],
    specs: list[FieldMatchExclusionSpec],
) -> tuple[int, int, dict[str, tuple[int, int]]]:
    """Return (remaining_total, remaining_errors, per_rule_removed(total, errors))."""
    per_rule: dict[str, list[int]] = {s.rule_id: [0, 0] for s in specs}
    rem_total = 0
    rem_errors = 0
    for obs in observations:
        err = _is_error_outcome(obs.outcome)
        matched_id: str | None = None
        for spec in specs:
            if spec.matches(obs):
                matched_id = spec.rule_id
                break
        if matched_id is not None:
            per_rule[matched_id][0] += 1
            if err:
                per_rule[matched_id][1] += 1
        else:
            rem_total += 1
            if err:
                rem_errors += 1
    return rem_total, rem_errors, {k: (v[0], v[1]) for k, v in per_rule.items()}


def compute_metric_path_counts(
    metrics: list[MetricSeries],
) -> tuple[int | None, int | None, int, int]:
    """Extract (total_requests, error_requests, retry_count, rate_limited_count) from MetricSeries."""
    total_vals: list[int] = []
    error_vals: list[int] = []
    retry_total = 0
    upstream_rq_total = 0
    rate_limited = 0

    for m in metrics:
        val = int(m.value or 0)
        if m.name == "http_requests_total" and "rollout" not in m.labels:
            total_vals.append(val)
        elif m.name == "http_requests_errors_total" and "rollout" not in m.labels:
            error_vals.append(val)
        elif m.name == "envoy_cluster_upstream_rq_retry":
            retry_total += val
        elif m.name == "envoy_cluster_upstream_rq_total":
            upstream_rq_total += val
        elif m.name in {"envoy_http_local_rate_limited", "envoy_http_local_rate_limit_enforced"}:
            rate_limited = max(rate_limited, val)

    metric_total = max(total_vals) if total_vals else (upstream_rq_total if upstream_rq_total > 0 else None)
    metric_errors = sum(error_vals) if error_vals else None
    return metric_total, metric_errors, retry_total, rate_limited


def evaluate_burn_tiers(
    *,
    short_error_rate: float,
    objective: float,
    observed_window_minutes: float,
    prior_baseline_error_rate: float = 0.0,
    tiers: list[BurnTierSpec] | tuple[BurnTierSpec, ...] = DEFAULT_BURN_TIERS,
) -> tuple[list[BurnTierDecision], int | None, dict[str, Any]]:
    """Evaluate all 4 multi-window burn tiers and disclose long-window extrapolation assumptions."""
    error_budget_rate = max(1e-9, 1.0 - objective)
    short_burn = short_error_rate / error_budget_rate
    extrapolated_tiers: list[str] = []
    decisions: list[BurnTierDecision] = []
    firing_tier: int | None = None

    for t in tiers:
        if observed_window_minutes >= t.long_minutes:
            long_err = short_error_rate
            long_source = "measured"
        else:
            covered_ratio = max(0.0, min(1.0, observed_window_minutes / t.long_minutes))
            long_err = (short_error_rate * covered_ratio) + (prior_baseline_error_rate * (1.0 - covered_ratio))
            long_source = "extrapolated"
            extrapolated_tiers.append(t.long_label)

        long_burn = long_err / error_budget_rate
        firing = (long_burn >= t.factor) and (short_burn >= t.factor)
        if firing and firing_tier is None:
            firing_tier = t.tier

        if firing:
            reason = (
                f"FIRING ({t.action}): long {t.long_label}={long_burn:.2f}x and "
                f"short {t.short_label}={short_burn:.2f}x both >= {t.factor:.1f}x"
            )
        else:
            reason = (
                f"NOT_FIRING: long {t.long_label}={long_burn:.2f}x ({long_source}), "
                f"short {t.short_label}={short_burn:.2f}x vs threshold {t.factor:.1f}x"
            )

        decisions.append(
            BurnTierDecision(
                tier=t.tier,
                long_label=t.long_label,
                short_label=t.short_label,
                threshold_factor=t.factor,
                long_burn_rate=round(long_burn, 4),
                short_burn_rate=round(short_burn, 4),
                firing=firing,
                action=t.action,
                decision_reason=reason,
            )
        )

    assumption = {
        "observed_window_minutes": observed_window_minutes,
        "prior_baseline_error_rate": prior_baseline_error_rate,
        "extrapolated_windows": extrapolated_tiers,
        "disclosure": (
            f"Observed {observed_window_minutes:.1f}m window; longer windows ({', '.join(extrapolated_tiers)}) "
            f"extrapolated assuming {prior_baseline_error_rate:.2%} prior baseline error rate."
            if extrapolated_tiers
            else "All evaluation windows directly covered by observed telemetry."
        ),
    }
    return decisions, firing_tier, assumption


def build_contingency_counts(observations: list[RequestObservation]) -> dict[str, dict[str, int]]:
    """Aggregate observations into an exact contingency table for lossless PostgreSQL recomputation."""
    buckets: dict[str, dict[str, int]] = {}
    for obs in observations:
        key = (
            f"{int(bool(obs.is_canary))}_"
            f"{int(bool(obs.mesh_rejected))}_"
            f"{int(obs.attempt_number > 1)}_"
            f"{int(not is_edge_service(obs.service))}"
        )
        entry = buckets.setdefault(key, {"total": 0, "errors": 0})
        entry["total"] += 1
        if _is_error_outcome(obs.outcome):
            entry["errors"] += 1
    return buckets


def evaluate_from_contingency(
    *,
    service: str,
    contingency: dict[str, dict[str, int]],
    objective: float = 0.999,
    window_days: int = 30,
    budgeting_method: str = "occurrences",
    exclusions: list[ExclusionRuleConfig] | tuple[ExclusionRuleConfig, ...] = DEFAULT_EXCLUSIONS,
    burn_tiers: list[BurnTierSpec] | tuple[BurnTierSpec, ...] = DEFAULT_BURN_TIERS,
    observed_window_minutes: float = 5.0,
    prior_baseline_error_rate: float = 0.0,
    metric_path_sli: float | None = None,
) -> SloEvaluationResult:
    """Recompute exact SLI, per-rule exclusions, budget, and 4 burn tiers from stored contingency counts."""
    synthetic_obs: list[RequestObservation] = []
    # Reconstruct exact counts without scanning 30k individual rows by looping only over <=8 buckets
    # Wait: compute directly over the <=8 bucket entries in O(1)!
    raw_total = sum(v["total"] for v in contingency.values())
    raw_errors = sum(v["errors"] for v in contingency.values())
    raw_sli = _safe_sli(raw_total, raw_errors)

    def _bucket_matches_rule(key: str, rule: ExclusionRuleConfig) -> bool:
        parts = [int(x) for x in key.split("_")]
        c_flag = bool(parts[0]) if len(parts) > 0 else False
        m_flag = bool(parts[1]) if len(parts) > 1 else False
        r_flag = bool(parts[2]) if len(parts) > 2 else False
        o_flag = bool(parts[3]) if len(parts) > 3 else False
        for k, expected in rule.match.items():
            if k == "is_canary" and c_flag != bool(expected):
                return False
            elif k == "mesh_rejected" and m_flag != bool(expected):
                return False
            elif k == "attempt_number_gt" and r_flag != (int(expected) >= 1):
                return False
            elif k == "service_not_in_edge" and o_flag != bool(expected):
                return False
        return bool(rule.match)

    def _filter_contingency(active_rules: list[ExclusionRuleConfig]) -> tuple[int, int, dict[str, tuple[int, int]]]:
        per_rule: dict[str, list[int]] = {r.id: [0, 0] for r in active_rules}
        rem_tot = 0
        rem_err = 0
        for key, counts in contingency.items():
            tot = int(counts.get("total", 0))
            err = int(counts.get("errors", 0))
            matched_id = None
            for rule in active_rules:
                if _bucket_matches_rule(key, rule):
                    matched_id = rule.id
                    break
            if matched_id is not None:
                per_rule[matched_id][0] += tot
                per_rule[matched_id][1] += err
            else:
                rem_tot += tot
                rem_err += err
        return rem_tot, rem_err, {k: (v[0], v[1]) for k, v in per_rule.items()}

    active_rules = [r for r in exclusions if r.enabled]
    uv_total, uv_errors, removed_by_rule = _filter_contingency(active_rules)
    uv_sli = _safe_sli(uv_total, uv_errors)
    uv_error_rate = 1.0 - uv_sli

    exclusions_detail: list[ExclusionOutcome] = []
    excluded_counts: dict[str, int] = {}
    for rule in exclusions:
        rem_tot, rem_err = removed_by_rule.get(rule.id, (0, 0))
        excluded_counts[rule.id] = rem_tot
        if rule.enabled:
            without = [r for r in active_rules if r.id != rule.id]
            w_tot, w_err, _ = _filter_contingency(without)
            sli_without = _safe_sli(w_tot, w_err)
            explanation = f"removed {rem_tot} requests ({rem_err} errors): {rule.description or rule.id}"
        else:
            sli_without = uv_sli
            explanation = f"rule '{rule.id}' is disabled"
        exclusions_detail.append(
            ExclusionOutcome(
                rule_id=rule.id,
                enabled=rule.enabled,
                removed_total=rem_tot,
                removed_errors=rem_err,
                sli_without_this_rule=round(sli_without, 6),
                explanation=explanation,
            )
        )

    canary_total = sum(v["total"] for k, v in contingency.items() if k.split("_")[0] == "1")
    canary_errors = sum(v["errors"] for k, v in contingency.items() if k.split("_")[0] == "1")
    shed_count = sum(v["total"] for k, v in contingency.items() if len(k.split("_")) > 1 and k.split("_")[1] == "1")
    retry_attempts = sum(v["total"] for k, v in contingency.items() if len(k.split("_")) > 2 and k.split("_")[2] == "1")

    window_minutes = window_days * 24 * 60
    error_budget_rate = max(1e-9, 1.0 - objective)
    short_burn = uv_error_rate / error_budget_rate
    budget_consumed_pct = min(
        100.0,
        round((short_burn * (observed_window_minutes / max(1.0, float(window_minutes)))) * 100.0, 4),
    )
    decisions, firing_tier, assumption = evaluate_burn_tiers(
        short_error_rate=uv_error_rate,
        objective=objective,
        observed_window_minutes=observed_window_minutes,
        prior_baseline_error_rate=prior_baseline_error_rate,
        tiers=burn_tiers,
    )
    assumption["contingency_counts"] = contingency
    non_retry = max(1, raw_total - retry_attempts)

    return SloEvaluationResult(
        service=service,
        on_edge_path=is_edge_service(service),
        objective=objective,
        window_days=window_days,
        budgeting_method=budgeting_method,
        raw_total=raw_total,
        raw_errors=raw_errors,
        raw_sli=round(raw_sli, 6),
        user_visible_total=uv_total,
        user_visible_errors=uv_errors,
        user_visible_sli=round(uv_sli, 6),
        user_visible_error_rate=round(uv_error_rate, 6),
        metric_path_total=None,
        metric_path_errors=None,
        metric_path_sli=metric_path_sli,
        discrepancy_pct=round(abs(uv_sli - metric_path_sli) * 100.0, 4) if metric_path_sli is not None else 0.0,
        excluded_counts=excluded_counts,
        exclusions_detail=exclusions_detail,
        canary_error_rate=round((canary_errors / canary_total) if canary_total > 0 else 0.0, 6),
        canary_total=canary_total,
        canary_errors=canary_errors,
        shed_rate=round((shed_count / raw_total) if raw_total > 0 else 0.0, 6),
        shed_count=shed_count,
        retry_attempts=retry_attempts,
        internal_total_attempts=raw_total,
        internal_failed_attempts=raw_errors,
        internal_error_rate=round((raw_errors / raw_total) if raw_total > 0 else 0.0, 6),
        load_amplification=round(raw_total / non_retry, 4) if raw_total > 0 else 1.0,
        budget_consumed_pct=budget_consumed_pct,
        budget_remaining_pct=max(0.0, round(100.0 - budget_consumed_pct, 4)),
        burn_rate_short=round(short_burn, 4),
        burn_tiers=decisions,
        long_window_assumption=assumption,
        firing_tier=firing_tier,
    )


def evaluate_dual_path_slo(
    *,
    service: str,
    observations: list[RequestObservation],
    metrics: list[MetricSeries] | None = None,
    objective: float = 0.999,
    window_days: int = 30,
    budgeting_method: str = "occurrences",
    exclusions: list[ExclusionRuleConfig] | tuple[ExclusionRuleConfig, ...] = DEFAULT_EXCLUSIONS,
    burn_tiers: list[BurnTierSpec] | tuple[BurnTierSpec, ...] = DEFAULT_BURN_TIERS,
    observed_window_minutes: float = 5.0,
    prior_baseline_error_rate: float = 0.0,
) -> SloEvaluationResult:
    """Compute dual-path SLI, per-rule exclusions, budget consumption, and 4-tier burn rates."""
    raw_total = len(observations)
    raw_errors = sum(1 for o in observations if _is_error_outcome(o.outcome))
    raw_sli = _safe_sli(raw_total, raw_errors)

    active_specs = [
        FieldMatchExclusionSpec(rule_id=r.id, description=r.description, match=r.match)
        for r in exclusions
        if r.enabled
    ]
    uv_total, uv_errors, removed_by_rule = _evaluate_filtered(observations, active_specs)
    uv_sli = _safe_sli(uv_total, uv_errors)
    uv_error_rate = 1.0 - uv_sli

    exclusions_detail: list[ExclusionOutcome] = []
    excluded_counts: dict[str, int] = {}
    for rule in exclusions:
        rem_tot, rem_err = removed_by_rule.get(rule.id, (0, 0))
        excluded_counts[rule.id] = rem_tot
        if rule.enabled:
            without_specs = [s for s in active_specs if s.rule_id != rule.id]
            w_tot, w_err, _ = _evaluate_filtered(observations, without_specs)
            sli_without = _safe_sli(w_tot, w_err)
            explanation = f"removed {rem_tot} requests ({rem_err} errors): {rule.description or rule.id}"
        else:
            sli_without = uv_sli
            explanation = f"rule '{rule.id}' is disabled"
        exclusions_detail.append(
            ExclusionOutcome(
                rule_id=rule.id,
                enabled=rule.enabled,
                removed_total=rem_tot,
                removed_errors=rem_err,
                sli_without_this_rule=round(sli_without, 6),
                explanation=explanation,
            )
        )

    canary_total = sum(1 for o in observations if o.is_canary)
    canary_errors = sum(1 for o in observations if o.is_canary and _is_error_outcome(o.outcome))
    canary_error_rate = (canary_errors / canary_total) if canary_total > 0 else 0.0

    shed_count = sum(1 for o in observations if o.mesh_rejected)
    shed_rate = (shed_count / raw_total) if raw_total > 0 else 0.0

    retry_attempts = sum(1 for o in observations if o.attempt_number > 1)
    internal_total_attempts = raw_total
    internal_failed_attempts = raw_errors
    internal_error_rate = (internal_failed_attempts / internal_total_attempts) if internal_total_attempts > 0 else 0.0
    non_retry_total = max(1, raw_total - retry_attempts)
    load_amplification = round(raw_total / non_retry_total, 4) if raw_total > 0 else 1.0

    metric_total, metric_errors, metric_retries, metric_rl = compute_metric_path_counts(metrics or [])
    metric_sli: float | None = None
    discrepancy_pct = 0.0
    if metric_total is not None and metric_total > 0 and metric_errors is not None:
        if metric_retries > 0:
            non_retry_m = max(1, metric_total - metric_retries)
            eff_err = max(0, metric_errors - metric_retries)
            metric_sli = _safe_sli(non_retry_m, eff_err)
        elif metric_rl > 0 and excluded_counts.get("mesh-local-rate-limit", 0) > 0:
            non_rl_m = max(1, metric_total - metric_rl)
            eff_err = max(0, metric_errors - metric_rl)
            metric_sli = _safe_sli(non_rl_m, eff_err)
        else:
            metric_sli = _safe_sli(metric_total, metric_errors)
        discrepancy_pct = round(abs(uv_sli - metric_sli) * 100.0, 4)

    window_minutes = window_days * 24 * 60
    error_budget_rate = max(1e-9, 1.0 - objective)
    short_burn = uv_error_rate / error_budget_rate
    budget_consumed_pct = min(
        100.0,
        round((short_burn * (observed_window_minutes / max(1.0, float(window_minutes)))) * 100.0, 4),
    )
    budget_remaining_pct = max(0.0, round(100.0 - budget_consumed_pct, 4))

    decisions, firing_tier, assumption = evaluate_burn_tiers(
        short_error_rate=uv_error_rate,
        objective=objective,
        observed_window_minutes=observed_window_minutes,
        prior_baseline_error_rate=prior_baseline_error_rate,
        tiers=burn_tiers,
    )

    return SloEvaluationResult(
        service=service,
        on_edge_path=is_edge_service(service),
        objective=objective,
        window_days=window_days,
        budgeting_method=budgeting_method,
        raw_total=raw_total,
        raw_errors=raw_errors,
        raw_sli=round(raw_sli, 6),
        user_visible_total=uv_total,
        user_visible_errors=uv_errors,
        user_visible_sli=round(uv_sli, 6),
        user_visible_error_rate=round(uv_error_rate, 6),
        metric_path_total=metric_total,
        metric_path_errors=metric_errors,
        metric_path_sli=round(metric_sli, 6) if metric_sli is not None else None,
        discrepancy_pct=discrepancy_pct,
        excluded_counts=excluded_counts,
        exclusions_detail=exclusions_detail,
        canary_error_rate=round(canary_error_rate, 6),
        canary_total=canary_total,
        canary_errors=canary_errors,
        shed_rate=round(shed_rate, 6),
        shed_count=shed_count,
        retry_attempts=retry_attempts,
        internal_total_attempts=internal_total_attempts,
        internal_failed_attempts=internal_failed_attempts,
        internal_error_rate=round(internal_error_rate, 6),
        load_amplification=load_amplification,
        budget_consumed_pct=budget_consumed_pct,
        budget_remaining_pct=budget_remaining_pct,
        burn_rate_short=round(short_burn, 4),
        burn_tiers=decisions,
        long_window_assumption=assumption,
        firing_tier=firing_tier,
    )
