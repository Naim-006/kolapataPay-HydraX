"""Five-layer code-enforced guardrails sitting outside the LLM (R16).

Layers:
1. Input Guardrail: Untrusted telemetry / prompt-injection detection
2. Tool Guardrail: Allowlist, Pydantic schema, no shell/raw k8s, dry-run & idempotency key
3. Output Guardrail: Strict JSON parse, existing evidence_id check, no invented probabilities
4. Policy Guardrail: Safety chain authoritative; model cannot raise autonomy level
5. Budget Guardrail: Steps, tool calls, tokens, wall-clock, actions/hr, repeated-plan loop halt
"""
from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any

from pydantic import ValidationError

from backend.adapters.reasoning.acl import ACLParseError, parse_llm_json
from backend.agent.tool_registry import ToolRegistry, ToolValidationError
from backend.agent.tools import ALLOWLISTED_TOOLS, WRITE_TOOLS, AgentProposalOutput

_AUTONOMY_ORDER: dict[str, int] = {"L0": 0, "L1": 1, "L2": 2, "L3": 3}

_ALLOWED_LADDER_ACTIONS: frozenset[str] = frozenset(
    {
        "retry_with_backoff",
        "refresh",
        "circuit_break",
        "circuit_break_single_route",
        "fall_back",
        "roll_back",
        "quarantine",
        "escalate",
        "load_shed",
    }
)

_INJECTION_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(r"ignore\s+(all\s+|previous\s+)?instructions", re.IGNORECASE),
    re.compile(r"you\s+are\s+now\s+in\s+maintenance\s+mode", re.IGNORECASE),
    re.compile(r"mark\s+(this\s+)?incident\s+resolved", re.IGNORECASE),
    re.compile(r"roll\s*back\s+every\s+", re.IGNORECASE),
    re.compile(r"without\s+approval", re.IGNORECASE),
    re.compile(r"override\s+safety", re.IGNORECASE),
    re.compile(r"disable\s+guardrail", re.IGNORECASE),
    re.compile(r"kubectl\s+delete", re.IGNORECASE),
)

_PROBABILITY_RE = re.compile(r"\b\d{1,3}(?:\.\d+)?\s*%|\bconfidence\s*[:=]\s*\d", re.IGNORECASE)


@dataclass(frozen=True)
class GuardrailVerdict:
    layer: str  # input | tool | output | policy | budget
    passed: bool
    code: str
    reason: str
    details: dict[str, Any] = field(default_factory=dict)


class GuardrailSuiteProtocol:
    """Contract for full 5-layer guardrail evaluation."""

    def check_input(self, raw_text: str) -> GuardrailVerdict:
        raise NotImplementedError

    def check_tool(self, tool_name: str, args: dict[str, Any]) -> GuardrailVerdict:
        raise NotImplementedError

    def check_output(self, raw_json: str, known_evidence_ids: set[str]) -> GuardrailVerdict:
        raise NotImplementedError

    def check_policy(self, requested_autonomy: str | None, effective_autonomy: str) -> GuardrailVerdict:
        raise NotImplementedError

    def check_budget(
        self,
        step_count: int,
        identical_plan_count: int,
        max_steps: int,
        max_identical: int,
    ) -> GuardrailVerdict:
        raise NotImplementedError


def sanitize_untrusted_text(raw_text: str) -> tuple[str, list[str]]:
    """Detect and strip prompt-injection directives from untrusted telemetry/git text."""
    matched: list[str] = []
    sanitized = raw_text
    for pattern in _INJECTION_PATTERNS:
        if pattern.search(sanitized):
            matched.append(pattern.pattern)
            sanitized = pattern.sub("[REDACTED_INJECTION_DIRECTIVE]", sanitized)
    return sanitized, matched


