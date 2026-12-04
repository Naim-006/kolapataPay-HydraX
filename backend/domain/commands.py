"""Pure-stdlib Command & GitOps Saga models with reverse compensations (R5, R11)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class CommandSpec:
    idempotency_key: str
    action_type: str
    target: str
    parameters: dict[str, Any] = field(default_factory=dict)
    dry_run: bool = False


@dataclass(frozen=True)
class SagaStepRecord:
    step_name: str
    status: str  # pending | completed | failed | compensated
    detail: str


@dataclass(frozen=True)
class GitOpsSagaResult:
    saga_status: str  # synced | awaiting_ci | failed_compensated
    steps: list[SagaStepRecord]
    compensations_run: list[str]
    pr_ref: str | None = None
    sync_confirmed: bool = False
    error_reason: str | None = None


def run_gitops_saga_workflow(
    *,
    spec: CommandSpec,
    safety_passed: bool,
    human_approved: bool,
    ci_passed: bool = True,
    sync_succeeded: bool = True,
    field_conflict_detected: bool = False,
) -> GitOpsSagaResult:
    """Execute GitOps Saga steps and run reverse compensations on failure."""
    steps: list[SagaStepRecord] = []
    compensations: list[str] = []

    if not safety_passed:
        return GitOpsSagaResult(
            saga_status="failed_compensated",
            steps=[SagaStepRecord("safety_chain", "failed", "Blocked by safety chain")],
            compensations_run=[],
            error_reason="Safety chain rejected remediation",
        )
    steps.append(SagaStepRecord("safety_chain", "completed", "All 8 safety guards passed"))

    if field_conflict_detected:
        steps.append(SagaStepRecord("open_revert_pr", "failed", "Field-level conflict with newer emergency commit"))
        return GitOpsSagaResult(
            saga_status="failed_compensated",
            steps=steps,
            compensations_run=["abort_pr_creation"],
            error_reason="Revert conflict detected; selective manual patch required",
        )

    pr_ref = f"PR-revert-{spec.idempotency_key[:12]}"
    steps.append(SagaStepRecord("open_revert_pr", "completed", f"Opened {pr_ref} against {spec.target}"))

    if spec.dry_run:
        return GitOpsSagaResult(
            saga_status="awaiting_ci",
            steps=steps,
            compensations_run=[],
            pr_ref=pr_ref,
            sync_confirmed=False,
        )

    if not human_approved or not ci_passed:
        reason = "Human approval missing" if not human_approved else "CI check failed on revert PR"
        steps.append(SagaStepRecord("approval_and_ci", "failed", reason))
        steps.append(SagaStepRecord("close_revert_pr", "compensated", f"Closed {pr_ref} cleanly"))
        compensations.append(f"close_pr:{pr_ref}")
        return GitOpsSagaResult(
            saga_status="failed_compensated",
            steps=steps,
            compensations_run=compensations,
            pr_ref=pr_ref,
            error_reason=reason,
        )
    steps.append(SagaStepRecord("approval_and_ci", "completed", "Human approval and CI checks passed"))

    if not sync_succeeded:
        steps.append(SagaStepRecord("confirm_gitops_sync", "failed", "GitOps sync failed or prior revision broken"))
        steps.append(SagaStepRecord("revert_pr_merge", "compensated", f"Marked {pr_ref} superseded; released lock"))
        compensations.extend(["release_sync_lock", f"mark_pr_failed:{pr_ref}"])
        return GitOpsSagaResult(
            saga_status="failed_compensated",
            steps=steps,
            compensations_run=compensations,
            pr_ref=pr_ref,
            sync_confirmed=False,
            error_reason="GitOps sync failed; escalate without infinite retry loop",
        )

    steps.append(SagaStepRecord("confirm_gitops_sync", "completed", "Controller synced target state cleanly"))
    return GitOpsSagaResult(
        saga_status="synced",
        steps=steps,
        compensations_run=[],
        pr_ref=pr_ref,
        sync_confirmed=True,
    )
