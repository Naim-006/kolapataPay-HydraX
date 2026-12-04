# Risks, Constraints & Explicit Assumptions — CHA-BAGAN OPS AI

---

## 1. Key Technical & Operational Risks

| Risk | Likelihood | Impact | Mitigation |
| :--- | :---: | :---: | :--- |
| **8 GB RAM Exhaustion on Windows 11** | High | High | Strict `mem_limit` caps in `docker-compose.yml` (`postgres` 256m, `api-*` 256m, `worker` 256m, `otel/prom/loki/tempo` 384m). Dev mode runs **PostgreSQL-only** in Docker. |
| **Hosted LLM Outage / Rate Limits** | Medium | High | `CircuitBreaker` wraps `LLMAdapter`; automatically falls back to deterministic `RulesAdapter`, preserves observations, marks `degraded_mode: true`. |
| **Hardcoded Fixture IDs / Commit SHAs** | Medium | Critical | Strict prohibition in `AGENTS.md`. Acceptance tests run `make_fixtures.py --seed <random>` and rename IDs before asserting outcomes. |
| **Duplicate Actions Across HA API Instances** | Medium | High | Shared PostgreSQL `idempotency_records` unique constraint + transactional `outbox_events` (`SELECT FOR UPDATE SKIP LOCKED`). |
| **GitOps Controller Thrashing** | Medium | High | 8-guard Safety Chain detects `self_heal: true` (Argo CD 30s / Flux 10m), checks active deny sync windows, and routes through GitOps Saga rather than fighting cluster state. |
| **Domain Coupling / Framework Leakage** | Low | High | AST architecture test (`tests/test_architecture.py`) blocks non-stdlib imports in `backend/domain/` on every test run. |

---

## 2. Explicit Technical Assumptions & Documented Deviations

1. **Long-Window Extrapolation (5m Compact Fixtures vs 1h/6h/1d/3d Windows):**
   - Part I & Corrected compact fixtures span a 5-minute window (`02:00–02:05+06:00`).
   - Evaluating the 1h (`60m`) window requires an explicit prior-55m baseline assumption (`config/slo.yaml`: `prior_baseline_error_rate: 0.0`, yielding `11.8x` 1h burn for Scenario A's `14.2%` 5m spike). Every `slo_evaluations` record stores and displays `long_window_assumption` so measured vs extrapolated data are never confused.
2. **Next.js Version (`15.5.29` vs `16`):**
   - The Master Prompt lists Next.js 16 as preferred stack unless justified. The workspace already has **Next.js `15.5.29` (App Router)** with React 19 and Tailwind CSS v4 installed and verified (`npm run build` passes cleanly). Keeping `15.5.29` avoids unnecessary package churn and offline dependency breakage while preserving full App Router, TypeScript, Tailwind v4, Recharts, and Zod compatibility.
3. **Auth Packages (`argon2-cffi`, `PyJWT`):**
   - Added as dependencies for Member 3 in Milestone 2; the foundation skeleton provides clean interfaces without breaking current imports if optional packages are installed during M2.
4. **Telemetry & Cluster Simulation:**
   - No real Kubernetes cluster or Istio mesh is required; `SimulatedClusterAdapter` and `GitOpsSagaAdapter` model observable cluster/PR state deterministically inside PostgreSQL.
