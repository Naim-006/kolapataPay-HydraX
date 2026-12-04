# System Architecture — CHA-BAGAN OPS AI

---

## 1. High-Level Architectural Overview

CHA-BAGAN OPS AI is a decoupled, multi-process platform built on **Hexagonal Architecture (Ports & Adapters)**, **Event Sourcing + CQRS**, and a **Transactional Outbox** backed by a single **PostgreSQL 16** primary database.

```text
Browser (Next.js App Router, UTC+6 BST UI)
   │  HTTPS / REST + HttpOnly Cookie JWT
   ▼
Nginx Load Balancer (:8080, core profile)
   ├──► FastAPI Instance 1 (api-1:8000) ──┐
   └──► FastAPI Instance 2 (api-2:8000) ──┼──► PostgreSQL 16 (Events, Projections, Outbox, Idempotency, Auth)
                                          │
Background Worker (worker-1) ─────────────┘
   ├── Consumes outbox_events (SELECT FOR UPDATE SKIP LOCKED)
   ├── Runs async agent / verification / notification tasks
   └── Emits platform OTel telemetry → OTel Collector → Prometheus / Loki / Tempo
```

---

## 2. Technology Stack

| Layer | Choice | Notes & Justifications |
| :--- | :--- | :--- |
| **Frontend** | Next.js `15.5.29` (App Router), TypeScript, Tailwind CSS v4, Recharts, Zod, Lucide | **Stack note:** Master spec mentions Next.js 16 as baseline; workspace has verified Next.js `15.5.29` + React 19 + Tailwind v4 installed and building cleanly. Kept to avoid breaking offline/verified `node_modules` (documented in [RISKS_AND_ASSUMPTIONS.md](file:///D:/kolapataPay-HydraX/docs/RISKS_AND_ASSUMPTIONS.md)). |
| **Backend API** | Python 3.12 (`py -3.12`), FastAPI, Pydantic v2, Uvicorn | Stateless horizontal instances behind Nginx; strict 5-step validation order. |
| **Domain Core** | Pure Python 3.12 standard library (`backend/domain/`) | Zero infrastructure imports; enforced by AST test `tests/test_architecture.py`. |
| **Database & Migrations** | PostgreSQL 16 (`psycopg` v3), SQLAlchemy 2.0, Alembic | Single primary store for event log, CQRS projections, idempotency, outbox, and RBAC auth. |
| **Authentication** | Custom FastAPI Auth: Argon2id + short-lived JWT + Secure HttpOnly cookies + refresh rotation | 4 seeded demo roles with backend RBAC enforcement and login audit table. |
| **AI Reasoning** | Provider-independent `ReasoningPort`: Gemini (`gemini-2.5-flash`), Rules, Fault (`llm-faults.json`) | Bounded `Observe → Plan → Typed Tool → Reflect` loop; 5 code-enforced guardrail layers outside LLM. |
| **Background Worker** | Separate Python process (`backend/entrypoints/worker.py`) | Polls `outbox_events` with `SKIP LOCKED`; handles async dispatch, verification holds, notifications. |
| **Observability** | OpenTelemetry SDK + Collector, Prometheus, Loki, Tempo | `observability` Compose profile; platform emits self-telemetry and evaluates 3 14B alerts. |
| **Container & LB** | Docker Compose (`core` & `observability` profiles), Nginx 1.27 Alpine | Profile isolation respects the 8 GB RAM Windows 11 development machine constraint. |

---

## 3. Eight-Stage Processing Pipeline

1. **Collect:** Ingest fixtures (`compact`, `corrected`, `advanced`, `variants`) or live OTel signals via `MetricsQuery`, `LogQuery`, `TraceQuery`, `ChangeEventPort`.
2. **Observe:** Compute dual-path SLI (`RequestObservation` + `MetricSeries`), apply Strategy/Spec exclusions, calculate 30d budget & 4-tier burn rates, or run 72h R8 evaluator.
3. **Correlate:** Join by `trace_id`, `x-request-id`, exemplars, and normalized labels; detect orphan `CLIENT` spans and report join failures as evidence gaps.
4. **Attribute:** Classify `response_flags × reporter`, rank 4-source change candidates by causal mechanism, build ruled-out alternatives, or abstain (`NEEDS_REVIEW`).
5. **Decide:** Measure blast radius & retry amplification, assign `SEV-1..3`/`UNATTRIBUTED`, select recovery ladder step, evaluate 8-guard Safety Chain.
6. **Remediate:** Validate idempotency & approval; execute dry-run or live via `SimulatedClusterAdapter` or `GitOpsSagaAdapter` with reverse compensations.
7. **Verify:** Track `cause_removed` and `symptom_resolved` separately over hold period; detect metastable retry storms; gate human closure (`409` if unverified).
8. **Learn:** Persist operator corrections, reuse prior corrections, compute calibration metrics, and generate Post-Incident Reviews.

---

## 4. Resource-Constrained Execution Modes (8 GB RAM)

- **Normal Development Mode (Milestones 1–5):**
  - Docker runs **only PostgreSQL 16** (`mem_limit: 256m`).
  - `uvicorn`, `worker`, and `next dev` run natively on Windows 11.
  - Telemetry uses `FixtureTelemetryAdapter`; Reasoning uses `RulesAdapter` or hosted `Gemini` API.
- **Full HA & Observability Demo Mode (Milestones 6–9):**
  - `core` profile starts `postgres`, `api-1`, `api-2`, `worker`, `nginx` (total container cap ~1.1 GB).
  - `observability` profile adds `otel-collector`, `prometheus`, `loki`, `tempo` (~1.5 GB total).

---

## 5. Graceful Degraded Modes

- **LLM Unavailable / Circuit Breaker Open:** Falls back automatically to deterministic `RulesAdapter`, preserves original observations, surfaces `degraded_mode: true` on `/readyz` & UI banner.
- **OTel Collector / Prom / Loki / Tempo Outage:** Telemetry circuit breaker opens cleanly, reports missing evidence as unavailable (never fabricated), and routes uncertain incidents to `NEEDS_REVIEW`.
- **Monitored Service Down (Scenario H):** Platform control plane (`api-1`/`api-2`, PG16, Next.js UI) remains independent and fully readable.
