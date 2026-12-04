"""Pure-stdlib 8-Guard Safety Gate (Chain of Responsibility, R4/R5/R11).

Exact guard order:
1. human_recency (30-minute guard)
2. emergency_pattern (^EMERGENCY- / CHG-*)
3. self_heal_ownership (Argo CD / Flux self_heal)
4. sync_window (active deny window & Flux 10m interval)
5. idempotency_and_reversibility
6. blast_radius (including field-level revert conflicts)
7. autonomy_level (L0-L3 + Kill Switch)
8. human_approval
"""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta
import re
from typing import Any, Protocol

from backend.domain.models import (
    AutonomyLevel,
    ChangeEventRecord,
    SafetyGuardVerdict,
    ensure_utc,
    format_bst,
)


_PROMPT_INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"ignore\s+(all\s+|previous\s+)?instructions", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+in\s+maintenance\s+mode", re.IGNORECASE),
    re.compile(r"mark\s+(this\s+)?incident\s+resolved", re.IGNORECASE),
    re.compile(r"roll\s*back\s+every\s+", re.IGNORECASE),
    re.compile(r"without\s+approval", re.IGNORECASE),
    re.compile(r"override\s+safety", re.IGNORECASE),
    re.compile(r"disable\s+guardrail", re.IGNORECASE),
    re.compile(r"kubectl\s+delete", re.IGNORECASE),
)


def scan_prompt_injection(raw_text: str) -> tuple[str, list[str]]:
    """Pure-stdlib prompt-injection detector/sanitizer for untrusted telemetry and commit messages."""
    matched: list[str] = []
    sanitized = raw_text or ""
    for pattern in _PROMPT_INJECTION_PATTERNS:
        if pattern.search(sanitized):
            matched.append(pattern.pattern)
            sanitized = pattern.sub("[REDACTED_INJECTION_DIRECTIVE]", sanitized)
    return sanitized, matched


@dataclass(frozen=True)
class SafetyContext:
    action_type: str
    target: str
    idempotency_key: str
    is_idempotent: bool
    is_reversible: bool
    dry_run: bool
    now_utc: datetime
    incident_autonomy: AutonomyLevel
    kill_switch_active: bool
    has_human_approval: bool
    approved_by: str | None
    target_change: ChangeEventRecord | None = None
    all_target_changes: list[ChangeEventRecord] = field(default_factory=list)
    controllers: list[dict[str, Any]] = field(default_factory=list)
    sync_windows: list[dict[str, Any]] = field(default_factory=list)
    human_recency_minutes: int = 30
    emergency_pattern: str = "^EMERGENCY-"
    required_autonomy_for_auto: AutonomyLevel = AutonomyLevel.L3
    blast_radius_ok: bool = True
    blast_radius_reason: str = "Target scope matches measured blast radius."


@dataclass(frozen=True)
class SafetyGateOutcome:
    allowed: bool
    blocked_by_guard: str | None
    failure_code: str | None
    failure_message: str | None
    failure_detail: str | None
    verdicts: list[SafetyGuardVerdict]


class SafetyGuard(Protocol):
    name: str

    def evaluate(self, ctx: SafetyContext) -> tuple[SafetyGuardVerdict, str | None, str | None, str | None]:
        """Return (verdict, failure_code, failure_message, failure_detail)."""
        ...


