"""Pure-stdlib Two-Part Recovery Verification & Metastable Retry Storm Detector (R6, R12)."""
from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class VerificationEvaluation:
    cause_removed: bool
    symptom_resolved: bool
    hold_elapsed_seconds: int
    hold_required_seconds: int
    hold_satisfied: bool
    retry_storm_detected: bool
    next_action_hint: str
    note: str


def evaluate_two_part_verification(
    *,
    cause_removed: bool,
    post_action_error_rate: float,
    objective: float,
    post_action_retry_ratio: float = 0.0,
    hold_elapsed_seconds: int = 0,
    hold_required_seconds: int = 120,
    flux_interval_seconds: int = 0,
) -> VerificationEvaluation:
    """Track cause_removed and symptom_resolved separately and detect metastable retry storms (Scenario M)."""
    effective_hold = max(hold_required_seconds, flux_interval_seconds)
    tolerance = max(0.002, (1.0 - objective) * 2.0)
    symptom_ok = post_action_error_rate <= tolerance

    retry_storm = bool(cause_removed and not symptom_ok and post_action_retry_ratio >= 0.05)
    hold_satisfied = bool(cause_removed and symptom_ok and hold_elapsed_seconds >= effective_hold)

    if not cause_removed:
        hint = "escalate_or_replan"
        note = "Cause has not been removed; cannot verify recovery."
    elif retry_storm:
        hint = "propose_held_load_shed"
        note = (
            f"Cause removed, symptom persists (error={post_action_error_rate:.2%}, retries={post_action_retry_ratio:.2%}). "
            "Metastable retry storm detected; propose held load-shedding instead of looping revert."
        )
    elif not symptom_ok:
        hint = "return_to_planning"
        note = f"Cause removed, but user-visible error rate ({post_action_error_rate:.2%}) remains above recovery threshold ({tolerance:.2%})."
    elif not hold_satisfied:
        hint = "continue_hold"
        note = f"Recovery healthy ({hold_elapsed_seconds}s / {effective_hold}s hold elapsed)."
    else:
        hint = "ready_for_human_closure"
        note = f"Both cause_removed and symptom_resolved verified across {effective_hold}s hold period."

    return VerificationEvaluation(
        cause_removed=cause_removed,
        symptom_resolved=symptom_ok,
        hold_elapsed_seconds=hold_elapsed_seconds,
        hold_required_seconds=effective_hold,
        hold_satisfied=hold_satisfied,
        retry_storm_detected=retry_storm,
        next_action_hint=hint,
        note=note,
    )
