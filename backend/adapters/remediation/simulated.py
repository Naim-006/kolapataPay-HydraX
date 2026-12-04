"""Simulated cluster remediation adapter (implements RemediationPort)."""
from __future__ import annotations

from typing import Any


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

        return {
            "adapter": "simulated",
            "status": "dry_run_ok" if dry_run else "executed",
            "dry_run": dry_run,
            "idempotency_key": idempotency_key,
            "target": target,
            "action_type": action_type,
            "parameters": dict(parameters),
            "cause_removed": not dry_run and action_type in {"roll_back", "quarantine", "load_shed", "circuit_break_single_route"},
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
