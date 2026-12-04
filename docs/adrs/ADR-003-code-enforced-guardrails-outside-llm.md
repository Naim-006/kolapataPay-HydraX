# ADR-003: Code-Enforced Guardrails Outside the LLM

- **Status:** Accepted
- **Date:** 2026-12-04

## Context
Unconstrained LLMs are vulnerable to prompt injection inside untrusted commit messages and proxy logs (Scenario Q) and can emit malformed JSON, hallucinated evidence IDs, out-of-policy cluster commands, autonomy-escalation attempts, or infinite planning loops (Scenario R).

## Decision
Enforce five deterministic Python guardrail layers (`Input`, `Tool`, `Output`, `Policy`, `Budget`) and the 8-guard Safety Chain completely outside the LLM in `backend/agent/guardrails.py` and `backend/domain/safety_gate.py`. The agent has no direct database/state mutation access and operates exclusively through allowlisted typed tools.

## Consequences
- **Positive:** Prompt instructions cannot bypass RBAC, autonomy caps (`L0–L3`), kill-switch state, or evidence verification. Faulty model outputs fail closed cleanly and escalate with full trajectories.
- **Negative:** Every new tool or output field requires explicit Pydantic schema and guardrail registration.
