# AGENTS.md — MASTER PROJECT SPECIFICATION
# CHA-BAGAN OPS AI
## Agentic AI Incident Commander for a Service Mesh
### AI Builders Hackathon 2026

> Permanent project specification for `kolapataPay-HydraX`.
> Reference repository (read-only): `https://github.com/LotifurShabbir/pset_final` (local clone in `_reference/pset_final`, ignored by git).
> Scope: **R1–R17 and Scenarios A–R** (Part I + Part II; Part II `fixtures/corrected/` and Section 17 errata take precedence).

---

## 0. Non-Negotiable Execution Rules

1. Inspect the existing workspace before writing or modifying code.
2. Never assume the workspace is empty; preserve existing working code and project structure wherever practical.
3. The organizer's repository (`_reference/pset_final`) is reference-only. Never modify or push to it.
4. Never hardcode fixture IDs, scenario IDs, commit SHAs, expected root causes, or expected outcomes.
5. Never use fabricated metrics, fake evidence, or invented telemetry in the actual application.
6. Never claim a requirement is complete until it has been implemented and verified.
7. Never claim a test passed unless you actually ran it.
8. Keep the application usable if the LLM, telemetry stack, or monitored services become unavailable.
9. Every visible UI control must perform a real operation or clearly indicate that the feature is unavailable.
10. Prefer working, testable vertical slices over disconnected screens.
11. Never put API keys, passwords, tokens, or credentials into source control.
12. Do not silently omit requirements because the implementation is difficult.
13. Never present simulated infrastructure operations as real production operations.

### Development Machine & Docker Resource Constraints

- Target machine: Windows 11, Intel Core i5-13420H, NVIDIA RTX 3050 Laptop GPU, **8 GB RAM**, 512 GB SSD.
- Do NOT require: local LLM, real Kubernetes cluster, real service mesh, paid cloud infrastructure, or a permanently running heavy observability stack.
- Separate Docker Compose profiles:
  - `core`: PostgreSQL 16, Nginx, `api-1`, `api-2`, `worker`.
  - `observability`: OpenTelemetry Collector, Prometheus, Loki, Tempo.
- Apply strict `mem_limit` caps on every Docker service (~256m–512m where feasible).
- Normal development mode (Milestones 1–5): run **only PostgreSQL** in Docker; run FastAPI (`uvicorn --reload`), worker, and Next.js locally outside Docker.
- Full demonstration / HA / OTel mode: start `core` and/or `observability` profiles on demand.

---

## 1. Domain Boundaries & Mandatory Section 17 Errata

- **Edge path (user-visible SLI at `gateway-edge`):**
  `gateway-edge → payments-api → {ledger-service, kyc-service, fx-rates-service}`
- **Internal-only services (excluded from user-visible edge SLI):**
  `settlement-service`, `notification-service`, `fx-rates-cache`
- **Name-collision trap:** `fx-rates-service` (edge) vs `fx-rates-cache` (internal). Never attribute by name similarity alone; verify edge-path membership.
- **Time handling:** Store normalized UTC timestamps; display in Bangladesh Standard Time (`UTC+6`, `+06:00`); use offset-aware ISO 8601 timestamps.
- **Seeded demo roles (with backend authorization enforced):**
  `SRE On-Call`, `Platform Engineer (Mesh/GitOps)`, `Service Owner`, `Engineering Manager`.
- **Section 17 Errata:**
  - **Scenario B (Canary):** 4,242 failing canary requests; 18 failures among 25,758 stable requests (~0.07%, 0.7x burn inside 99.9% SLO); total 4,260 / 30,000 = 14.2%. Report canary health, rate-limit shed rate, and exclusions.
  - **Scenario A (Pool Collapse):** `upstream_cx_overflow` fires first (queueing); `upstream_rq_pending_overflow` counts fast 503s with Envoy flag `UO`. The commit changed both `maxConnections` (200→20) and `http1MaxPendingRequests` (1024→10).
  - **Scenario D (Retries):** Failed attempts = 3,600 / 32,400 = 11.1%; 3 attempts per failed request; load amplification = 1.08x; charge error budget on user-visible error rate (4%), not internal attempt rate.
  - **5m vs 1h SLO Window:** Explicitly configure and display long-window extrapolation assumptions (e.g., clean prior 55m → 1h burn 11.8x vs threshold 14.4x), distinguishing measured vs extrapolated data.
  - **Mesh & OTel mechanics:** `504 UT` (deadline), `503 UH` (host ejection), `UC` (conn termination), `UO` (overflow), `URX` (retry exhaustion), `429 RL` (rate-limited). Istio default logs are TEXT with `RESPONSE_FLAGS`. CLIENT span belongs to `payments-api`; missing `ledger-service` SERVER span is evidence. Handle 1% trace sampling and trimmed Envoy stats gracefully; report missing evidence as unavailable.
  - **GitOps flap & commit timing:** Git retains bad value so self-heal flaps (~0.7% to ~14%) with growing backoff. ~30s revert applies to Argo CD; Flux has ~10m silent sync intervals. Record commit, merge, and sync timestamps separately; do not confuse Argo CD 30s timing with the 30m recent-human-change safety guard.

