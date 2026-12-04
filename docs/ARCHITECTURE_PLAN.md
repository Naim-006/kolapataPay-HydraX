# Milestone 0 Architecture & Implementation Plan — CHA-BAGAN OPS AI

---

## 1. Environment Audit (Measured)

| Component | Measured Value | Target / Requirement | Status |
| :--- | :--- | :--- | :--- |
| **OS** | Microsoft Windows 11 Home Single Language | Windows 11 | Ready |
| **CPU / GPU** | Intel Core i5-13420H / NVIDIA RTX 3050 Laptop | Local dev + Docker | Ready |
| **RAM** | 8,065,780 KB (~7.69 GB usable / 8 GB nominal) | Strict memory limits required | Tight (run PostgreSQL-only in dev) |
| **Python** | `Python 3.12.10` (`py -3.12`), plus 3.14.3 & 3.15.2 | Python 3.12 | Ready (`py -3.12 -m venv .venv`) |
| **Node.js / npm** | Node `v24.14.0`, npm `11.9.0` | Next.js App Router | Ready |
| **Git** | `git version 2.55.0.windows.5` | Clean feature branch workflow | Ready |
| **Docker** | Docker `29.10.1` (daemon running), Compose `v5.8.1` | Profiled `core` & `observability` | Ready |
| **PostgreSQL** | No native `psql` CLI (use PostgreSQL 16 Docker container) | PostgreSQL 16 | Ready via Docker |

---

## 2. Official Challenge & Fixture Inspection Summary

Inspected `_reference/pset_final` (cloned from `https://github.com/LotifurShabbir/pset_final`) and verified its reference checks (`tools/check_fixtures.py` and `tests/check_cases.py` both exited 0, all checks PASS):

- **Statement:** `statement/CHA-BAGAN-OPS-AI-statement.pdf` & `.docx` (Part I Sections 1–16 + Appendices A–D; Part II Sections 17–21).
- **Part I & Corrected Fixtures:**
  - `fixtures/scenario-A..H.compact.json` (~2 MB each): 30,000–32,400 compact request rows (`columns` + `rows`, derived `REQ-00001`, second offsets), `metric_series`, `log_lines`, `trace_spans`, `config_revisions`.
  - `fixtures/corrected/scenario-A..H.compact.json`: Applies Section 17 errata (e.g., Scenario B 4,242 canary / 18 of 25,758 stable = 0.07% / 0.7x burn; Scenario A `http1MaxPendingRequests` 1024→10 + commit/merge/sync times; `response_flags`, `upstream_cluster`, `request_id`, `reporter` on logs).
- **Part II Advanced Fixtures & Variants:**
  - `fixtures/advanced/scenario-I..Q.json` (~407 KB each): 72h at 1-minute resolution (`4,320` points), cumulative counters (`istio_requests_total`, `payments_requests_total` for `M-1007`, `istio_request_duration_milliseconds_bucket`), 2-minute scrape gap (`null` at points 3920–3921), counter reset at point 3420, low-traffic route `/v1/payments/payout`, `otlp.traces` & `otlp.logs` mixing `http.status_code` and `http.response.status_code`, and 4-source `change_events` (`git`, `gitops`, `k8s_audit`, `feature_flag`).
  - `fixtures/advanced/variants/` (10 files): `latency-queueing`, `stats-missing`, `http2`, `ambient-waypoint`, `outlier-partial`, `outlier-full`, `gitops-revert-conflict`, `gitops-sync-window`, `gitops-flux-slow`, `authorship-ambiguity`.
  - `fixtures/agentic/llm-faults.json`: Scenario R fault adapter payloads (`LLM-F1` through `LLM-F5.5`).
- **Acceptance Specs:** `tests/acceptance/cases-part1.json` and `tests/acceptance/cases-part2.json`.
- **Starter & Stack Reference:** `starter/config/slo.example.yaml`, `starter/config/agent.example.yaml`, `stack/docker-compose.yml`, `stack/otel-collector.yaml`, `stack/lb/nginx.conf`, `docs/API.md`, `docs/FIXTURE_FORMAT.md`.

---

## 3. Existing Project Structure & Git Status

