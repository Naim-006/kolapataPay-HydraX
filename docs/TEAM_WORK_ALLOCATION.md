# Team Work Allocation & Shared Development Guide — CHA-BAGAN OPS AI

> Designed for **5 parallel contributors** with strict ownership boundaries, zero duplicate module creation, and clean integration contracts.

---

## 1. Ownership Matrix & Boundaries

| Member | Primary Role | Owned Directories (May Modify) | Must NOT Modify Directly |
| :--- | :--- | :--- | :--- |
| **Member 1** | **Frontend** | `frontend/` | `backend/`, `alembic/`, `infra/`, `fixtures/` |
| **Member 2** | **Backend Core** | `backend/domain/`, `backend/application/`, `backend/api/`, `backend/ports/` | `frontend/`, `backend/auth/`, `backend/agent/`, `backend/adapters/telemetry/`, `infra/` |
| **Member 3** | **Database + Auth + Integration** | `backend/auth/`, `alembic/`, `backend/adapters/persistence/`, `backend/adapters/notifications/` | `backend/domain/`, `frontend/`, `backend/agent/`, `infra/` |
| **Member 4** | **AI + Telemetry** | `backend/agent/`, `backend/adapters/reasoning/`, `backend/adapters/telemetry/`, `backend/adapters/changes/`, `backend/adapters/resilience/`, `fixtures/` | `backend/domain/` (without M2 coordination), `backend/auth/`, `frontend/`, `alembic/` |
| **Member 5** | **DevOps + QA** | `infra/`, `docker-compose.yml`, `Dockerfile.backend`, `backend/observability/`, `backend/entrypoints/worker.py`, `tests/integration/`, `tests/acceptance/`, `tests/chaos/` | `backend/domain/`, `frontend/src/app/` |

**Shared Integration Files (Coordinate via PR / Team Sync Before Editing):**
- `backend/entrypoints/api.py` (router registration)
- `backend/config.py` & `.env.example` (new environment variables)
- `pyproject.toml` & `frontend/package.json` (new dependencies)
- `docs/API_CONTRACTS.md` & `docs/EVIDENCE_LOG.md`

---

## 2. Detailed Member Assignments & Checklists

### Member 1 — Frontend (`frontend/`)
- **Required Interfaces:** Consumes `docs/API_CONTRACTS.md` via `frontend/src/lib/api.ts` (Zod-validated DTOs, `credentials: "include"`, BST `+06:00` via `formatBstTime`).
- **How to Run:** `cd frontend; npm run dev` (requires `NEXT_PUBLIC_API_URL=http://localhost:8000`).
- **First Tasks Checklist:**
  - [ ] Wire `/login` (`frontend/src/app/login/page.tsx`) to `/auth/login`, `/auth/logout`, `/auth/me`, and `/auth/refresh` (M2).
  - [ ] Replace client-side role dropdown with backend-authenticated role context while preserving permission-aware UI hiding.
  - [ ] Build `/dashboard` & `/scenarios` (Scenario A runner, live `99.9% → 99%` recompute controls, Recharts SLI & exclusion breakdown) (M4).
  - [ ] Build `/incidents` & `/incidents/[id]` 6-tab Workspace (Evidence & Correlation, Attribution & Override, Recovery Plan & Safety Gate, Execution & Saga, Agent Trajectory, Audit Timeline) (M5–M6).
  - [ ] Wire `/learning` (Calibration, Corrections, PIR) & `/platform` (14B Alerts, Kill Switch) (M8).
- **Definition of Done:** `npm run build` exits 0 with zero TypeScript errors, zero fake metrics, and all interactive controls call live backend endpoints.

### Member 2 — Backend Core (`backend/domain/`, `backend/application/`, `backend/api/`, `backend/ports/`)
- **Required Interfaces:** Implements `IncidentCommand` in `backend/application/`, consumes driven ports from `backend/ports/`, exposes FastAPI routers in `backend/api/` using `backend/api/validation.py`.
- **How to Run:** `uvicorn backend.entrypoints.api:app --reload --port 8000` and `pytest tests/test_architecture.py tests/unit/`.
- **First Tasks Checklist:**
  - [ ] Implement pure-stdlib `backend/domain/sli.py`, `exclusions.py`, `burn_rate.py` for R1 dual-path SLI & 4-tier ladder (M4).
  - [ ] Implement `backend/domain/attribution.py`, `severity.py`, `recovery_ladder.py`, `safety_gate.py` (8-guard Chain of Responsibility) (M5).
  - [ ] Implement `backend/domain/commands.py` (Command + GitOps Saga) & `verification.py` (`cause_removed` vs `symptom_resolved`) (M5, M8).
  - [ ] Wire `backend/application/pipeline.py` (8-stage Pipes & Filters) & routers (`slo_router.py`, `incidents_router.py`, `scenarios_router.py`) enforcing the 5-step validation order.
- **Definition of Done:** `tests/test_architecture.py` passes (zero non-stdlib imports in `backend/domain/`) and all unit + API validation-order tests pass.

