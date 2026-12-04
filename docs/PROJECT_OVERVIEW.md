# Project Overview — CHA-BAGAN OPS AI

> **Organization:** Kolapata Pay Ltd. (Hypothetical FinTech Payment Platform)
> **Track:** Agentic AI & Autonomous Systems — AI Builders Hackathon 2026 (Grand Finale)
> **Official Specification:** `https://github.com/LotifurShabbir/pset_final` (local read-only reference: `_reference/pset_final/`)

---

## 1. Purpose & Domain Metaphor

**CHA-BAGAN OPS AI** is an **Agentic AI Incident Commander for a Service Mesh**. In a Sylhet tea garden (*cha bagan*), the *sardar* executes daily operations inside strict boundaries while the owner retains authority over critical decisions. Similarly, CHA-BAGAN OPS AI investigates incidents autonomously within code-enforced guardrails while keeping human operators in control of irreversible, high-risk, or policy-sensitive actions.

It is **not** a generic chatbot, a passive monitoring dashboard, a Kubernetes dashboard, an unrestricted autonomous agent, or a blind rollback script.

---

## 2. The Three Core Operational Decisions

1. **Is the SLO actually burning, or is the dashboard lying?**
   - Computes user-visible SLI on the edge path (`gateway-edge → payments-api → {ledger-service, kyc-service, fx-rates-service}`).
   - Applies configurable, auditable exclusion rules (`canary-route`, `mesh-local-rate-limit`, `retried-attempt`) and reports removed counts per rule.
   - Evaluates 4-tier multi-window burn rates (`1h/5m 14.4x`, `6h/30m 6x`, `1d/2h 3x`, `3d/6h 1x`) rather than noisy single-window spikes.

2. **Is the failing service the broken thing?**
   - Separates symptom (`payments-api` 503s) from root cause (`DestinationRule/ledger-service` connection pool cut, DB pool saturation, pod crash, or non-Git ConfigMap/feature-flag change).
   - Correlates metrics, logs, trace spans (including missing `SERVER` spans beneath `payments-api` `CLIENT` spans), and 4 change-event sources (`git`, `gitops`, `k8s_audit`, `feature_flag`).
   - Enters `NEEDS_REVIEW` and asks one specific question when evidence is insufficient.

3. **Can this be fixed automatically, or does a human/controller own it?**
   - Enforces an ordered 8-guard Chain of Responsibility outside the LLM.
   - Refuses automatic remediation on recent human changes (<30 min), `^EMERGENCY-` changes, self-healing GitOps controller conflicts (Argo CD / Flux), deny sync windows, or unapproved L2/L1 actions.

---

## 3. Eight-Stage Product Lifecycle

```text
COLLECT → OBSERVE → CORRELATE → ATTRIBUTE → DECIDE → REMEDIATE → VERIFY → LEARN
```

| Stage | Responsibility |
| :--- | :--- |
| **Collect** | Ingest request observations, metrics, logs, traces, and change events via Fixture or OTel Collector adapters. |
| **Observe** | Evaluate dual-path SLI, apply exclusion strategies, compute 30-day budget & 4-tier burn rates, handle 72h resets/gaps. |
| **Correlate** | Join signals via `trace_id`, `x-request-id`, exemplars, and normalized labels; detect orphan `CLIENT` spans and join gaps. |
| **Attribute** | Rank candidate causes by causal mechanism (`response_flags × reporter`), cite concrete evidence IDs, and rule out alternatives. |
| **Decide** | Compute blast radius, retry amplification, severity (`SEV-1..3`, `UNATTRIBUTED`), autonomy eligibility, and recovery ladder plan. |
| **Remediate** | Run 8-guard safety gate, dry-run, idempotency check, and simulated or GitOps Saga execution with reverse compensations. |
| **Verify** | Track `cause_removed` and `symptom_resolved` separately with hold periods; detect metastable retry storms; gate closure. |
| **Learn** | Store operator corrections, reuse them in future investigations, measure calibration metrics, and generate Post-Incident Reviews. |

---

## 4. Scope

- **Part I + Part II Mandatory Scope:** Requirements **R1–R17** across Baseline Scenarios **A–H** (`fixtures/corrected/` takes precedence per Section 17 errata), Advanced Scenarios **I–R**, and **10 Advanced Variants** (`fixtures/advanced/variants/`).
- **Primary Service Mesh Topology:**
  - **Edge Path (user-visible SLI):** `gateway-edge → payments-api → {ledger-service, kyc-service, fx-rates-service}`
  - **Internal-Only (excluded from edge SLI):** `settlement-service`, `notification-service`, `fx-rates-cache`
- **Timestamps:** Stored in UTC (`TIMESTAMPTZ`), displayed in Bangladesh Standard Time (`UTC+6` / `+06:00`).