- Repository: `https://github.com/Naim-006/kolapataPay-HydraX`
- Initial state on `main`: clean working tree containing only `README.md` (problem overview, requirements summary, architecture & scenario checklist).
- Reference clone placed in `_reference/pset_final/` (excluded via `.gitignore`).
- Branching strategy: create `dev` branch from `main` for milestone implementation commits, preserving `main` history cleanly without force-pushing.

---

## 4. Proposed Final Folder Structure

```text
kolapataPay-HydraX/
├── AGENTS.md                        # Permanent master specification
├── README.md                        # Project overview, dev vs demo instructions
├── .gitignore
├── .env.example
├── pyproject.toml                   # Python 3.12 deps, pytest, ruff/mypy config
├── docker-compose.yml               # Profiled: db/core (pg, nginx, api-1, api-2, worker) + observability
├── config/
│   ├── slo.yaml                     # Config-driven SLO targets, exclusions, 4 burn tiers, safety guards
│   └── agent.yaml                   # Autonomy L0-L3, allowlisted tools, budgets, reasoning adapter
├── fixtures/                        # Copied/verified challenge fixtures (A-H, corrected, advanced I-Q, variants, agentic)
├── infra/
│   ├── nginx/nginx.conf             # Load balancer for api-1, api-2
│   ├── otel/otel-collector.yaml     # OTLP, memory_limiter, resource, transform, tail_sampling, batch
│   ├── prometheus/prometheus.yml
│   └── tempo/tempo.yaml
├── backend/
│   ├── __init__.py
│   ├── domain/                      # PURE PYTHON STDLIB ONLY (enforced by tests/test_architecture.py)
│   │   ├── models.py                # Entities & value objects (UTC timestamps, Incident, Evidence, etc.)
│   │   ├── ports.py                 # Driving (IncidentCommand) & Driven port Protocols
│   │   ├── sli.py                   # Dual-path SLI, exclusions (Strategy+Spec), 4-tier burn rates
│   │   ├── slo_72h.py               # 72h counter resets, scrape gaps, latency SLI, per-merchant, Timeslices
│   │   ├── openslo_export.py        # OpenSLO / Prometheus-rule exporter
│   │   ├── correlation.py           # Trace/request-id/exemplar/label join & orphan CLIENT span analysis
│   │   ├── attribution.py           # Mechanism-based attribution & ruled-out alternatives
│   │   ├── mesh_classifier.py       # response_flags × reporter, HTTP/2, waypoint, outlier ejection
│   │   ├── severity.py              # Blast radius, retry amplification, SEV-1/2/3/UNATTRIBUTED
│   │   ├── recovery_ladder.py       # 7-step ordered recovery ladder
│   │   ├── safety_gate.py           # 8-guard Chain of Responsibility
│   │   ├── lifecycle.py             # 10-state strict Incident State Machine
│   │   ├── commands.py              # Idempotent Command + GitOps Saga with reverse compensations
│   │   ├── verification.py          # Two-part verification (cause_removed vs symptom_resolved), storm detection
│   │   ├── guardrails.py            # 5-layer code guardrails (Input/Tool/Output/Policy/Budget)
│   │   ├── agent.py                 # Bounded agent loop (Observe → Plan → Typed Tool → Reflect)
│   │   ├── calibration.py           # Precision, abstention rate, evidence validity, correction matching
│   │   ├── pir.py                   # Post-Incident Review generator
│   │   └── platform_alerts.py       # 14B self-observability alerts & dead-man's switch
│   ├── application/
│   │   ├── pipeline.py              # 8-stage Pipes & Filters orchestrator + domain event bus
│   │   ├── stages/                  # collect, observe, correlate, attribute, decide, remediate, verify, learn
│   │   ├── service.py               # IncidentCommand driving port implementation
│   │   └── replay.py                # Event-sourcing state reconstruction
│   ├── adapters/
│   │   ├── persistence/             # SQLAlchemy 2.0 models, Alembic migrations, AuditStore, Outbox, Idempotency
│   │   ├── telemetry/               # FixtureTelemetryAdapter + LiveOTelTelemetryAdapter (Prom/Loki/Tempo)
│   │   ├── changes/                 # FixtureChangeAdapter + FourSourceChangeAdapter
│   │   ├── reasoning/               # Gemini/OpenAI/Groq LLMAdapter, RulesAdapter, FaultAdapter, ACL
│   │   ├── remediation/             # SimulatedClusterAdapter, GitOpsSagaAdapter
│   │   ├── notifications/           # OutboxDispatcher + Webhook/Log NotificationAdapter
│   │   ├── resilience/              # CircuitBreaker, Bulkhead, RetryBudget
│   │   └── clock.py                 # SystemClock & TestClock
│   ├── observability/               # Platform OTel instrumentation (spans per stage/tool/LLM)
│   └── entrypoints/
│       ├── api.py                   # FastAPI app, /healthz, /readyz, validation order, routes
│       └── worker.py                # Outbox & async agent/verification worker
├── alembic/                         # Alembic migrations
├── frontend/                        # Next.js App Router (TypeScript, Tailwind, shadcn/ui, Recharts, Zod)
│   └── src/
│       ├── app/                     # 6 cohesive views + /incidents/[id]
│       ├── components/              # Shared shell, role switcher, kill switch, degraded-mode banner
│       └── lib/                     # Typed API client + Zod schemas + BST (+06:00) formatter
├── docs/
│   ├── TRACEABILITY.md
│   ├── ARCHITECTURE_PLAN.md
│   ├── C4_DIAGRAMS.md
│   ├── EVIDENCE_LOG.md
│   └── adrs/                        # >= 5 ADRs
└── tests/
    ├── test_architecture.py         # AST boundary test: backend/domain/ stdlib-only
    ├── unit/
    ├── contract/
    ├── integration/
    ├── chaos/
    └── acceptance/                  # A-R + 10 variants + fresh-seed identifier-renamed tests
```

