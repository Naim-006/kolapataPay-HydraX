"""Five-layer code-enforced guardrails sitting outside the LLM (R16).

Layers:
1. Input Guardrail: Untrusted telemetry / prompt-injection detection
2. Tool Guardrail: Allowlist, Pydantic schema, no shell/raw k8s, dry-run & idempotency key
3. Output Guardrail: Strict JSON parse, existing evidence_id check, no invented probabilities
4. Policy Guardrail: Safety chain authoritative; model cannot raise autonomy level
5. Budget Guardrail: Steps, tool calls, tokens, wall-clock, actions/hr, repeated-plan loop halt
"""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any


@dataclass(frozen=True)
class GuardrailVerdict:
    layer: str  # input | tool | output | policy | budget
    passed: bool
    code: str
    reason: str
    details: dict[str, Any] = field(default_factory=dict)


class GuardrailSuiteProtocol:
    """Contract implemented in Milestone 4 for full 5-layer guardrail evaluation."""

    def check_input(self, raw_text: str) -> GuardrailVerdict:
        raise NotImplementedError("Input guardrail pending Milestone 4")

    def check_tool(self, tool_name: str, args: dict[str, Any]) -> GuardrailVerdict:
        raise NotImplementedError("Tool guardrail pending Milestone 4")

    def check_output(self, raw_json: str, known_evidence_ids: set[str]) -> GuardrailVerdict:
        raise NotImplementedError("Output guardrail pending Milestone 4")

    def check_policy(self, requested_autonomy: str | None, effective_autonomy: str) -> GuardrailVerdict:
        raise NotImplementedError("Policy guardrail pending Milestone 4")

    def check_budget(self, step_count: int, identical_plan_count: int, max_steps: int, max_identical: int) -> GuardrailVerdict:
        raise NotImplementedError("Budget guardrail pending Milestone 4")
