"""Pure-stdlib OpenSLO v1 and Prometheus Alerting Rule exporter (R8)."""
from __future__ import annotations

from backend.domain.sli import BurnTierSpec, DEFAULT_BURN_TIERS


def export_openslo_yaml(
    *,
    service: str,
    measured_at: str,
    objective: float,
    window_days: int = 30,
    budgeting_method: str = "occurrences",
) -> str:
    """Render an OpenSLO v1 YAML specification string for a Kolapata Pay service."""
    budget_method_cap = "Timeslices" if budgeting_method == "timeslices" else "Occurrences"
    return (
        "apiVersion: openslo/v1\n"
        "kind: SLO\n"
        "metadata:\n"
        f"  name: {service}-availability\n"
        "  displayName: CHA-BAGAN OPS AI Edge Availability SLO\n"
        "spec:\n"
        f"  service: {service}\n"
        "  description: User-visible availability measured at edge request path\n"
        "  indicator:\n"
        "    metadata:\n"
        f"      name: {service}-good-over-valid\n"
        "    spec:\n"
        "      ratioMetric:\n"
        "        counter: true\n"
        "        good:\n"
        "          metricSource:\n"
        "            type: Prometheus\n"
        "            spec:\n"
        f'              query: sum(rate(istio_requests_total{{destination_service="{service}",reporter="{measured_at}",response_code!~"5.."}}[5m]))\n'
        "        total:\n"
        "          metricSource:\n"
        "            type: Prometheus\n"
        "            spec:\n"
        f'              query: sum(rate(istio_requests_total{{destination_service="{service}",reporter="{measured_at}"}}[5m]))\n'
        "  timeWindow:\n"
        f"    - duration: {window_days}d\n"
        "      isRolling: true\n"
        f"  budgetingMethod: {budget_method_cap}\n"
        "  objectives:\n"
        "    - displayName: Availability Target\n"
        f"      target: {objective}\n"
    )


def export_prometheus_rules_yaml(
    *,
    service: str,
    objective: float,
    burn_tiers: tuple[BurnTierSpec, ...] = DEFAULT_BURN_TIERS,
) -> str:
    """Render Prometheus multi-window multi-burn-rate alerting rules YAML."""
    error_budget = max(1e-9, round(1.0 - objective, 6))
    lines = [
        "groups:",
        f"  - name: {service}-slo-burn-alerts",
        "    rules:",
    ]
    for tier in burn_tiers:
        lines.extend(
            [
                f"      - alert: {service}_SLOBurn_Tier{tier.tier}",
                f'        expr: (slo:error_ratio_{tier.long_label}{{service="{service}"}} > ({tier.factor} * {error_budget})) and (slo:error_ratio_{tier.short_label}{{service="{service}"}} > ({tier.factor} * {error_budget}))',
                "        labels:",
                f'          service: "{service}"',
                f'          severity: "{tier.action}"',
                f'          tier: "{tier.tier}"',
                "        annotations:",
                f'          summary: "Tier {tier.tier} ({tier.long_label}/{tier.short_label}) burn > {tier.factor}x on {service}"',
            ]
        )
    return "\n".join(lines) + "\n"
