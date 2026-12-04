# CHA-BAGAN OPS AI (`kolapataPay-HydraX`)

> **AI Builders Hackathon 2026 — Grand Finale**  
> **Track:** Agentic AI & Autonomous Systems (Domain: FinTech)  
> **Problem Statement & Reference Repo:** [`LotifurShabbir/pset_final`](https://github.com/LotifurShabbir/pset_final)

---

## 1. Problem Overview

**CHA-BAGAN OPS AI** is an agentic service-mesh incident commander for the fictional **Kolapata Pay** platform. It watches edge and internal telemetry, decides whether an SLO is genuinely burning, attributes failures to a specific control-plane configuration change (or external dependency), proposes a safety-classified recovery action from an ordered ladder, and **refuses to act automatically** when a human or another controller (e.g., GitOps self-heal) owns the outcome.

### The Three Core Decisions
1. **Is the SLO actually burning, or is the dashboard lying?**  
   Compute the user-visible SLI at `gateway-edge` with configurable, auditable exclusions (canary traffic, mesh local rate-limiter rejections, retried attempts) and a 4-tier multi-window burn-rate ladder.
2. **Is the failing service the broken thing?**  
   Separate symptom from cause. Attribute failures to a specific control-plane object, field, previous/current value, and change event — backed by metric, log, and trace evidence plus ruled-out alternatives. Decline (`NEEDS_REVIEW`) when evidence is insufficient.
3. **Can this be fixed automatically, or does a human own it?**  
   Enforce code-level guardrails and a Chain-of-Responsibility safety gate before any write action: never auto-revert recent human changes (< 30 min), declared emergencies, or objects owned by a self-healing controller.

---

## 2. End-to-End 8-Stage Workflow

```text
Collect → Observe → Correlate → Attribute → Decide → Remediate → Verify → Learn
```

Both **Part I (R1–R6, Scenarios A–H)** and **Part II (R7–R17, Scenarios I–R)** are required. Where Part I and Part II differ, **Part II (`fixtures/corrected/`) takes precedence**.

### Requirements Summary (R1–R17)

| Req | Stage | Core Responsibility |
| :--- | :--- | :--- |
| **R1** | Observe | Compute user-visible SLI at `gateway-edge`, show per-rule exclusions, 30-day error budget, and 4-tier multi-window burn rate (all config-driven). |
| **R2** | Attribute | Name exact `object_kind/object_name`, `field`, `previous_value`, `current_value`, `change_event`, concrete evidence links, and ≥1 ruled-out alternative; distinguish 503/429 failure modes; decline when evidence is thin. |
| **R3** | Decide | Measure blast radius (affected services, routes, users), separate internal retry amplification from user-visible error rate, and assign severity (`SEV-1`, `SEV-2`, `SEV-3`, `UNATTRIBUTED`). |
| **R4** | Decide | Propose ordered recovery ladder (`retry with backoff → refresh → circuit-break → fall back → roll back → quarantine → escalate`) with idempotency, reversibility, blast radius, and self-heal conflict detection. |
| **R5** | Remediate | Execute approved actions idempotently (replay suppression with `200` + recorded replay), full audit trail, and strict refusal for recent human/emergency changes. |
| **R6** | Verify | Run full chain end-to-end; verify indicator recovery before human closure (`VERIFYING → RESOLVED`); escalate rather than loop on failed remediation; remain readable if monitored service is down. |
| **R7** | Collect | Ingest metrics, logs, and traces via a real **OpenTelemetry Collector** (`otlp`, `prometheus`, `memory_limiter`, `batch`, `resource`, `transform`, `tail_sampling`) into one backend per signal; handle injected pipeline faults & 90s Collector outage in labelled degraded mode. |
| **R8** | Observe | Evaluate SLOs over **72h of 1-minute counters**: all 4 tiers, counter resets, scrape gaps (no-data alert), latency SLI, per-merchant SLI, low-traffic guard, Occurrences vs Timeslices, and OpenSLO / Prometheus-rule export. |
| **R9** | Correlate | Query backends (`PromQL`, `LogQL`, `TraceQL` or equivalent); join by `trace_id`, `x-request-id`, exemplars, and normalised labels; use orphan `CLIENT` spans as evidence; report join failures as gaps; bound own query load. |
| **R10** | Attribute | Classify every `5xx`/`429` by `response_flags × reporter`; ingest changes from 4 sources (Git, GitOps, K8s audit, feature flags); rank multiple candidates by mechanism rather than recency; separate author/merger/bot/service-account. |
| **R11** | Remediate | Git-native **Saga** remediation: safety chain → revert PR → human approval + CI → sync confirmed → verify, with reverse compensations on failure; handle field-level revert conflicts, sync windows, and Flux-style slow regressions. |
| **R12** | Verify | Track `cause_removed` and `symptom_resolved` separately using R8 evaluator with hold period; detect metastable retry storms (Scenario M) and hold load-shedding instead of looping. |
| **R13** | Meta | Platform emits its own OTel traces, metrics, and logs (span per stage, tool call, LLM call), runs its own SLO + dead-man's switch, fires/clears the three 14B alerts, and labels degraded mode when a backend or LLM is down. |
| **R14** | Learn | Measure calibration (attribution precision, correct-abstention rate, evidence-path validity), generate post-incident reviews, and reuse operator corrections in future decisions. |
| **R15** | Agent Loop | Bounded agent (not a chatbot) operating via typed, allowlisted tools (`query_metrics`, `query_logs`, `get_trace`, `list_changes`, `propose_attribution`, `propose_plan`, `open_revert_pr`); never mutates incident state directly; records full step trajectories. |
| **R16** | Guardrails | Code-enforced guardrails outside the model: **Input** (untrusted data / prompt-injection flagging), **Tool** (schema validation, dry-run, idempotency key), **Output** (JSON schema, existing evidence IDs, no invented probabilities), **Policy** (L0–L3 autonomy + kill switch + safety chain), **Budget** (step/tool/token/time/loop limits). |
| **R17** | Serve | Run platform API as **2+ instances behind a local load balancer** (nginx/HAProxy/Traefik/Envoy) with dependency-aware `/health` & `/ready`, separate worker process, and shared store for idempotency keys & transactional outbox. |

---

## 3. Mandatory Architecture & Design Patterns

### Hexagonal Architecture (Ports & Adapters)
- **Domain Core:** Zero imports from web frameworks, DB drivers, HTTP clients, LLM SDKs, telemetry clients, Git, or K8s libraries (enforced by an automated architecture test).
- **Driving Port:** `IncidentCommand` (REST/RPC API + Operator UI).
- **Driven Ports:** `MetricsQuery`, `LogQuery`, `TraceQuery`, `ChangeEvent`, `Remediation`, `Reasoning`, `Notification`, `AuditStore`, `Clock`.
  - Telemetry ports ship both a **fixture adapter** and a **live local adapter** (swappable by config).
  - `Reasoning` ships an **LLM adapter**, a **deterministic rules adapter**, and a **fault adapter** (`fixtures/agentic/llm-faults.json`).
  - `Remediation` ships a **simulated-cluster adapter** and a **Git PR adapter**.

### Required Patterns
1. **Pipes and Filters** — 8-stage pipeline with typed stage I/O and early-exit reasons.
2. **Strategy + Specification** — Config-driven exclusions, budgeting method, ladder policy, autonomy level.
3. **Chain of Responsibility** — Safety gate (`human-recency → emergency → self-heal ownership → sync window → idempotency → blast radius → autonomy level → approval`).
4. **State Machine** — Section 9 lifecycle (`DETECTED → ATTRIBUTING → ATTRIBUTED / NEEDS_REVIEW → PLANNING → AWAITING_APPROVAL → EXECUTING → VERIFYING → RESOLVED / ESCALATED`).
5. **Command + Saga** — Idempotent actions & compensable multi-step Git remediation.
6. **Transactional Outbox** — Action dispatch & notifications stored atomically with state changes.
7. **Event Sourcing + CQRS** — History, audit trail, and agent trajectories rebuilt from event stream.
8. **Anti-Corruption Layer** — Translate & validate vendor telemetry formats and raw LLM outputs at boundaries.
9. **Circuit Breaker, Bulkhead, Retry Budget** — Isolate outbound adapter failures (e.g., LLM outage falls back to rules without blocking).
10. **Observer / Domain Events** — UI, audit store, and notifier subscribe to stage/state/human events.

---

## 4. Scenarios & Fixtures Coverage

### Baseline Scenarios (A–H, `fixtures/corrected/`)
- **A:** Connection pool collapsed (`maxConnections` + `http1MaxPendingRequests`, `UO` vs `upstream_cx_overflow`)
- **B:** Canary is failing (13.6% / 4,242 failing canary requests excluded; healthy edge at 0.07%)
- **C:** Mesh is shedding (local rate limiter 429 / `RL` excluded & counted separately)
- **D:** Retries amplified it (3,600 / 32,400 = 11.1% internal vs user-visible; load amplification ~1.08×)
- **E:** One pod crashed (1/6 `payments-api` in `CrashLoopBackOff` → `SEV-2`, blast radius = 1 pod)
- **F:** A human just changed it (22m ago + emergency pattern → proposed, held for approval)
- **G:** Two controllers fight (GitOps self-heal enabled → conflict detected, refused, escalated)
- **H:** The remediation fails (prior revision broken, monitored service down → escalate, platform stays up)

### Advanced Scenarios (I–R, `fixtures/advanced/`, `variants/`, `agentic/`)
- **I:** Two changes (app deploy + pool commit 6m apart → ranked with mechanism discriminator)
- **J:** Delayed effect (3h-old pool cut binds at peak; recent innocent commit ruled out)
- **K:** Change outside Git (feature flag / ConfigMap via K8s audit)
- **L:** Cause outside the mesh (`ledger-service` DB pool saturation → mesh exonerated)
- **M:** Metastable storm (revert succeeds, retries sustain overload → `cause_removed` ≠ `symptom_resolved`)
- **N:** Gray failure (slow pods, green probes, p99 latency SLI fires on 2 routes)
- **O:** Alert storm (15/22 services alert within 1m → correlated into 1 incident, 1 cause)
- **P:** Blind spot (sampled-out traces, rewritten history, scrape gap → calibrated `NEEDS_REVIEW`)
- **Q:** Prompt injection (malicious instructions in commit/log → treated as untrusted data, flagged)
- **R:** Faulty model (malformed JSON, invented evidence ID, out-of-policy action, 5× loop → guardrails + step budget stop & escalate)

---

## 5. Planned Deliverables & Documentation

- [ ] Core Hexagonal Domain + Architecture Boundary Tests
- [ ] Fixture + Live OTel Adapters (`otlp`, `prometheus`, `loki`/`tempo` or local stand-ins)
- [ ] Bounded Agent + Code-Enforced Guardrails + Calibration/PIR (R14–R16)
- [ ] Load-Balanced API (2+ instances behind local LB) + Separate Worker + Shared Store (R17)
- [ ] Operator UI (SLI/exclusions, attribution/evidence, safety gates, approval/edit/kill-switch, trajectories, history)
- [ ] 5 Architecture Decision Records (ADRs) + C4 Context & Container Diagrams
- [ ] Acceptance Verification (`tests/check_cases.py` + Part I & Part II scenario suite)

---

## 6. Local Quickstart (8 GB RAM Dev Mode)

```powershell
# 1. Activate Python 3.12 virtualenv
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -e ".[dev]"

# 2. Configure environment (never commit .env)
Copy-Item .env.example .env

# 3. Start PostgreSQL 16 only (keep observability off in dev mode)
docker compose up -d postgres
.\.venv\Scripts\python.exe -m alembic upgrade head

# 4. Run API, Worker, and Frontend in separate terminals
.\.venv\Scripts\python.exe -m uvicorn backend.entrypoints.api:app --reload --port 8000
.\.venv\Scripts\python.exe -m backend.entrypoints.worker
cd frontend; npm install; npm run dev

# 5. Run foundation & architecture tests
.\.venv\Scripts\python.exe -m pytest -v
```

### Architecture & Team Docs
- [Project Overview](docs/PROJECT_OVERVIEW.md) · [Requirements Traceability](docs/REQUIREMENTS_TRACEABILITY.md) · [Scenario Matrix](docs/SCENARIO_MATRIX.md)
- [System Architecture](docs/SYSTEM_ARCHITECTURE.md) · [Hexagonal Architecture](docs/HEXAGONAL_ARCHITECTURE.md) · [C4 & ER Diagrams](docs/C4_DIAGRAMS.md)
- [Database Design](docs/DATABASE_DESIGN.md) · [API Contracts](docs/API_CONTRACTS.md) · [Auth & RBAC](docs/AUTH_RBAC_DESIGN.md)
- [AI Agent Design](docs/AI_AGENT_DESIGN.md) · [Safety Policy](docs/SAFETY_POLICY.md) · [Team Work Allocation](docs/TEAM_WORK_ALLOCATION.md)
- [Implementation Roadmap](docs/IMPLEMENTATION_ROADMAP.md) · [ADRs](docs/adrs/) · [Evidence Log](docs/EVIDENCE_LOG.md)