---

## 2. Architecture & Stack

- **Backend:** Python 3.12 (`py -3.12`), FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, Pytest.
- **Database:** PostgreSQL 16 (shared across API instances and worker).
- **Frontend:** Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui, Recharts, Zod.
- **Hexagonal Architecture (Ports & Adapters):**
  - `backend/domain/` must contain pure Python stdlib + internal domain types ONLY (enforced by AST test `tests/test_architecture.py`).
  - Driving port: `IncidentCommand`.
  - Driven ports: `MetricsQuery`, `LogQuery`, `TraceQuery`, `ChangeEvent`, `Remediation`, `Reasoning`, `Notification`, `AuditStore`, `Clock`.
  - Adapters: Telemetry (`fixture`, `live`), Reasoning (`llm` Gemini/OpenAI/Groq, `rules`, `fault`), Remediation (`simulated`, `gitops`), Clock (`SystemClock`, `TestClock`).
- **Ten Mandatory Design Patterns:**
  1. Pipes and Filters (`Collect → Observe → Correlate → Attribute → Decide → Remediate → Verify → Learn`)
  2. Strategy + Specification (exclusions, Occurrences vs Timeslices, recovery ladder, autonomy)
  3. Chain of Responsibility (8-guard Safety Gate: `human-recency (30m) → emergency pattern/change-record → self-heal ownership → sync window → idempotency/reversibility → blast radius → autonomy level → approval`)
  4. State Machine (10 states: `DETECTED`, `ATTRIBUTING`, `ATTRIBUTED`, `NEEDS_REVIEW`, `PLANNING`, `AWAITING_APPROVAL`, `EXECUTING`, `VERIFYING`, `RESOLVED`, `ESCALATED`)
  5. Command + Saga (`idempotency_key`, precondition, execute, dry-run, undo + GitOps Saga with reverse compensations)
  6. Transactional Outbox (atomic state + outbox dispatch, worker delivery without loss/duplication)
  7. Event Sourcing + CQRS (append-only `domain_events`, read projections, event replay)
  8. Anti-Corruption Layer (normalize OTel/Envoy semantic conventions, Istio TEXT/JSON logs, raw LLM JSON at adapter boundaries)
  9. Circuit Breaker, Bulkhead, Retry Budget (isolate LLM & telemetry outages, clean fallback)
  10. Observer / Domain Events (decoupled UI projections, audit, notifications)

---

## 3. API Validation Order & Error Semantics

Strict validation order:
1. Field presence & type → HTTP `400`/`422`
2. Identifier resolution → HTTP `404` (never substitute unknown IDs)
3. Idempotency check → HTTP `200` returning original outcome + recording `action_replayed` (even if incident is now `VERIFYING` or `RESOLVED`)
4. Authorization & approval → HTTP `403`/`409`
5. State preconditions → HTTP `409`

Structured error format: `{ "error": "<CODE>", "message": "...", "detail": "..." }`.
Distinguishable 409 codes: `APPROVAL_REQUIRED`, `INVALID_STATE_TRANSITION`, `RECENT_HUMAN_CHANGE` (identifying human name, timestamp, retained state).

---

## 4. Traceability & Workflow Commands

- Traceability Matrix: `docs/TRACEABILITY.md`
- Architecture Plan: `docs/ARCHITECTURE_PLAN.md`
- C4 Diagrams: `docs/C4_DIAGRAMS.md`
- ADRs: `docs/adrs/`
- Evidence Log: `docs/EVIDENCE_LOG.md`

### Standard Commands (Windows PowerShell)

```powershell
# Activate Python 3.12 virtualenv
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1

# Start PostgreSQL only (dev mode)
docker compose up -d postgres

# Run backend API (dev mode)
uvicorn backend.entrypoints.api:app --reload --port 8000

# Run worker (dev mode)
py -3.12 -m backend.entrypoints.worker

# Run frontend (dev mode)
cd frontend; npm run dev

# Run full HA + Observability demo mode
docker compose --profile core --profile observability up -d
```