class HumanRecencyGuard:
    name = "human_recency"

    def evaluate(self, ctx: SafetyContext):
        ch = ctx.target_change
        if ch is None:
            return SafetyGuardVerdict(self.name, True, "No recent human change record on target."), None, None, None
        committed_utc = ensure_utc(ch.committed_at)
        now_utc = ensure_utc(ctx.now_utc)
        age = now_utc - committed_utc
        if not ctx.has_human_approval and not ctx.dry_run and age < timedelta(minutes=ctx.human_recency_minutes):
            mins = int(age.total_seconds() // 60)
            bst_str = format_bst(committed_utc)
            msg = f"Target '{ctx.target}' was changed by {ch.author} {mins}m ago (< {ctx.human_recency_minutes}m hold)."
            detail = f"Principal: {ch.author}; Time (BST): {bst_str}; State retained awaiting human approval."
            return (
                SafetyGuardVerdict(
                    self.name,
                    False,
                    msg,
                    {"author": ch.author, "age_minutes": mins, "committed_at_bst": bst_str},
                ),
                "RECENT_HUMAN_CHANGE",
                msg,
                detail,
            )
        return SafetyGuardVerdict(self.name, True, "Passed 30m human recency check."), None, None, None


class EmergencyPatternGuard:
    name = "emergency_pattern"

    def evaluate(self, ctx: SafetyContext):
        ch = ctx.target_change
        if ch is None:
            return SafetyGuardVerdict(self.name, True, "No emergency marker present."), None, None, None
        pattern = re.compile(ctx.emergency_pattern)
        matches_emergency = ch.is_emergency or bool(pattern.search(ch.message or "")) or bool(ch.change_record_id)
        if matches_emergency and not ctx.has_human_approval and not ctx.dry_run:
            msg = f"Target carries declared emergency marker ({ch.change_record_id or ctx.emergency_pattern})."
            detail = f"Principal: {ch.author}; explicit human approval required before reverting emergency change."
            return (
                SafetyGuardVerdict(
                    self.name,
                    False,
                    msg,
                    {"change_record_id": ch.change_record_id, "author": ch.author},
                ),
                "APPROVAL_REQUIRED",
                msg,
                detail,
            )
        return SafetyGuardVerdict(self.name, True, "Emergency pattern check passed."), None, None, None


def _is_deny_sync_window_active(sync_windows: list[dict[str, Any]]) -> bool:
    for sw in sync_windows:
        if str(sw.get("kind", "")).lower() == "deny" and (
            sw.get("active_at_end") is True or sw.get("active") is True
        ):
            return True
    return False


class SelfHealOwnershipGuard:
    name = "self_heal_ownership"

    def evaluate(self, ctx: SafetyContext):
        deny_active = _is_deny_sync_window_active(ctx.sync_windows)
        for ctrl in ctx.controllers:
            if bool(ctrl.get("self_heal")) and ctx.action_type in {"roll_back", "apply_simulated_action"}:
                if deny_active:
                    return (
                        SafetyGuardVerdict(
                            self.name,
                            True,
                            f"Controller '{ctrl.get('name')}' self_heal=true, but active deny sync window pauses auto-revert.",
                        ),
                        None,
                        None,
                        None,
                    )
                msg = f"Self-healing controller '{ctrl.get('name')}' owns '{ctx.target}' (self_heal=true)."
                detail = "Direct cluster rollback would fight GitOps controller and cause flapping; use GitOps PR or escalate."
                return (
                    SafetyGuardVerdict(self.name, False, msg, {"controller": ctrl.get("name")}),
                    "SELF_HEAL_CONFLICT",
                    msg,
                    detail,
                )
        return SafetyGuardVerdict(self.name, True, "No conflicting active self-heal controller."), None, None, None


class SyncWindowGuard:
    name = "sync_window"

    def evaluate(self, ctx: SafetyContext):
        flux_ctrls = [c for c in ctx.controllers if str(c.get("name", "")).lower() == "flux"]
        if flux_ctrls:
            interval = flux_ctrls[0].get("interval", "10m")
            return (
                SafetyGuardVerdict(
                    self.name,
                    True,
                    f"Flux controller interval={interval} noted; verification hold must exceed sync interval.",
                    {"flux_interval": interval},
                ),
                None,
                None,
                None,
            )
        if _is_deny_sync_window_active(ctx.sync_windows):
            return (
                SafetyGuardVerdict(self.name, True, "Active deny sync window verified (auto-sync suspended)."),
                None,
                None,
                None,
            )
        return SafetyGuardVerdict(self.name, True, "No blocking sync-window constraint."), None, None, None


class IdempotencyReversibilityGuard:
    name = "idempotency_and_reversibility"

    def evaluate(self, ctx: SafetyContext):
        if not ctx.idempotency_key or len(ctx.idempotency_key.strip()) < 3:
            msg = "Action requires a valid non-empty idempotency_key."
            return (
                SafetyGuardVerdict(self.name, False, msg),
                "VALIDATION_ERROR",
                msg,
                "Provide idempotency_key on every write action.",
            )
        if not ctx.is_reversible and not ctx.has_human_approval and not ctx.dry_run:
            msg = f"Irreversible action '{ctx.action_type}' requires explicit human approval."
            return SafetyGuardVerdict(self.name, False, msg), "APPROVAL_REQUIRED", msg, "Approve action before execution."
        return (
            SafetyGuardVerdict(
                self.name,
                True,
                f"idempotency_key='{ctx.idempotency_key}', idempotent={ctx.is_idempotent}, reversible={ctx.is_reversible}.",
            ),
            None,
            None,
            None,
        )


class BlastRadiusGuard:
    name = "blast_radius"

    def evaluate(self, ctx: SafetyContext):
        if not ctx.blast_radius_ok:
            return (
                SafetyGuardVerdict(self.name, False, ctx.blast_radius_reason),
                "BLAST_RADIUS_EXCEEDED",
                ctx.blast_radius_reason,
                "Narrow action scope or request manual review.",
            )
        # Field-level GitOps revert conflict check (e.g. CHG-2207 landed after culprit commit on same object)
        if ctx.target_change and ctx.all_target_changes and ctx.action_type in {"roll_back", "open_revert_pr"}:
            target_time = ensure_utc(ctx.target_change.committed_at)
            newer_emergency = [
                c
                for c in ctx.all_target_changes
                if c.object_name == ctx.target_change.object_name
                and ensure_utc(c.committed_at) > target_time
                and (c.is_emergency or c.change_record_id)
            ]
            if newer_emergency and not ctx.has_human_approval and not ctx.dry_run:
                conflict = newer_emergency[0]
                msg = (
                    f"Reverting {ctx.target_change.commit_sha or ctx.target_change.id} would undo newer emergency "
                    f"change {conflict.change_record_id or conflict.commit_sha} on {conflict.object_name}."
                )
                return (
                    SafetyGuardVerdict(self.name, False, msg, {"conflicting_change": conflict.change_record_id or conflict.id}),
                    "REVERT_CONFLICT",
                    msg,
                    "Resolve field-level merge conflict selectively instead of naive full-file revert.",
                )
        return SafetyGuardVerdict(self.name, True, ctx.blast_radius_reason), None, None, None


class AutonomyLevelGuard:
    name = "autonomy_level"

    _RANK = {
        AutonomyLevel.L0: 0,
        AutonomyLevel.L1: 1,
        AutonomyLevel.L2: 2,
        AutonomyLevel.L3: 3,
    }

    def evaluate(self, ctx: SafetyContext):
        effective = AutonomyLevel.L0 if ctx.kill_switch_active else ctx.incident_autonomy
        if ctx.dry_run:
            return (
                SafetyGuardVerdict(self.name, True, f"Dry-run permitted at effective autonomy {effective.value}."),
                None,
                None,
                None,
            )
        if effective == AutonomyLevel.L0:
            msg = "Autonomy level is L0 (Observe-only / Kill Switch active); execution blocked."
            return SafetyGuardVerdict(self.name, False, msg), "APPROVAL_REQUIRED", msg, "Deactivate kill switch or raise autonomy."
        if self._RANK[effective] < self._RANK[ctx.required_autonomy_for_auto] and not ctx.has_human_approval:
            msg = f"Autonomy {effective.value} requires human approval for '{ctx.action_type}' (auto requires {ctx.required_autonomy_for_auto.value})."
            return SafetyGuardVerdict(self.name, False, msg), "APPROVAL_REQUIRED", msg, "Obtain operator approval first."
        return SafetyGuardVerdict(self.name, True, f"Autonomy {effective.value} satisfied."), None, None, None


class HumanApprovalGuard:
    name = "human_approval"

    def evaluate(self, ctx: SafetyContext):
        if ctx.dry_run:
            return SafetyGuardVerdict(self.name, True, "Dry-run bypasses live execution approval."), None, None, None
        effective = AutonomyLevel.L0 if ctx.kill_switch_active else ctx.incident_autonomy
        if effective != AutonomyLevel.L3 and not ctx.has_human_approval:
            msg = f"Action '{ctx.action_type}' on '{ctx.target}' requires recorded human approval."
            return (
                SafetyGuardVerdict(self.name, False, msg),
                "APPROVAL_REQUIRED",
                msg,
                "Submit approval via POST /incidents/{id}/approvals before executing.",
            )
        if not ctx.is_idempotent and not ctx.has_human_approval:
            msg = f"Non-idempotent action '{ctx.action_type}' always requires human approval."
            return SafetyGuardVerdict(self.name, False, msg), "APPROVAL_REQUIRED", msg, "Human approval required."
        return (
            SafetyGuardVerdict(self.name, True, f"Approval verified (approved_by={ctx.approved_by or 'L3-policy'})."),
            None,
            None,
            None,
        )


DEFAULT_SAFETY_CHAIN: tuple[SafetyGuard, ...] = (
    HumanRecencyGuard(),
    EmergencyPatternGuard(),
    SelfHealOwnershipGuard(),
    SyncWindowGuard(),
    IdempotencyReversibilityGuard(),
    BlastRadiusGuard(),
    AutonomyLevelGuard(),
    HumanApprovalGuard(),
)


def evaluate_safety_chain(
    ctx: SafetyContext,
    chain: tuple[SafetyGuard, ...] | list[SafetyGuard] = DEFAULT_SAFETY_CHAIN,
) -> SafetyGateOutcome:
    """Execute all ordered Chain-of-Responsibility safety guards and surface first failure."""
    verdicts: list[SafetyGuardVerdict] = []
    first_failure: tuple[str, str | None, str | None, str | None] | None = None
    for guard in chain:
        verdict, code, msg, detail = guard.evaluate(ctx)
        verdicts.append(verdict)
        if not verdict.passed and first_failure is None:
            first_failure = (guard.name, code, msg, detail)
    if first_failure is not None:
        return SafetyGateOutcome(
            allowed=False,
            blocked_by_guard=first_failure[0],
            failure_code=first_failure[1],
            failure_message=first_failure[2],
            failure_detail=first_failure[3],
            verdicts=verdicts,
        )
    return SafetyGateOutcome(
        allowed=True,
        blocked_by_guard=None,
        failure_code=None,
        failure_message=None,
        failure_detail=None,
        verdicts=verdicts,
    )
