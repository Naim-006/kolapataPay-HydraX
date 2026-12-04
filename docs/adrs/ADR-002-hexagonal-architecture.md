# ADR-002: Hexagonal Architecture (Ports & Adapters) with AST Enforcement

- **Status:** Accepted
- **Date:** 2026-12-04

## Context
The platform must swap telemetry sources (`fixture` vs Prometheus/Loki/Tempo), reasoning providers (`rules` vs hosted Gemini/OpenAI/Groq LLM vs `fault` replay), and remediation targets (`simulated` vs `gitops`) by configuration only during live judging, without altering core SLI, attribution, or safety logic.

## Decision
Isolate `backend/domain/` using pure Python 3.12 standard library only, exposing driving (`IncidentCommand`) and driven (`MetricsQuery`, `LogQuery`, `TraceQuery`, `ChangeEventPort`, `RemediationPort`, `ReasoningPort`, `NotificationPort`, `AuditStore`, `Clock`) Protocols via `backend/ports/`. Enforce zero infrastructure imports in `backend/domain/` with an automated AST test (`tests/test_architecture.py`).

## Consequences
- **Positive:** Domain rules are 100% deterministic, fast to unit-test without Docker or network, and immune to vendor format leaks (handled by Anti-Corruption Layers in `backend/adapters/`).
- **Negative:** Requires explicit mapping DTOs/dataclasses at adapter boundaries.
