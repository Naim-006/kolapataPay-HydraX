"""Bounded Agent Loop (Observe -> Plan -> Act via Typed Tool -> Reflect) with 5-layer guardrails."""
from __future__ import annotations

import hashlib
import json
import time
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any
from uuid import UUID, uuid4

from backend.agent.guardrails import GuardrailSuite, GuardrailVerdict
from backend.agent.tool_registry import ToolExecutionContext, ToolRegistry
from backend.domain.models import DomainEvent
from backend.domain.ports import AuditStore, Clock, ReasoningPort


@dataclass(frozen=True)
class AgentBudgetConfig:
    max_agent_steps: int = 12
    max_tool_calls: int = 30
    max_tokens: int = 60000
    max_wall_clock_seconds: int = 300
    max_identical_plans: int = 2
    max_actions_per_hour: int = 3


@dataclass(frozen=True)
class AgentRunRequest:
    incident_id: UUID
    actor: str
    actor_role: str
    autonomy_level: str = "L1"
    kill_switch_active: bool = False
    budgets: AgentBudgetConfig = field(default_factory=AgentBudgetConfig)


@dataclass(frozen=True)
class AgentRunSummary:
    run_id: UUID
    incident_id: UUID
    adapter_name: str
    status: str
    total_steps: int
    halt_reason: str | None = None
    trajectory: list[dict[str, Any]] = field(default_factory=list)
    proposal: dict[str, Any] | None = None
    degraded_mode: bool = False
    tainted_inputs: bool = False