---

## 5. Initial Database Schema (PostgreSQL 16 — 11 Logical Table Groups)

All primary keys are `UUID`; all timestamps are `TIMESTAMPTZ` stored in UTC.

1. **`domain_events`** (Event Sourcing): `id (UUID PK)`, `stream_type`, `stream_id`, `sequence_no`, `event_type`, `actor`, `actor_role`, `payload (JSONB)`, `occurred_at (TIMESTAMPTZ)`, `recorded_at (TIMESTAMPTZ)`. Unique `(stream_type, stream_id, sequence_no)`.
2. **`incidents`** (CQRS Read Projection): `id (UUID PK)`, `incident_key (UNIQUE)`, `scenario_ref`, `title`, `service`, `status` (10 lifecycle states), `review_status`, `severity`, `autonomy_level (L0-L3)`, `cause_removed (BOOL)`, `symptom_resolved (BOOL)`, `budget_consumed_pct`, `blast_radius (JSONB)`, `opened_at`, `closed_at`, `updated_at`.
3. **`slo_definitions` & `slo_evaluations`**:
   - `slo_definitions`: `id`, `service`, `measured_at`, `objective`, `window_days`, `budgeting_method`, `exclusions_config (JSONB)`, `burn_tiers (JSONB)`, `updated_at`.
   - `slo_evaluations`: `id`, `incident_id (FK)`, `slo_definition_id (FK)`, `evaluation_mode`, `raw_total`, `raw_errors`, `excluded_counts (JSONB)`, `user_visible_total`, `user_visible_errors`, `user_visible_sli`, `metric_path_sli`, `discrepancy_pct`, `burn_rates_by_tier (JSONB)`, `long_window_assumption (JSONB)`, `budget_remaining_pct`, `evaluated_at`.
4. **`evidence_items` & `change_events`**:
   - `evidence_items`: `id`, `incident_id (FK)`, `evidence_ref` (e.g. `MET-A1`, `LOG-A1`, `SPN-A3`), `signal_type` (`metric`/`log`/`trace`/`gap`/`injection`), `source_query`, `labels (JSONB)`, `summary (JSONB)`, `is_tainted (BOOL)`, `collected_at`.
   - `change_events`: `id`, `incident_id (FK)`, `change_ref`, `source` (`git`/`gitops`/`k8s_audit`/`feature_flag`), `object_kind`, `object_name`, `field`, `previous_value`, `current_value`, `commit_sha`, `author`, `merged_by`, `service_account`, `is_emergency (BOOL)`, `change_record_id`, `committed_at`, `merged_at`, `synced_at`, `raw_payload (JSONB)`.
