"""GitOps Saga remediation adapter (implements RemediationPort, R11)."""
from __future__ import annotations

from typing import Any

from backend.domain.commands import CommandSpec, run_gitops_saga_workflow


class GitOpsSagaAdapter:
    """Models GitOps PR -> CI/Approval -> Sync -> Compensation workflow."""

    def execute_action(
        self,
        action_type: str,
        target: str,
        parameters: dict[str, Any],
        dry_run: bool,
        idempotency_key: str,
    ) -> dict[str, Any]:
        spec = CommandSpec(
            idempotency_key=idempotency_key,
            action_type=action_type,
            target=target,
            parameters=parameters,
            dry_run=dry_run,
        )
        saga = run_gitops_saga_workflow(
            spec=spec,
            safety_passed=bool(parameters.get("safety_passed", True)),
            human_approved=bool(parameters.get("human_approved", True)),
            ci_passed=bool(parameters.get("ci_passed", True)),
            sync_succeeded=not bool(parameters.get("remediation_broken", False)),
            field_conflict_detected=bool(parameters.get("field_conflict_detected", False)),
        )
        return {
            "adapter": "gitops",
            "status": "dry_run_ok" if dry_run else ("executed" if saga.sync_confirmed else "failed"),
            "dry_run": dry_run,
            "idempotency_key": idempotency_key,
            "target": target,
            "action_type": action_type,
            "saga_status": saga.saga_status,
            "pr_ref": saga.pr_ref,
            "sync_confirmed": saga.sync_confirmed,
            "compensations_run": saga.compensations_run,
            "steps": [{"step": s.step_name, "status": s.status, "detail": s.detail} for s in saga.steps],
            "cause_removed": saga.sync_confirmed,
            "reason": saga.error_reason or f"GitOps Saga {saga.saga_status} ({saga.pr_ref})",
        }

    def undo_action(
        self,
        action_type: str,
        target: str,
        parameters: dict[str, Any],
        idempotency_key: str,
    ) -> dict[str, Any]:
        return {
            "adapter": "gitops",
            "status": "compensated",
            "idempotency_key": f"undo:{idempotency_key}",
            "target": target,
            "action_type": action_type,
            "compensations_run": [f"close_or_revert_pr:{idempotency_key}"],
            "reason": f"GitOps compensation recorded for {target}.",
        }