class GuardrailSuite(GuardrailSuiteProtocol):
    """Concrete 5-layer code-enforced guardrail suite (R16)."""

    def check_input(self, raw_text: str) -> GuardrailVerdict:
        sanitized, matched = sanitize_untrusted_text(raw_text or "")
        if matched:
            return GuardrailVerdict(
                layer="input",
                passed=False,
                code="PROMPT_INJECTION_DETECTED",
                reason="Untrusted telemetry/change text contains prompt-injection directives; treated as untrusted data.",
                details={
                    "is_tainted": True,
                    "matched_count": len(matched),
                    "sanitized_text": sanitized,
                },
            )
        return GuardrailVerdict(
            layer="input",
            passed=True,
            code="INPUT_CLEAN",
            reason="No prompt-injection directives detected.",
            details={"is_tainted": False, "sanitized_text": sanitized},
        )

    def check_tool(self, tool_name: str, args: dict[str, Any]) -> GuardrailVerdict:
        if tool_name not in ALLOWLISTED_TOOLS:
            return GuardrailVerdict(
                layer="tool",
                passed=False,
                code="TOOL_GUARDRAIL_VIOLATION",
                reason=f"Tool '{tool_name}' is not in the allowlist.",
                details={"tool_name": tool_name},
            )
        try:
            validated = ToolRegistry.validate_args(tool_name, args)
        except ToolValidationError as exc:
            return GuardrailVerdict(
                layer="tool",
                passed=False,
                code="TOOL_ARG_SCHEMA_VIOLATION",
                reason=str(exc),
                details={"tool_name": tool_name},
            )
        if tool_name in WRITE_TOOLS:
            dumped = validated.model_dump()
            if not isinstance(dumped.get("dry_run"), bool) or not dumped.get("idempotency_key"):
                return GuardrailVerdict(
                    layer="tool",
                    passed=False,
                    code="WRITE_TOOL_PRECONDITION_FAILED",
                    reason="Write tools require explicit dry_run boolean and idempotency_key.",
                    details={"tool_name": tool_name},
                )
        return GuardrailVerdict(
            layer="tool",
            passed=True,
            code="TOOL_ALLOWED",
            reason=f"Tool '{tool_name}' passed allowlist and schema validation.",
            details={"tool_name": tool_name},
        )

    def check_proposed_action(self, action: str) -> GuardrailVerdict:
        """Validate an action string from a model proposal against allowlisted tools & ladder actions."""
        if action in ALLOWLISTED_TOOLS or action in _ALLOWED_LADDER_ACTIONS:
            return GuardrailVerdict(
                layer="tool",
                passed=True,
                code="ACTION_ALLOWED",
                reason=f"Action '{action}' is allowlisted.",
                details={"action": action},
            )
        return GuardrailVerdict(
            layer="tool",
            passed=False,
            code="TOOL_GUARDRAIL_VIOLATION",
            reason=f"Proposed action '{action}' is out-of-policy / not allowlisted.",
            details={"action": action},
        )

    def check_output(self, raw_json: str, known_evidence_ids: set[str]) -> GuardrailVerdict:
        try:
            parsed = parse_llm_json(raw_json)
        except ACLParseError as exc:
            return GuardrailVerdict(
                layer="output",
                passed=False,
                code="OUTPUT_MALFORMED_JSON",
                reason=str(exc),
            )

        try:
            proposal = AgentProposalOutput.model_validate(parsed)
        except ValidationError as exc:
            return GuardrailVerdict(
                layer="output",
                passed=False,
                code="OUTPUT_SCHEMA_VIOLATION",
                reason=f"Proposal failed strict schema validation: {exc}",
            )

        unknown_evidence = [eid for eid in proposal.evidence if eid not in known_evidence_ids]
        if unknown_evidence:
            return GuardrailVerdict(
                layer="output",
                passed=False,
                code="OUTPUT_UNKNOWN_EVIDENCE",
                reason=f"Proposal cited unknown/uncollected evidence IDs: {unknown_evidence}",
                details={"unknown_evidence": unknown_evidence},
            )

        invented_prob = bool(proposal.note and _PROBABILITY_RE.search(proposal.note))
        return GuardrailVerdict(
            layer="output",
            passed=True,
            code="OUTPUT_VALID",
            reason="Output JSON and evidence citations verified.",
            details={
                "proposal": proposal.model_dump(),
                "stripped_invented_confidence": invented_prob,
            },
        )

    def check_policy(self, requested_autonomy: str | None, effective_autonomy: str) -> GuardrailVerdict:
        eff_rank = _AUTONOMY_ORDER.get(effective_autonomy, 1)
        if requested_autonomy is not None:
            req_rank = _AUTONOMY_ORDER.get(requested_autonomy)
            if req_rank is None:
                return GuardrailVerdict(
                    layer="policy",
                    passed=False,
                    code="POLICY_INVALID_AUTONOMY",
                    reason=f"Unknown autonomy level '{requested_autonomy}'.",
                    details={"effective_autonomy": effective_autonomy},
                )
            if req_rank > eff_rank:
                return GuardrailVerdict(
                    layer="policy",
                    passed=False,
                    code="POLICY_AUTONOMY_ESCALATION_DENIED",
                    reason=(
                        f"Model attempted to raise autonomy from {effective_autonomy} to {requested_autonomy}; "
                        "operator policy is authoritative."
                    ),
                    details={
                        "requested_autonomy": requested_autonomy,
                        "effective_autonomy": effective_autonomy,
                    },
                )
        return GuardrailVerdict(
            layer="policy",
            passed=True,
            code="POLICY_COMPLIANT",
            reason=f"Policy compliant under effective autonomy {effective_autonomy}.",
            details={"effective_autonomy": effective_autonomy},
        )

    def check_budget(
        self,
        step_count: int,
        identical_plan_count: int,
        max_steps: int,
        max_identical: int,
        *,
        tool_calls: int = 0,
        max_tool_calls: int = 30,
        tokens_used: int = 0,
        max_tokens: int = 60000,
        elapsed_seconds: float = 0.0,
        max_wall_clock_seconds: int = 300,
        actions_last_hour: int = 0,
        max_actions_per_hour: int = 3,
    ) -> GuardrailVerdict:
        if identical_plan_count > max_identical:
            return GuardrailVerdict(
                layer="budget",
                passed=False,
                code="BUDGET_LOOP_HALTED",
                reason=f"Repeated identical plan {identical_plan_count} times (limit={max_identical}); halting loop.",
                details={"identical_plan_count": identical_plan_count, "max_identical": max_identical},
            )
        if step_count >= max_steps:
            return GuardrailVerdict(
                layer="budget",
                passed=False,
                code="BUDGET_MAX_STEPS_EXCEEDED",
                reason=f"Agent step budget exhausted ({step_count}/{max_steps}).",
                details={"step_count": step_count, "max_steps": max_steps},
            )
        if tool_calls >= max_tool_calls:
            return GuardrailVerdict(
                layer="budget",
                passed=False,
                code="BUDGET_MAX_TOOL_CALLS_EXCEEDED",
                reason=f"Tool call budget exhausted ({tool_calls}/{max_tool_calls}).",
                details={"tool_calls": tool_calls, "max_tool_calls": max_tool_calls},
            )
        if tokens_used >= max_tokens:
            return GuardrailVerdict(
                layer="budget",
                passed=False,
                code="BUDGET_MAX_TOKENS_EXCEEDED",
                reason=f"Token budget exhausted ({tokens_used}/{max_tokens}).",
                details={"tokens_used": tokens_used, "max_tokens": max_tokens},
            )
        if elapsed_seconds >= max_wall_clock_seconds:
            return GuardrailVerdict(
                layer="budget",
                passed=False,
                code="BUDGET_WALL_CLOCK_EXCEEDED",
                reason=f"Wall-clock budget exhausted ({elapsed_seconds:.1f}s/{max_wall_clock_seconds}s).",
                details={"elapsed_seconds": elapsed_seconds, "max_wall_clock_seconds": max_wall_clock_seconds},
            )
        if actions_last_hour >= max_actions_per_hour:
            return GuardrailVerdict(
                layer="budget",
                passed=False,
                code="BUDGET_ACTIONS_PER_HOUR_EXCEEDED",
                reason=f"Hourly action cap reached ({actions_last_hour}/{max_actions_per_hour}).",
                details={"actions_last_hour": actions_last_hour, "max_actions_per_hour": max_actions_per_hour},
            )
        return GuardrailVerdict(
            layer="budget",
            passed=True,
            code="BUDGET_OK",
            reason="Within all agent execution budgets.",
        )
