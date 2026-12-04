"""Unit tests for R1 SLI/exclusions/4-tier burn rates, live recompute, and R8 72h SLO."""
from __future__ import annotations

import json
from pathlib import Path

from backend.application.fixture_loader import parse_telemetry_bundle
from backend.domain.openslo_export import export_openslo_yaml, export_prometheus_rules_yaml
from backend.domain.sli import (
    DEFAULT_EXCLUSIONS,
    ExclusionRuleConfig,
    build_contingency_counts,
    evaluate_dual_path_slo,
    evaluate_from_contingency,
    is_edge_service,
)
from backend.domain.slo_72h import evaluate_72h_counters

FIXTURES = Path(__file__).resolve().parents[2] / "fixtures"


def _load(rel: str) -> dict:
    raw = json.loads((FIXTURES / rel).read_text(encoding="utf-8"))
    return parse_telemetry_bundle(raw)


def test_edge_vs_internal_name_collision_guard() -> None:
    assert is_edge_service("fx-rates-service") is True
    assert is_edge_service("fx-rates-cache") is False
    assert is_edge_service("settlement-service") is False
    assert is_edge_service("notification-service") is False


def test_scenario_a_corrected_and_live_recompute_999_to_99() -> None:
    b = _load("corrected/scenario-A.compact.json")
    res_999 = evaluate_dual_path_slo(
        service="payments-api",
        observations=b["observations"],
        metrics=b["metrics"],
        objective=0.999,
    )
    assert res_999.raw_total == 30000
    assert res_999.raw_errors == 4260
    assert res_999.user_visible_errors == 4260
    assert round(res_999.user_visible_error_rate, 4) == 0.142
    assert round(res_999.burn_rate_short, 1) == 142.0
    # 5m spike extrapolated over 1h assuming 0% prior 55m = 11.83x < 14.4x
    tier1 = res_999.burn_tiers[0]
    assert tier1.tier == 1
    assert round(tier1.long_burn_rate, 1) == 11.8
    assert "extrapolated" in res_999.long_window_assumption["disclosure"].lower()

    # Live recompute from stored contingency without re-ingestion: 99.9% -> 99%
    contingency = build_contingency_counts(b["observations"])
    res_99 = evaluate_from_contingency(
        service="payments-api",
        contingency=contingency,
        objective=0.99,
    )
    assert res_99.user_visible_total == 30000
    assert res_99.user_visible_errors == 4260
    assert round(res_99.burn_rate_short, 1) == 14.2


def test_scenario_b_corrected_canary_exclusion() -> None:
    b = _load("corrected/scenario-B.compact.json")
    res = evaluate_dual_path_slo(
        service="payments-api",
        observations=b["observations"],
        metrics=b["metrics"],
        objective=0.999,
    )
    assert res.excluded_counts["canary-route"] == 4242
    assert res.user_visible_total == 25758
    assert res.user_visible_errors == 18
    assert round(res.burn_rate_short, 2) == 0.7
    assert res.firing_tier is None
    assert res.canary_error_rate == 1.0


def test_scenario_c_corrected_mesh_rate_limit_exclusion() -> None:
    b = _load("corrected/scenario-C.compact.json")
    res = evaluate_dual_path_slo(
        service="payments-api",
        observations=b["observations"],
        metrics=b["metrics"],
        objective=0.999,
    )
    assert res.excluded_counts["mesh-local-rate-limit"] == 9000
    assert res.user_visible_total == 21000
    assert res.user_visible_errors == 105
    assert round(res.burn_rate_short, 1) == 5.0
    assert round(res.shed_rate, 2) == 0.30


def test_scenario_d_corrected_retry_amplification_split() -> None:
    b = _load("corrected/scenario-D.compact.json")
    res = evaluate_dual_path_slo(
        service="payments-api",
        observations=b["observations"],
        metrics=b["metrics"],
        objective=0.999,
    )
    assert res.raw_total == 32400
    assert res.raw_errors == 3600
    assert res.excluded_counts["retried-attempt"] == 2400
    assert res.user_visible_total == 30000
    assert res.user_visible_errors == 1200
    assert round(res.user_visible_error_rate, 3) == 0.04
    assert round(res.burn_rate_short, 1) == 40.0
    assert round(res.internal_error_rate, 3) == 0.111
    assert round(res.load_amplification, 2) == 1.08

    # Toggling retried-attempt rule off visibly flips SLI back to raw internal error rate
    toggled = [
        ExclusionRuleConfig(id=r.id, enabled=(r.id != "retried-attempt"), description=r.description, match=r.match)
        for r in DEFAULT_EXCLUSIONS
    ]
    res_no_retry_excl = evaluate_dual_path_slo(
        service="payments-api",
        observations=b["observations"],
        objective=0.999,
        exclusions=toggled,
    )
    assert res_no_retry_excl.user_visible_total == 32400


def test_r8_72h_counters_resets_gaps_merchant_and_latency() -> None:
    b_i = _load("advanced/scenario-I.json")
    res = evaluate_72h_counters(service="payments-api", counters=b_i["counters"], objective=0.999)
    assert res.points_evaluated == 4320
    assert len(res.scrape_gaps) >= 1
    assert len(res.counter_resets) >= 1
    merchants = {m.merchant_id: m for m in res.merchant_breakdowns}
    assert "M-1007" in merchants
    assert merchants["M-1007"].firing_isolated_outage is True
    routes = {r.route: r for r in res.route_breakdowns}
    assert "/v1/payments/payout" in routes
    assert routes["/v1/payments/payout"].low_traffic_guarded is True

    # Scenario N gray failure: latency SLO fires while availability remains healthy
    b_n = _load("advanced/scenario-N.json")
    res_n = evaluate_72h_counters(service="payments-api", counters=b_n["counters"], objective=0.999)
    assert res_n.latency_slo_breached is True
    assert res_n.p99_latency_ms is not None and res_n.p99_latency_ms > 300.0

    # OpenSLO & Prometheus export
    openslo = export_openslo_yaml(service="payments-api", measured_at="gateway-edge", objective=0.999)
    prom = export_prometheus_rules_yaml(service="payments-api", objective=0.999)
    assert "kind: SLO" in openslo and "target: 0.999" in openslo
    assert "payments-api_SLOBurn_Tier1" in prom
