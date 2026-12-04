"""Pure-stdlib 72-hour 1-minute counter SLO evaluator (R8).

Handles cumulative counter resets, null scrape gaps (no-data alerts),
histogram p99 latency SLIs, per-merchant isolation (e.g. M-1007),
low-traffic guards, and Occurrences vs Timeslices budgeting strategies.
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from backend.domain.sli import BurnTierDecision, DEFAULT_BURN_TIERS, evaluate_burn_tiers


@dataclass(frozen=True)
class ScrapeGapEvent:
    series_name: str
    start_index: int
    end_index: int
    duration_minutes: int
    alert_message: str


@dataclass(frozen=True)
class CounterResetEvent:
    series_name: str
    point_index: int
    previous_value: float
    reset_to_value: float


@dataclass(frozen=True)
class MerchantSliSummary:
    merchant_id: str
    total_requests: int
    failed_requests: int
    sli: float
    recent_window_sli: float
    firing_isolated_outage: bool


@dataclass(frozen=True)
class RouteSliSummary:
    route: str
    total_requests: int
    failed_requests: int
    sli: float
    low_traffic_guarded: bool
    note: str


@dataclass(frozen=True)
class Slo72hEvaluation:
    service: str
    points_evaluated: int
    budgeting_method: str
    objective: float
    availability_sli: float
    timeslice_good_ratio: float
    p99_latency_ms: float | None
    latency_sli_target_ms: float
    latency_slo_breached: bool
    scrape_gaps: list[ScrapeGapEvent]
    counter_resets: list[CounterResetEvent]
    merchant_breakdowns: list[MerchantSliSummary]
    route_breakdowns: list[RouteSliSummary]
    burn_tiers: list[BurnTierDecision]
    firing_tier: int | None


def compute_counter_deltas(
    series_name: str,
    values: list[float | None],
) -> tuple[list[float | None], list[ScrapeGapEvent], list[CounterResetEvent]]:
    """Convert cumulative counter points into per-minute deltas, handling resets and null scrape gaps."""
    deltas: list[float | None] = []
    gaps: list[ScrapeGapEvent] = []
    resets: list[CounterResetEvent] = []

    prev_valid: float | None = None
    gap_start: int | None = None

    for idx, val in enumerate(values):
        if val is None:
            deltas.append(None)
            if gap_start is None:
                gap_start = idx
            continue

        if gap_start is not None:
            gaps.append(
                ScrapeGapEvent(
                    series_name=series_name,
                    start_index=gap_start,
                    end_index=idx - 1,
                    duration_minutes=idx - gap_start,
                    alert_message=f"No-data scrape gap on '{series_name}' for {idx - gap_start}m (points {gap_start}-{idx - 1})",
                )
            )
            gap_start = None

        if prev_valid is None:
            deltas.append(0.0)
        elif val < prev_valid:
            resets.append(
                CounterResetEvent(
                    series_name=series_name,
                    point_index=idx,
                    previous_value=prev_valid,
                    reset_to_value=val,
                )
            )
            deltas.append(max(0.0, val))
        else:
            deltas.append(val - prev_valid)
        prev_valid = val

    if gap_start is not None:
        gaps.append(
            ScrapeGapEvent(
                series_name=series_name,
                start_index=gap_start,
                end_index=len(values) - 1,
                duration_minutes=len(values) - gap_start,
                alert_message=f"Trailing no-data scrape gap on '{series_name}' from point {gap_start}",
            )
        )

    return deltas, gaps, resets


def estimate_histogram_quantile(buckets: list[tuple[float, float]], quantile: float = 0.99) -> float | None:
    """Linear interpolation over cumulative Prometheus `le` histogram buckets."""
    if not buckets:
        return None
    ordered = sorted(buckets, key=lambda b: b[0])
    total = ordered[-1][1]
    if total <= 0:
        return None
    target = total * quantile
    prev_bound = 0.0
    prev_count = 0.0
    for bound, count in ordered:
        if bound == float("inf"):
            return prev_bound if prev_bound > 0 else None
        if count >= target:
            span_count = max(1e-9, count - prev_count)
            fraction = max(0.0, min(1.0, (target - prev_count) / span_count))
            return round(prev_bound + fraction * (bound - prev_bound), 2)
        prev_bound = bound
        prev_count = count
    return ordered[-1][0]


def evaluate_72h_counters(
    *,
    service: str,
    counters: list[dict[str, Any]],
    objective: float = 0.999,
    budgeting_method: str = "occurrences",
    latency_threshold_ms: float = 300.0,
    low_traffic_min_requests: int = 20,
    timeslice_bad_error_rate: float = 0.01,
) -> Slo72hEvaluation:
    """Evaluate 72h (4,320 1-minute points) cumulative counters across all R8 dimensions."""
    all_gaps: list[ScrapeGapEvent] = []
    all_resets: list[CounterResetEvent] = []
    total_per_min: list[float] = []
    error_per_min: list[float] = []
    max_points = 0

    merchant_totals: dict[str, list[float]] = {}
    merchant_errors: dict[str, list[float]] = {}
    route_totals: dict[str, list[float]] = {}
    route_errors: dict[str, list[float]] = {}
    bucket_totals: dict[float, float] = {}

    for c in counters:
        name = str(c.get("name", ""))
        labels = c.get("labels") or {}
        vals = list(c.get("values") or [])
        max_points = max(max_points, len(vals))
        deltas, gaps, resets = compute_counter_deltas(f"{name}:{labels}", vals)
        all_gaps.extend(gaps)
        all_resets.extend(resets)

        if len(total_per_min) < len(deltas):
            total_per_min.extend([0.0] * (len(deltas) - len(total_per_min)))
            error_per_min.extend([0.0] * (len(deltas) - len(error_per_min)))

        clean_deltas = [float(d or 0.0) for d in deltas]
        series_sum = sum(clean_deltas)

        if name == "istio_requests_total":
            code = str(labels.get("response_code", "200"))
            is_err = code.startswith("5")
            reporter = str(labels.get("reporter", "destination"))
            route = labels.get("route")
            if route:
                r_key = str(route)
                route_totals.setdefault(r_key, [0.0] * len(clean_deltas))
                route_errors.setdefault(r_key, [0.0] * len(clean_deltas))
                for i, d in enumerate(clean_deltas):
                    if i < len(route_totals[r_key]):
                        route_totals[r_key][i] += d
                        if is_err:
                            route_errors[r_key][i] += d
            if (reporter == "destination" or is_err) and "pod" not in labels and not route:
                for i, d in enumerate(clean_deltas):
                    total_per_min[i] += d
                    if is_err:
                        error_per_min[i] += d

        elif name == "payments_requests_total":
            merchant = str(labels.get("merchant", ""))
            code = str(labels.get("response_code", ""))
            outcome = str(labels.get("outcome", "")).lower()
            is_err = code.startswith("5") or outcome in {"error", "fail", "failed"}
            if merchant:
                merchant_totals.setdefault(merchant, [0.0] * len(clean_deltas))
                merchant_errors.setdefault(merchant, [0.0] * len(clean_deltas))
                for i, d in enumerate(clean_deltas):
                    if i < len(merchant_totals[merchant]):
                        merchant_totals[merchant][i] += d
                        if is_err:
                            merchant_errors[merchant][i] += d

        elif name == "istio_request_duration_milliseconds_bucket":
            le_raw = str(labels.get("le", "+Inf"))
            bound = float("inf") if le_raw in {"+Inf", "inf"} else float(le_raw)
            bucket_totals[bound] = bucket_totals.get(bound, 0.0) + series_sum

    grand_total = sum(total_per_min)
    grand_errors = sum(error_per_min)
    availability_sli = 1.0 - (grand_errors / grand_total) if grand_total > 0 else 1.0

    valid_slices = 0
    good_slices = 0
    for tot, err in zip(total_per_min, error_per_min):
        if tot <= 0:
            continue
        valid_slices += 1
        if (err / tot) <= timeslice_bad_error_rate:
            good_slices += 1
    timeslice_good_ratio = (good_slices / valid_slices) if valid_slices > 0 else 1.0

    # Trailing 5m and 1h slices for multi-window burn tiers
    tail_5m_tot = sum(total_per_min[-5:]) if total_per_min else 0.0
    tail_5m_err = sum(error_per_min[-5:]) if error_per_min else 0.0
    tail_5m_err_rate = (tail_5m_err / tail_5m_tot) if tail_5m_tot > 0 else 0.0

    p99_ms = estimate_histogram_quantile(list(bucket_totals.items()), 0.99) if bucket_totals else None
    latency_breached = p99_ms is not None and p99_ms > latency_threshold_ms

    merchants: list[MerchantSliSummary] = []
    for mid in sorted(merchant_totals):
        m_tot_arr = merchant_totals[mid]
        m_err_arr = merchant_errors[mid]
        m_tot = int(round(sum(m_tot_arr)))
        m_err = int(round(sum(m_err_arr)))
        m_sli = 1.0 - (m_err / m_tot) if m_tot > 0 else 1.0
        rec_tot = sum(m_tot_arr[-120:])
        rec_err = sum(m_err_arr[-120:])
        rec_sli = 1.0 - (rec_err / rec_tot) if rec_tot > 0 else 1.0
        merchants.append(
            MerchantSliSummary(
                merchant_id=mid,
                total_requests=m_tot,
                failed_requests=m_err,
                sli=round(m_sli, 6),
                recent_window_sli=round(rec_sli, 6),
                firing_isolated_outage=(rec_tot >= low_traffic_min_requests and rec_sli < 0.9),
            )
        )

    routes: list[RouteSliSummary] = []
    for r_name in sorted(route_totals):
        r_tot_arr = route_totals[r_name]
        r_err_arr = route_errors.get(r_name, [])
        r_tot = int(round(sum(r_tot_arr)))
        r_err = int(round(sum(r_err_arr)))
        r_sli = 1.0 - (r_err / r_tot) if r_tot > 0 else 1.0
        rec_1h_tot = int(round(sum(r_tot_arr[-60:])))
        guarded = (r_tot < low_traffic_min_requests) or (rec_1h_tot < low_traffic_min_requests)
        routes.append(
            RouteSliSummary(
                route=r_name,
                total_requests=r_tot,
                failed_requests=r_err,
                sli=round(r_sli, 6),
                low_traffic_guarded=guarded,
                note=(
                    f"Low-traffic guard active (recent 1h={rec_1h_tot} < {low_traffic_min_requests} min requests); suppress false high-burn page"
                    if guarded
                    else "Sufficient volume for burn evaluation"
                ),
            )
        )

    # Compute true 72h measured burn tiers across exact long/short trailing windows
    effective_err_rate = tail_5m_err_rate if budgeting_method == "occurrences" else max(0.0, 1.0 - timeslice_good_ratio)
    error_budget_rate = max(1e-9, 1.0 - objective)
    tier_decisions: list[BurnTierDecision] = []
    firing_tier: int | None = None
    for t in DEFAULT_BURN_TIERS:
        s_slice_tot = sum(total_per_min[-t.short_minutes :]) if total_per_min else 0.0
        s_slice_err = sum(error_per_min[-t.short_minutes :]) if error_per_min else 0.0
        l_slice_tot = sum(total_per_min[-t.long_minutes :]) if total_per_min else 0.0
        l_slice_err = sum(error_per_min[-t.long_minutes :]) if error_per_min else 0.0
        s_burn = ((s_slice_err / s_slice_tot) if s_slice_tot > 0 else effective_err_rate) / error_budget_rate
        l_burn = ((l_slice_err / l_slice_tot) if l_slice_tot > 0 else 0.0) / error_budget_rate
        firing = (l_burn >= t.factor) and (s_burn >= t.factor)
        if firing and firing_tier is None:
            firing_tier = t.tier
        tier_decisions.append(
            BurnTierDecision(
                tier=t.tier,
                long_label=t.long_label,
                short_label=t.short_label,
                threshold_factor=t.factor,
                long_burn_rate=round(l_burn, 4),
                short_burn_rate=round(s_burn, 4),
                firing=firing,
                action=t.action,
                decision_reason=f"72h measured {t.long_label}={l_burn:.2f}x, {t.short_label}={s_burn:.2f}x vs {t.factor:.1f}x",
            )
        )

    return Slo72hEvaluation(
        service=service,
        points_evaluated=max_points,
        budgeting_method=budgeting_method,
        objective=objective,
        availability_sli=round(availability_sli, 6),
        timeslice_good_ratio=round(timeslice_good_ratio, 6),
        p99_latency_ms=p99_ms,
        latency_sli_target_ms=latency_threshold_ms,
        latency_slo_breached=latency_breached,
        scrape_gaps=all_gaps,
        counter_resets=all_resets,
        merchant_breakdowns=merchants,
        route_breakdowns=routes,
        burn_tiers=tier_decisions,
        firing_tier=firing_tier,
    )