### Member 3 — Database + Auth + Integration (`backend/auth/`, `alembic/`, `backend/adapters/persistence/`)
- **Required Interfaces:** Implements `AuditStore` (`backend/ports/`), DB-backed `idempotency_records`, `outbox_events`, and FastAPI auth dependencies (`get_current_user`, `require_permission`).
- **How to Run:** `docker compose up -d postgres; alembic upgrade head`.
- **First Tasks Checklist:**
  - [ ] Install `argon2-cffi` and `PyJWT` in `pyproject.toml`; implement Argon2id + JWT + HttpOnly cookie + refresh rotation in `backend/auth/security.py` & `backend/api/auth_router.py` (M2).
  - [ ] Create seed script (`backend/auth/seed.py`) for the 4 demo roles (`SRE On-Call`, `Platform Engineer (Mesh/GitOps)`, `Service Owner`, `Engineering Manager`) and `slo.yaml` initial `slo_definitions`.
  - [ ] Implement `PostgresAuditStore` in `backend/adapters/persistence/` for atomic `domain_events` + `incidents` + `outbox_events` transactions and `idempotency_records` replay suppression (M2, M5).
  - [ ] Implement `POST /auth/*` integration tests including token-reuse family revocation and RBAC 403 checks.
- **Definition of Done:** `alembic upgrade head` & `downgrade` succeed cleanly on PG16; concurrent idempotency test produces 1 effect and `200` replay; auth & RBAC tests pass.

### Member 4 — AI + Telemetry (`backend/agent/`, `backend/adapters/reasoning/`, `backend/adapters/telemetry/`, `backend/adapters/changes/`, `backend/adapters/resilience/`)
- **Required Interfaces:** Implements `MetricsQuery`, `LogQuery`, `TraceQuery`, `ChangeEventPort`, and `ReasoningPort` (`backend/ports/`).
- **How to Run:** `pytest tests/contract/` and `REASONING_ADAPTER=rules|llm|fault`.
- **First Tasks Checklist:**
  - [ ] Implement compact & corrected fixture parser + `FixtureTelemetryAdapter` & `FixtureChangeAdapter` (`fixtures/corrected/scenario-A..H.compact.json`) (M4).
  - [ ] Implement `RulesAdapter` (deterministic fallback), `LLMAdapter` (Gemini/OpenAI/Groq with `CircuitBreaker`), and `FaultAdapter` (`fixtures/agentic/llm-faults.json`) (M6).
  - [ ] Implement 5-layer `GuardrailSuite` (`backend/agent/guardrails.py`) & bounded `AgentLoop` (`backend/agent/loop.py`) handling Scenarios Q & R (M6).
  - [ ] Implement 72h R8 parser + Live `Prometheus`/`Loki`/`Tempo` adapters + 4-source change collector (`git`, `gitops`, `k8s_audit`, `feature_flag`) + `calibration` & `pir` (M7–M8).
- **Definition of Done:** Port contract tests pass for both `fixture` and `live` / `rules` and `fault` adapters; Scenarios Q & R pass all guardrail assertions.

### Member 5 — DevOps + QA (`infra/`, `docker-compose.yml`, `backend/observability/`, `backend/entrypoints/worker.py`, `tests/`)
- **Required Interfaces:** Operates `core` & `observability` Compose profiles, `backend/observability/`, `worker.py`, and integration/acceptance/chaos test suites.
- **How to Run:** `docker compose --profile core up -d --build` and `pytest tests/acceptance/ tests/chaos/`.
- **First Tasks Checklist:**
  - [ ] Verify PG16 Docker container + `alembic upgrade head` + `core` profile (`nginx` + `api-1` + `api-2` + `worker`) under 8 GB RAM limits (M2).
  - [ ] Implement `backend/observability/` OTel SDK spans (per stage, tool call, LLM call), `/metrics`, dead-man's switch, and 3 14B alerts (M8).
  - [ ] Build `tests/acceptance/test_scenarios_part1.py` (`A–H` corrected), `test_scenarios_part2.py` (`I–R`), `test_variants.py` (`V1–V10`), and fresh `--seed` renamed-ID tests (M5–M9).
  - [ ] Implement chaos tests: kill `api-1` behind Nginx (`R17`), kill `worker` mid-outbox, 90s OTel Collector outage (`R7`), and LLM outage fallback (`R13`) (M9).
- **Definition of Done:** Full test pyramid green, Compose `core` & `observability` profiles verified, `docs/EVIDENCE_LOG.md` updated with measured runs and frozen commit hash.

---

## 3. Reassignment Plan (If Team < 5 Members)

- **4 Members:** Merge **Member 5 (DevOps/QA)** tasks into **Member 3** (Docker/PG16/worker) and **Member 2** (acceptance test harness).
- **3 Members:**
  1. **Full-Stack Product:** Member 1 (Frontend) + API wiring.
  2. **Core + DB/Auth:** Member 2 (Domain/App) + Member 3 (PG16/Auth/Outbox).
  3. **AI + Telemetry + QA:** Member 4 (Agent/Guardrails/Telemetry) + Member 5 (Acceptance/Compose).

---

## 4. Shared Development Guide

- **Branch Workflow:** Never force-push or rewrite shared history. Branch off `dev` using `feat/<member>-<topic>` (e.g. `feat/m3-auth-rbac`, `feat/m2-r1-sli`). Open PRs into `dev`.
- **Commit Conventions:** Conventional commits (`feat(auth): ...`, `fix(sli): ...`, `test(acceptance): ...`, `docs(adr): ...`).
- **Environment Setup:** Copy `.env.example` to `.env`. Never commit `.env` or real API keys.
- **Database Migration Procedure:** Modify `backend/adapters/persistence/orm.py` → `alembic revision --autogenerate -m "..."` (or hand-crafted migration) → verify `alembic upgrade head` & `downgrade -1` before merging to `dev`.
- **API Contract Changes:** Update `docs/API_CONTRACTS.md` and notify Member 1 (Frontend) before merging endpoint/schema changes.
- **Local Startup Commands:** See [DEPLOYMENT_GUIDE.md](file:///D:/kolapataPay-HydraX/docs/DEPLOYMENT_GUIDE.md).