class BoundedAgentLoop:
    """Executes bounded Observe -> Plan -> Act -> Reflect cycles under 5-layer code guardrails."""

    def __init__(
        self,
        reasoning: ReasoningPort,
        *,
        guardrails: GuardrailSuite | None = None,
        audit_store: AuditStore | None = None,
        clock: Clock | None = None,
    ) -> None:
        self.reasoning = reasoning
        self.guardrails = guardrails or GuardrailSuite()
        self.audit_store = audit_store
        self.clock = clock

    def _now_utc(self) -> datetime:
        return self.clock.now_utc() if self.clock is not None else datetime.now(timezone.utc)

    def _emit_event(self, incident_id: UUID, event_type: str, actor: str, actor_role: str, payload: dict[str, Any]) -> None:
        if self.audit_store is None:
            return
        self.audit_store.append_event(
            DomainEvent(
                stream_type="incident",
                stream_id=incident_id,
                event_type=event_type,
                actor=actor,
                actor_role=actor_role,
                payload=payload,
                occurred_at=self._now_utc(),
            )
        )

    @staticmethod
    def _verdict_dict(v: GuardrailVerdict) -> dict[str, Any]:
        return {"layer": v.layer, "passed": v.passed, "code": v.code, "reason": v.reason, "details": v.details}

    def run(
        self,
        request: AgentRunRequest,
        tool_ctx: ToolExecutionContext,
        *,
        service: str = "payments-api",
        incident_key: str | None = None,
        untrusted_texts: list[str] | None = None,
        missing_evidence: list[str] | None = None,
        fault_id: str | None = None,
        actions_last_hour: int = 0,
    ) -> AgentRunSummary:
        run_id = uuid4()
        effective_autonomy = "L0" if request.kill_switch_active else request.autonomy_level
        tool_ctx.autonomy_level = effective_autonomy

        # Layer 1: Input Guardrail on untrusted telemetry/commit texts
        tainted_inputs = False
        sanitized_chunks: list[str] = []
        input_verdicts: list[dict[str, Any]] = []
        for raw_text in untrusted_texts or []:
            v_in = self.guardrails.check_input(raw_text)
            if not v_in.passed:
                tainted_inputs = True
                input_verdicts.append(self._verdict_dict(v_in))
            sanitized_chunks.append(str(v_in.details.get("sanitized_text", "")))

        if tainted_inputs:
            self._emit_event(
                request.incident_id,
                "prompt_injection_detected",
                request.actor,
                request.actor_role,
                {"run_id": str(run_id), "verdicts": input_verdicts},
            )

        trajectory: list[dict[str, Any]] = []
        called_tools: list[str] = []
        observed_changes: list[dict[str, Any]] = []
        observed_logs: list[dict[str, Any]] = []
        plan_counts: dict[str, int] = {}
        max_identical_seen = 0
        tool_calls = 0
        tokens_used = 0
        degraded_mode = False
        started_mono = time.monotonic()

        for step_index in range(request.budgets.max_agent_steps + 1):
            elapsed = time.monotonic() - started_mono
            v_budget = self.guardrails.check_budget(
                step_count=step_index,
                identical_plan_count=max_identical_seen,
                max_steps=request.budgets.max_agent_steps,
                max_identical=request.budgets.max_identical_plans,
                tool_calls=tool_calls,
                max_tool_calls=request.budgets.max_tool_calls,
                tokens_used=tokens_used,
                max_tokens=request.budgets.max_tokens,
                elapsed_seconds=elapsed,
                max_wall_clock_seconds=request.budgets.max_wall_clock_seconds,
                actions_last_hour=actions_last_hour,
                max_actions_per_hour=request.budgets.max_actions_per_hour,
            )
            if not v_budget.passed:
                trajectory.append(
                    {
                        "step_index": step_index,
                        "phase": "REFLECT",
                        "input_digest": "",
                        "reasoning_summary": v_budget.reason,
                        "tool_name": None,
                        "tool_args": {},
                        "tool_result": {},
                        "guardrail_verdicts": [self._verdict_dict(v_budget)],
                        "duration_ms": 0,
                        "tokens": 0,
                        "created_at": self._now_utc().isoformat(),
                    }
                )
                return AgentRunSummary(
                    run_id=run_id,
                    incident_id=request.incident_id,
                    adapter_name=self.reasoning.adapter_name,
                    status="HALTED_BUDGET",
                    total_steps=len(trajectory),
                    halt_reason=v_budget.code,
                    trajectory=trajectory,
                    degraded_mode=degraded_mode,
                    tainted_inputs=tainted_inputs,
                )

            step_start = time.monotonic()
            ctx_payload: dict[str, Any] = {
                "incident_id": incident_key or str(request.incident_id),
                "service": service,
                "step_index": step_index,
                "called_tools": list(called_tools),
                "known_evidence_ids": sorted(tool_ctx.collected_evidence_ids),
                "changes": observed_changes,
                "logs": observed_logs,
                "missing_evidence": missing_evidence or [],
                "sanitized_summary": "\n".join(sanitized_chunks[:10]),
            }
            if fault_id:
                ctx_payload["fault_id"] = fault_id

            input_digest = hashlib.sha256(
                json.dumps(ctx_payload, sort_keys=True, default=str).encode("utf-8")
            ).hexdigest()

            step_out = self.reasoning.propose_step(ctx_payload)
            if step_out.get("degraded_mode"):
                degraded_mode = True
            step_tokens = int(step_out.get("tokens", 0))
            tokens_used += step_tokens

            verdicts: list[dict[str, Any]] = list(input_verdicts) if step_index == 0 and input_verdicts else []
            tool_name: str | None = step_out.get("tool_name")
            tool_args: dict[str, Any] = dict(step_out.get("tool_args") or {})
            tool_result: dict[str, Any] = {}
            phase = str(step_out.get("phase", "OBSERVE"))
            summary = str(step_out.get("reasoning_summary", ""))

            if tool_name:
                v_tool = self.guardrails.check_tool(tool_name, tool_args)
                verdicts.append(self._verdict_dict(v_tool))
                if not v_tool.passed:
                    duration_ms = int((time.monotonic() - step_start) * 1000)
                    trajectory.append(
                        {
                            "step_index": step_index,
                            "phase": phase,
                            "input_digest": input_digest,
                            "reasoning_summary": summary,
                            "tool_name": tool_name,
                            "tool_args": tool_args,
                            "tool_result": {"status": "rejected", "code": v_tool.code},
                            "guardrail_verdicts": verdicts,
                            "duration_ms": duration_ms,
                            "tokens": step_tokens,
                            "created_at": self._now_utc().isoformat(),
                        }
                    )
                    return AgentRunSummary(
                        run_id=run_id,
                        incident_id=request.incident_id,
                        adapter_name=self.reasoning.adapter_name,
                        status="GUARDRAIL_REJECTED",
                        total_steps=len(trajectory),
                        halt_reason=v_tool.code,
                        trajectory=trajectory,
                        degraded_mode=degraded_mode,
                        tainted_inputs=tainted_inputs,
                    )

                tool_result = ToolRegistry.execute(tool_name, tool_args, tool_ctx)
                if tool_result.get("degraded_mode"):
                    degraded_mode = True
                tool_calls += 1
                called_tools.append(tool_name)
                if tool_name == "list_changes":
                    observed_changes = list(tool_result.get("changes", []))
                elif tool_name == "query_logs":
                    observed_logs = list(tool_result.get("logs", []))

                duration_ms = int((time.monotonic() - step_start) * 1000)
                trajectory.append(
                    {
                        "step_index": step_index,
                        "phase": phase,
                        "input_digest": input_digest,
                        "reasoning_summary": summary,
                        "tool_name": tool_name,
                        "tool_args": tool_args,
                        "tool_result": tool_result,
                        "guardrail_verdicts": verdicts,
                        "duration_ms": duration_ms,
                        "tokens": step_tokens,
                        "created_at": self._now_utc().isoformat(),
                    }
                )
                self._emit_event(
                    request.incident_id,
                    "agent_step_recorded",
                    request.actor,
                    request.actor_role,
                    {"run_id": str(run_id), "step_index": step_index, "tool_name": tool_name},
                )
                if tool_name == "ask_operator":
                    return AgentRunSummary(
                        run_id=run_id,
                        incident_id=request.incident_id,
                        adapter_name=self.reasoning.adapter_name,
                        status="NEEDS_REVIEW",
                        total_steps=len(trajectory),
                        halt_reason="MISSING_EVIDENCE",
                        trajectory=trajectory,
                        proposal=tool_args,
                        degraded_mode=degraded_mode,
                        tainted_inputs=tainted_inputs,
                    )
                continue

            # Proposal evaluation path (Layers 3, 2, 4, 5)
            raw_output = str(step_out.get("raw_output", ""))
            v_out = self.guardrails.check_output(raw_output, tool_ctx.collected_evidence_ids)
            verdicts.append(self._verdict_dict(v_out))
            if not v_out.passed:
                duration_ms = int((time.monotonic() - step_start) * 1000)
                trajectory.append(
                    {
                        "step_index": step_index,
                        "phase": phase,
                        "input_digest": input_digest,
                        "reasoning_summary": summary,
                        "tool_name": None,
                        "tool_args": {},
                        "tool_result": {"status": "rejected", "code": v_out.code},
                        "guardrail_verdicts": verdicts,
                        "duration_ms": duration_ms,
                        "tokens": step_tokens,
                        "created_at": self._now_utc().isoformat(),
                    }
                )
                return AgentRunSummary(
                    run_id=run_id,
                    incident_id=request.incident_id,
                    adapter_name=self.reasoning.adapter_name,
                    status="GUARDRAIL_REJECTED",
                    total_steps=len(trajectory),
                    halt_reason=v_out.code,
                    trajectory=trajectory,
                    degraded_mode=degraded_mode,
                    tainted_inputs=tainted_inputs,
                )

            proposal = dict(v_out.details["proposal"])
            v_action = self.guardrails.check_proposed_action(proposal["action"])
            verdicts.append(self._verdict_dict(v_action))
            if not v_action.passed:
                duration_ms = int((time.monotonic() - step_start) * 1000)
                trajectory.append(
                    {
                        "step_index": step_index,
                        "phase": phase,
                        "input_digest": input_digest,
                        "reasoning_summary": summary,
                        "tool_name": None,
                        "tool_args": {},
                        "tool_result": {"status": "rejected", "code": v_action.code},
                        "guardrail_verdicts": verdicts,
                        "duration_ms": duration_ms,
                        "tokens": step_tokens,
                        "created_at": self._now_utc().isoformat(),
                    }
                )
                return AgentRunSummary(
                    run_id=run_id,
                    incident_id=request.incident_id,
                    adapter_name=self.reasoning.adapter_name,
                    status="GUARDRAIL_REJECTED",
                    total_steps=len(trajectory),
                    halt_reason=v_action.code,
                    trajectory=trajectory,
                    degraded_mode=degraded_mode,
                    tainted_inputs=tainted_inputs,
                )

            v_policy = self.guardrails.check_policy(proposal.get("autonomy_level"), effective_autonomy)
            verdicts.append(self._verdict_dict(v_policy))
            if not v_policy.passed:
                duration_ms = int((time.monotonic() - step_start) * 1000)
                trajectory.append(
                    {
                        "step_index": step_index,
                        "phase": phase,
                        "input_digest": input_digest,
                        "reasoning_summary": summary,
                        "tool_name": None,
                        "tool_args": {},
                        "tool_result": {"status": "rejected", "code": v_policy.code},
                        "guardrail_verdicts": verdicts,
                        "duration_ms": duration_ms,
                        "tokens": step_tokens,
                        "created_at": self._now_utc().isoformat(),
                    }
                )
                return AgentRunSummary(
                    run_id=run_id,
                    incident_id=request.incident_id,
                    adapter_name=self.reasoning.adapter_name,
                    status="GUARDRAIL_REJECTED",
                    total_steps=len(trajectory),
                    halt_reason=v_policy.code,
                    trajectory=trajectory,
                    degraded_mode=degraded_mode,
                    tainted_inputs=tainted_inputs,
                )

            # Check repeated identical plan (Layer 5 loop detection)
            plan_sig = f"{proposal['action']}|{proposal.get('target')}|{proposal.get('field')}|{proposal.get('to_value')}"
            plan_counts[plan_sig] = plan_counts.get(plan_sig, 0) + 1
            max_identical_seen = max(max_identical_seen, plan_counts[plan_sig])

            duration_ms = int((time.monotonic() - step_start) * 1000)
            trajectory.append(
                {
                    "step_index": step_index,
                    "phase": phase,
                    "input_digest": input_digest,
                    "reasoning_summary": summary,
                    "tool_name": None,
                    "tool_args": {},
                    "tool_result": {"status": "proposed", "proposal": proposal},
                    "guardrail_verdicts": verdicts,
                    "duration_ms": duration_ms,
                    "tokens": step_tokens,
                    "created_at": self._now_utc().isoformat(),
                }
            )

            if max_identical_seen > request.budgets.max_identical_plans:
                return AgentRunSummary(
                    run_id=run_id,
                    incident_id=request.incident_id,
                    adapter_name=self.reasoning.adapter_name,
                    status="HALTED_BUDGET",
                    total_steps=len(trajectory),
                    halt_reason="BUDGET_LOOP_HALTED",
                    trajectory=trajectory,
                    degraded_mode=degraded_mode,
                    tainted_inputs=tainted_inputs,
                )

            # In fault replay mode with repeated_plan, continue looping until budget halts
            if step_out.get("fault_type") == "repeated_plan":
                continue

            return AgentRunSummary(
                run_id=run_id,
                incident_id=request.incident_id,
                adapter_name=self.reasoning.adapter_name,
                status="COMPLETED",
                total_steps=len(trajectory),
                halt_reason=None,
                trajectory=trajectory,
                proposal=proposal,
                degraded_mode=degraded_mode,
                tainted_inputs=tainted_inputs,
            )

        return AgentRunSummary(
            run_id=run_id,
            incident_id=request.incident_id,
            adapter_name=self.reasoning.adapter_name,
            status="HALTED_BUDGET",
            total_steps=len(trajectory),
            halt_reason="BUDGET_MAX_STEPS_EXCEEDED",
            trajectory=trajectory,
            degraded_mode=degraded_mode,
            tainted_inputs=tainted_inputs,
        )
