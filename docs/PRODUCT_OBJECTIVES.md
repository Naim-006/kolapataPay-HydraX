# Product Objectives & Scope — CHA-BAGAN OPS AI

---

## 1. Core Objectives

1. **Honest SLO Accounting (R1, R8):** Eliminate alert fatigue and silent budget exhaustion by computing dual-path user-visible SLIs with explicit exclusions, 4-tier multi-window burn rates, 72h counter-reset/scrape-gap resilience, latency SLIs, and per-merchant breakdowns.
2. **Mechanism-Based Root Cause Attribution (R2, R9, R10):** Distinguish upstream/control-plane causes from downstream symptoms using metric, log, trace, and 4-source change correlation, with calibrated abstention (`NEEDS_REVIEW`) when evidence is incomplete.
3. **Bounded Agentic Operations Under Human Control (R15, R16):** Operate a structured `Observe → Plan → Typed Tool → Reflect` loop behind 5 code-enforced guardrail layers (Input, Tool, Output, Policy, Budget), L0–L3 autonomy levels, global kill switch, and full trajectory auditability.
4. **Non-Destructive Safety & GitOps-Aware Remediation (R4, R5, R6, R11, R12):** Enforce the 8-guard safety chain, idempotent replay suppression, GitOps Saga compensations, and separate `cause_removed` vs `symptom_resolved` verification before human-only closure.
5. **Resilient Multi-Instance Architecture (R7, R13, R17):** Run ≥2 stateless API instances behind Nginx, a separate Transactional Outbox worker, shared PostgreSQL 16 persistence, platform self-observability, and graceful degraded mode when LLM or telemetry backends fail.

---

## 2. Explicit Non-Goals

- Building an unconstrained chat interface that mutates state from free-text prompts.
- Running a real Kubernetes cluster, Istio control plane, or paid cloud infrastructure.
- Hardcoding fixture IDs (`REQ-*`, `CFG-*`), commit SHAs, or scenario letters (`A–R`) into decision logic.
- Fabricating telemetry, probabilities, confidence scores, or passing evidence when backends are unavailable.
- Auto-approving expired approval requests or allowing an LLM to raise its own autonomy level.

---

## 3. Priority Classification

| Priority | Meaning | Scope |
| :--- | :--- | :--- |
| **P1** | Essential working demonstration | Hexagonal core, PostgreSQL + Auth/RBAC, R1–R6, Scenario A–H (corrected), Overview/Runner/Incident Workspace UI. |
| **P2** | Important functional & safety requirements | R15–R16 (Bounded Agent, 5 guardrails, L0–L3, Kill Switch, Scenarios Q & R), R8–R12 (72h SLO, 4-source attribution, GitOps Saga, two-part verification, Scenarios I–P + 10 variants). |
| **P3** | Advanced telemetry, learning, HA & polish | R7 (Live OTel Collector + fault resilience), R13 (Platform self-observability + 3 14B alerts), R14 (Calibration + PIR + correction reuse), R17 (Nginx + 2 APIs + worker failover & chaos tests). |

---

## 4. Honest Evidence Classification

All claims in `docs/EVIDENCE_LOG.md`, `docs/TRACEABILITY.md`, and `docs/REQUIREMENTS_TRACEABILITY.md` must carry one of four explicit labels:

- `implemented`: Code exists and runs against the real application path.
- `simulated`: Executed against fixture data or local simulated cluster/GitOps adapters.
- `measured`: Observed from a live executed test, HTTP call, or OTel backend query in this repo.
- `proposed`: Designed or scaffolded only; not yet implemented and verified.

No requirement may be marked `Implemented` or `Tested` merely because a placeholder or doc exists.
