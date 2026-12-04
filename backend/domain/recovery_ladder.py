"""Pure-stdlib Ordered 7-Step Recovery Ladder (R4)."""
from __future__ import annotations

from dataclasses import dataclass

from backend.domain.attribution import AttributionDecision

LADDER_ORDER: tuple[str, ...] = (
    "retry_with_backoff",
    "refresh",
    "circuit_break",
    "fall_back",
    "roll_back",
    "quarantine",
    "escalate",
)


@dataclass(frozen=True)
class LadderProposal:
    ladder_step: str
    ladder_rank: int
    action_type: str
    target: str
    parameters: dict[str, object]
    is_idempotent: bool
    is_reversible: bool
    blast_radius_scope: str
    rationale: str


def propose_recovery_ladder(
    *,
    attribution: AttributionDecision,
    primary_service: str,
    pod_crash_only: bool = False,
    retry_storm_active: bool = False,
    remediation_broken: bool = False,
) -> list[LadderProposal]:
    """Generate ordered recovery ladder proposals; never restart failing caller first."""
    proposals: list[LadderProposal] = []

    if attribution.abstained or remediation_broken:
        proposals.append(
            LadderProposal(
                ladder_step="escalate",
                ladder_rank=7,
                action_type="escalate",
                target=primary_service,
                parameters={"reason": attribution.mechanism_summary},
                is_idempotent=True,
                is_reversible=True,
                blast_radius_scope="incident-only",
                rationale="Evidence is insufficient or prior revision is broken; escalate to human on-call.",
            )
        )
        return proposals

    if retry_storm_active:
        proposals.append(
            LadderProposal(
                ladder_step="fall_back",
                ladder_rank=4,
                action_type="load_shed",
                target=primary_service,
                parameters={"shed_pct": 25, "disable_retry_amplification": True},
                is_idempotent=True,
                is_reversible=True,
                blast_radius_scope="edge-rate-guard",
                rationale="Metastable retry storm persists after cause removal; propose held load-shedding instead of looping.",
            )
        )
        return proposals

    if pod_crash_only and attribution.object_kind == "Pod" and attribution.object_name:
        proposals.append(
            LadderProposal(
                ladder_step="quarantine",
                ladder_rank=6,
                action_type="quarantine",
                target=f"Pod/{attribution.object_name}",
                parameters={"cordon": True},
                is_idempotent=True,
                is_reversible=True,
                blast_radius_scope="single-replica",
                rationale="Isolate single crashing pod without restarting healthy service or rolling back service config.",
            )
        )
        return proposals

    if attribution.object_kind in {"DestinationRule", "EnvoyFilter", "VirtualService", "FeatureFlag", "ConfigMap"}:
        target = f"{attribution.object_kind}/{attribution.object_name}"
        proposals.append(
            LadderProposal(
                ladder_step="roll_back",
                ladder_rank=5,
                action_type="roll_back",
                target=target,
                parameters={
                    "field": attribution.field or "",
                    "from_value": attribution.current_value or "",
                    "to_value": attribution.previous_value or "",
                    "change_event": attribution.change_event_ref or "",
                },
                is_idempotent=False,
                is_reversible=True,
                blast_radius_scope=f"control-plane:{target}",
                rationale=f"Revert offending control-plane change on {target} rather than restarting caller {primary_service}.",
            )
        )
        return proposals

    # Default non-mesh dependency saturation (e.g., DatabasePool): shed/circuit-break safely, never blind caller restart
    proposals.append(
        LadderProposal(
            ladder_step="circuit_break",
            ladder_rank=3,
            action_type="circuit_break_single_route",
            target=attribution.object_name or primary_service,
            parameters={"scope": "downstream-dependency"},
            is_idempotent=True,
            is_reversible=True,
            blast_radius_scope="single-route",
            rationale="Protect downstream dependency saturation via controlled circuit-break; mesh/caller restart avoided.",
        )
    )
    return proposals