5. **`attributions`**: `id`, `incident_id (FK)`, `object_kind`, `object_name`, `field`, `previous_value`, `current_value`, `change_event_id (FK nullable)`, `mechanism_summary`, `evidence_refs (JSONB)`, `ruled_out (JSONB)`, `missing_evidence (JSONB)`, `abstained (BOOL)`, `confirmed_by_human (BOOL)`, `created_at`.
6. **`remediation_plans` & `remediation_actions`**:
   - `remediation_plans`: `id`, `incident_id (FK)`, `ladder_step`, `ladder_rank`, `safety_verdicts (JSONB)`, `blocked_by_guard`, `status`, `created_at`.
   - `remediation_actions`: `id`, `plan_id (FK)`, `incident_id (FK)`, `action_type`, `target`, `parameters (JSONB)`, `idempotency_key`, `is_idempotent`, `is_reversible`, `dry_run`, `approval_status`, `approved_by`, `execution_status`, `saga_state (JSONB)`, `result_payload (JSONB)`, `created_at`, `executed_at`.
7. **`agent_runs` & `agent_trajectory_steps`**:
   - `agent_runs`: `id`, `incident_id (FK)`, `adapter_name`, `autonomy_level`, `status`, `total_steps`, `total_tool_calls`, `total_tokens`, `halt_reason`, `started_at`, `finished_at`.
   - `agent_trajectory_steps`: `id`, `run_id (FK)`, `step_index`, `phase`, `input_digest`, `reasoning_summary`, `tool_name`, `tool_args (JSONB)`, `tool_result (JSONB)`, `guardrail_verdicts (JSONB)`, `duration_ms`, `tokens`, `created_at`.
8. **`operator_corrections`**: `id`, `incident_id (FK)`, `correction_type`, `original_claim (JSONB)`, `corrected_claim (JSONB)`, `operator_name`, `operator_role`, `reason`, `reused_count`, `created_at`.
9. **`post_incident_reviews`**: `id`, `incident_id (FK UNIQUE)`, `summary`, `timeline (JSONB)`, `root_cause (JSONB)`, `impact (JSONB)`, `lessons_learned (JSONB)`, `calibration_snapshot (JSONB)`, `generated_at`.
10. **`idempotency_records`**: `id`, `idempotency_key (UNIQUE)`, `scope`, `request_hash`, `status_code`, `response_body (JSONB)`, `replay_count`, `created_at`, `last_replayed_at`.
11. **`outbox_events`**: `id`, `aggregate_type`, `aggregate_id`, `event_type`, `payload (JSONB)`, `status` (`pending`/`processing`/`dispatched`/`failed`), `attempts`, `available_at`, `locked_by`, `locked_at`, `dispatched_at`.

---

## 6. Architecture & Adapter Plan

- **Domain Purity:** Zero infrastructure imports in `backend/domain/`; enforced by AST scan in `tests/test_architecture.py`.
- **Adapter Swapping (via config/env, zero domain code changes):**
  - `TELEMETRY_ADAPTER=fixture` (compact/corrected/advanced/variant JSON) ↔ `live` (Prometheus PromQL, Loki LogQL, Tempo TraceQL).
  - `REASONING_ADAPTER=llm` (Gemini primary, OpenAI/Groq compatible via `httpx`) ↔ `rules` (deterministic always-available fallback) ↔ `fault` (`fixtures/agentic/llm-faults.json`).
  - `REMEDIATION_ADAPTER=simulated` (in-DB simulated cluster state) ↔ `gitops` (GitOps Saga simulator with PR/CI/Sync/Compensation states).
- **Resilience:** Circuit breakers around `Reasoning` (LLM) and `LiveTelemetry` (Prom/Loki/Tempo); automatic fallback to `RulesAdapter` or degraded-mode UI banner without losing incident state.

---

