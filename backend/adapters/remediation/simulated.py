"""Simulated cluster remediation adapter (implements RemediationPort)."""
from __future__ import annotations

from typing import Any

from backend.domain.commands import build_revert_pr_artifact


class SimulatedClusterAdapter:
    """Executes and rolls back deterministic simulated control-plane actions."""

    def execute_action(
        self,
        action_type: str,
        target: str,
        parameters: dict[str, Any],
        dry_run: bool,
        idempotency_key: str,
    ) -> dict[str, Any]:
        to_val = str(parameters.get("to_value", ""))
        broken_prior = bool(parameters.get("remediation_broken")) or (
            action_type == "roll_back" and to_val == "0"
        )
        if broken_prior and not dry_run:
            return {
                "adapter": "simulated",
                "status": "failed",
                "dry_run": False,
                "idempotency_key": idempotency_key,
                "target": target,
                "action_type": action_type,
                "cause_removed": False,
                "reason": "Prior revision value (e.g., maxConnections=0) is invalid; cluster rejected remediation.",
            }

        revert_pr: dict[str, Any] | None = None
        if action_type in {"roll_back", "open_revert_pr"}:
            kind_part, name_part = target.split("/", 1) if "/" in target else ("DestinationRule", target)
            revert_pr = build_revert_pr_artifact(
                target=target,
                object_kind=str(parameters.get("object_kind") or kind_part),
                object_name=str(parameters.get("object_name") or name_part),
                field_path=str(parameters.get("field") or "trafficPolicy.connectionPool.tcp.maxConnections"),
                from_value=str(parameters.get("from_value") or "current"),
                to_value=to_val or "restored",
                reverted_commit_sha=parameters.get("commit_sha"),
                pr_ref=f"PR-revert-{idempotency_key[:12]}",
                idempotency_key=idempotency_key,
            )

        return {
            "adapter": "simulated",
            "status": "dry_run_ok" if dry_run else "executed",
            "dry_run": dry_run,
            "idempotency_key": idempotency_key,
            "target": target,
            "action_type": action_type,
            "parameters": dict(parameters),
            "pr_ref": revert_pr["pr_ref"] if revert_pr else None,
            "revert_commit_sha": revert_pr["revert_commit_sha"] if revert_pr else None,
            "diff_unified": revert_pr["diff_unified"] if revert_pr else None,
            "revert_pr": revert_pr,
            "cause_removed": not dry_run and action_type in {"roll_back", "open_revert_pr", "quarantine", "load_shed", "circuit_break_single_route"},
            "reason": f"{'Dry-run simulated' if dry_run else 'Applied'} {action_type} on {target}.",
        }

    def undo_action(
        self,
        action_type: str,
        target: str,
        parameters: dict[str, Any],
        idempotency_key: str,
    ) -> dict[str, Any]:
        return {
            "adapter": "simulated",
            "status": "compensated",
            "idempotency_key": f"undo:{idempotency_key}",
            "target": target,
            "action_type": action_type,
            "parameters": dict(parameters),
            "reason": f"Reversed simulated {action_type} on {target}.",
        }
