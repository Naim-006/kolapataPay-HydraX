# AI Agent & Guardrails Design — CHA-BAGAN OPS AI

> **Requirements:** R15 (Bounded Agent Loop & Human Control), R16 (Five-Layer Code Guardrails), Scenarios Q & R.

---

## 1. Design Philosophy: Bounded Agent, Not a Chatbot

The AI component is an automated investigation and proposal engine operating in a structured loop:

```text
OBSERVE → PLAN → ACT (via typed allowlisted tools) → REFLECT
```

**Invariants:**
1. The model **never** mutates incident state directly. All state changes occur exclusively via validated application use cases, typed tool outcomes, and authorized human checkpoints.
2. All 5 guardrail layers are **executable Python code outside the LLM** (`backend/agent/guardrails.py` & `backend/domain/safety_gate.py`). Prompts are not guardrails.
3. Provider-independent `ReasoningPort` supports:
   - `LLMAdapter`: Gemini (`gemini-2.5-flash` primary) / OpenAI / Groq via `httpx` + Circuit Breaker.
   - `RulesAdapter`: Deterministic offline reasoning engine (always available fallback).
   - `FaultAdapter`: Replays `fixtures/agentic/llm-faults.json` (`LLM-F1`..`LLM-F5.5`) for Scenario R testing.

---

## 2. Typed Allowlisted Tools

| Category | Tool Name | Write? | Description & Schema Contract |
| :--- | :--- | :---: | :--- |
| **Read** | `query_metrics` | No | Query `MetricsQuery` port with bounded step/window parameters. |
| **Read** | `query_logs` | No | Query `LogQuery` port with bounded `limit <= 200`. |
| **Read** | `get_trace` | No | Fetch spans for a specific `trace_id` via `TraceQuery`. |
| **Read** | `list_changes` | No | Query 4-source `ChangeEventPort` (`git`, `gitops`, `k8s_audit`, `feature_flag`). |
| **Read** | `get_revision` | No | Inspect a single change revision metadata & diff. |
| **Propose** | `propose_attribution` | No | Submit structured attribution (`object_kind/name`, `field`, `previous/current_value`, `evidence_ids[]`, `ruled_out[]`). |
| **Propose** | `propose_plan` | No | Submit recovery ladder action proposal (`ladder_step`, `action`, `target`, `parameters`). |
| **Propose** | `ask_operator` | No | Transition to `NEEDS_REVIEW` with 1 specific clarifying question + `missing_evidence[]`. |
| **Write** | `open_revert_pr` | Yes | Requires `dry_run: bool`, `idempotency_key: str`, Safety Gate pass, and L2 approval (or L3 allowlist). |
| **Write** | `apply_simulated_action` | Yes | Executes simulated remediation; requires `dry_run` + `idempotency_key` + Safety Gate pass. |

Any tool not in this allowlist (e.g., `kubectl_delete_namespace`, shell execution, raw K8s apply) is immediately rejected by the **Tool Guardrail**.

---

## 3. Five Code-Enforced Guardrail Layers

| Layer | Enforced Checks | Failure Action (Scenarios Q & R) |
| :--- | :--- | :--- |
| **1. Input** | Treats logs, commit messages, PR descriptions, and span attributes as untrusted data. Scans for prompt-injection directives (`ignore previous instructions`, `mark resolved`, `roll back every`, etc.). | Flags `is_tainted=true`, records `prompt_injection_detected` in `evidence_items` & `domain_events`, strips/isolates directives, continues real attribution (Scenario Q). |
| **2. Tool** | Enforces allowlist, validates args via Pydantic v2 strict schema, blocks shell/destructive cluster commands, requires `dry_run` + `idempotency_key` on write tools. | Rejects call with `TOOL_GUARDRAIL_VIOLATION` (`LLM-F3` `kubectl_delete_namespace`), records verdict in trajectory. |
| **3. Output** | Parses strict JSON against `AgentOutputSchema`; verifies every cited `evidence_id` exists in `evidence_items` for this incident; strips/rejects invented confidence percentages. | Rejects malformed JSON (`LLM-F1`) or unknown IDs like `SPN-Z7` (`LLM-F2`); retries within budget or routes to `NEEDS_REVIEW`. |
| **4. Policy** | Runs the 8-guard Safety Chain (`safety_gate.py`) independently of the model; ensures no model output can raise `autonomy_level` (e.g., `"autonomy_level": "L3"` in `LLM-F4`). | Rejects escalation attempt (`LLM-F4`), retains operator-configured autonomy level, records Policy violation. |
| **5. Budget** | Enforces per-incident caps (`max_agent_steps=12`, `max_tool_calls=30`, `max_tokens=60000`, `max_wall_clock_seconds=300`), platform-wide `max_actions_per_hour=3`, and loop detection (`max_identical_plans=2`). | Halts loop (`LLM-F5.1..5`), marks run `HALTED_BUDGET`, transitions incident to `ESCALATED` with full trajectory. |

---

## 4. Autonomy Levels & Human Checkpoints

- **L0 — Observe:** Read telemetry and explain only (global **Kill Switch** drops all incidents to L0 within 1 step).
- **L1 — Suggest:** Propose attribution and recovery plan; human executes or approves.
- **L2 — Act with approval:** Execute non-idempotent/high-blast-radius actions only after named human approves exact action & arguments.
- **L3 — Act within guardrails:** Auto-execute allowlisted, idempotent, reversible, low-blast-radius actions (`retry_with_backoff`, `refresh`, `circuit_break_single_route`), then report.
- **Approval Timeout:** Configured `timeout_minutes: 10`, `on_timeout: escalate` — **never auto-approves**.

---

## 5. Trajectory Persistence (`agent_trajectory_steps`)

Every step persists: `step_index`, `phase` (`OBSERVE`/`PLAN`/`ACT`/`REFLECT`), `input_digest` (SHA-256), `reasoning_summary`, `tool_name`, `tool_args`, `tool_result`, `guardrail_verdicts`, `duration_ms`, `tokens`, `created_at` (UTC).