## 7. Missing Prerequisites & Exact Setup Commands

No blocking prerequisites exist on the local machine (`Python 3.12.10`, `Node 24.14.0`, `npm 11.9.0`, `Git 2.55.0`, `Docker 29.10.1` + `Compose v5.8.1` are all present and Docker daemon is running).

Optional runtime credential (only needed when testing live hosted Gemini/OpenAI/Groq LLM calls; `rules` and `fault` adapters work offline):
- Set `LLM_API_KEY` in `.env` (never committed).

Initial setup commands:
```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
Copy-Item .env.example .env
```

---

## 8. Milestone Implementation Plan & Dependencies

| Milestone | Scope | Key Dependencies | Verification Gate |
| :--- | :--- | :--- | :--- |
| **M0** | Audit, Traceability Matrix, Architecture & DB Plan, GitHub push | Reference repo inspected | `TRACEABILITY.md`, `ARCHITECTURE_PLAN.md`, pushed to branch |
| **M1** | Foundation: FastAPI, Next.js, PG16 Docker, Alembic, Ports, AST test, `/healthz`, `/readyz`, Worker, Compose profiles | M0 | `pytest tests/test_architecture.py`, API `/healthz` + `/readyz`, Next.js builds |
| **M2** | Vertical Slice: Fixture parser, Dual-path SLI, Exclusions, Budget, Live Recompute, Scenario A, Overview & Runner UI | M1 | Scenario A passes R1 & UI shows live recompute `99.9%→99%` |
| **M3** | Core Engine: R2–R6, A–H, Attribution, Severity, 10-state Lifecycle, 8-guard Safety Chain, Idempotency & Validation Order, Incident Workspace UI | M2 | `cases-part1.json` + validation order + concurrent idempotency tests pass |
| **M4** | Agent & Guardrails: R15–R16, Typed tools, LLM/Rules/Fault adapters, Trajectory, L0–L3, Kill Switch, 5-layer guardrails, Q & R | M3 | Scenario Q & R pass, kill switch drops to L0, Trajectory UI works |
| **M5** | Advanced Telemetry & Scenarios: R7–R12, I–P + 10 variants, OTel Collector/Prom/Loki/Tempo, 72h SLO, 4 change sources, GitOps Saga, 2-part verify | M4 | `cases-part2.json` + 10 variants + live OTel replay pass |
| **M6** | Learning, Self-Obs, HA: R13, R14, R17, Platform telemetry, 3 14B alerts, Calibration & PIR, Correction reuse, Nginx + 2 APIs + chaos tests | M5 | API failover + worker/Collector/LLM chaos tests pass |
| **M7** | Final QA & Delivery: Full acceptance suite, fresh-seed renamed-ID tests, ≥5 ADRs, C4 diagrams, `EVIDENCE_LOG.md`, 3-min demo script | M6 | Full test suite green, clean commit hash recorded |

---

## 9. Technical Risks & Mitigations

| Risk | Impact | Mitigation |
| :--- | :--- | :--- |
| **8 GB RAM exhaustion on Windows 11** | OOM / Docker stall during dev or demo | Strict `mem_limit` caps in Compose; PostgreSQL-only in dev; run FastAPI/Next.js/Worker natively; start `observability` profile only for R7/demo. |
| **Hosted LLM outage or rate limits during judging** | Agent investigation fails | Circuit breaker on `LLMAdapter` automatically falls back to deterministic `RulesAdapter`, preserves input, and labels degraded mode. |
| **Hardcoding fixture IDs / commit SHAs** | Fails judge tests run with fresh `--seed` | Never match on `REQ-*`, `CFG-*`, or fixed SHAs; write dynamic mechanism-based rules and verify with `make_fixtures.py --seed 99` + renamed IDs. |
| **Duplicate action execution across HA API instances** | Double remediation side effects | Shared PostgreSQL `idempotency_records` unique constraint + transactional `outbox_events` with `SELECT FOR UPDATE SKIP LOCKED`. |
| **Domain boundary leakage** | Architecture test failure / tight coupling | `tests/test_architecture.py` runs in CI and every pytest run to forbid non-stdlib imports in `backend/domain/`. |
