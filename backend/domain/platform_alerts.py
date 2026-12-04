"""Pure-stdlib Platform Self-Observability & Section 14B Alert Rules (R13)."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class PlatformAlertState:
    alert_id: str
    title: str
    firing: bool
    severity: str
    detail: str


def evaluate_14b_alerts(
    *,
    platform_burn_rate: float,
    platform_burn_threshold: float = 14.4,
    oldest_pending_outbox_age_seconds: float = 0.0,
    worker_stall_threshold_seconds: float = 60.0,
    self_heal_reverted_platform_action: bool = False,
    dead_mans_switch_age_seconds: float = 0.0,
    dead_mans_switch_max_seconds: float = 120.0,
) -> list[PlatformAlertState]:
    """Evaluate the three required Section 14B alerts plus dead-man's switch status."""
    burn_firing = platform_burn_rate >= platform_burn_threshold
    worker_firing = oldest_pending_outbox_age_seconds >= worker_stall_threshold_seconds
    revert_firing = self_heal_reverted_platform_action
    dms_firing = dead_mans_switch_age_seconds >= dead_mans_switch_max_seconds

    return [
        PlatformAlertState(
            alert_id="14B-1-PLATFORM-BURN",
            title="Platform Own-SLO Page Burn Threshold Crossed",
            firing=burn_firing,
            severity="critical" if burn_firing else "ok",
            detail=f"Platform burn rate {platform_burn_rate:.2f}x vs threshold {platform_burn_threshold:.1f}x",
        ),
        PlatformAlertState(
            alert_id="14B-2-WORKER-STALL",
            title="Background Worker Stalled / Outbox Queue Age Exceeded",
            firing=worker_firing,
            severity="critical" if worker_firing else "ok",
            detail=f"Oldest pending outbox age {oldest_pending_outbox_age_seconds:.1f}s vs threshold {worker_stall_threshold_seconds:.1f}s",
        ),
        PlatformAlertState(
            alert_id="14B-3-SELF-HEAL-REVERT",
            title="Self-Healing Controller Reverted Platform Action",
            firing=revert_firing,
            severity="warning" if revert_firing else "ok",
            detail="GitOps self-heal controller reverted an out-of-band remediation." if revert_firing else "No controller revert conflict detected.",
        ),
        PlatformAlertState(
            alert_id="14B-DMS-HEARTBEAT",
            title="Platform Dead-Man's Switch",
            firing=dms_firing,
            severity="critical" if dms_firing else "ok",
            detail=f"Heartbeat age {dead_mans_switch_age_seconds:.1f}s vs limit {dead_mans_switch_max_seconds:.1f}s",
        ),
    ]
