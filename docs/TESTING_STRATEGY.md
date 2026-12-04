# Testing Strategy — CHA-BAGAN OPS AI

---

## 1. Test Pyramid & Directory Layout

| Layer | Directory | Purpose & Scope |
| :--- | :--- | :--- |
| **Architecture AST** | `tests/test_architecture.py` | Fails build if `backend/domain/` imports any framework, DB driver, HTTP client, LLM SDK, OTel/K8s/Git library, or outer `backend.*` module. |
| **Unit** | `tests/unit/` | Pure-domain arithmetic (SLI, exclusions, 4 burn tiers, 72h counter resets/gaps, latency buckets, mesh classifier, 8-guard safety gate, 10-state machine, 5 guardrail layers, calibration). |
| **Contract** | `tests/contract/` | Port compliance tests verifying `Fixture` vs `Live` telemetry adapters, `Rules` vs `LLM` vs `Fault` reasoning adapters, and `Simulated` vs `GitOps` remediation adapters satisfy identical port contracts. |
| **Integration** | `tests/integration/` | FastAPI + PostgreSQL 16 tests: Auth/RBAC enforcement, 5-step validation order (`400/422 → 404 → 200 replay → 403/409 → 409`), concurrent idempotency, closure gate, kill switch, OTel Collector pipeline. |
| **Acceptance** | `tests/acceptance/` | Full scenario suite covering **A–H** (Part I & `fixtures/corrected/`), **I–R** (Part II), **V1–V10** variants, and **fresh-seed renamed-ID tests** (`make_fixtures.py --seed <N>`). |
| **Chaos & Resilience** | `tests/chaos/` | Kill `api-1` behind Nginx (`R17`), kill `worker` mid-outbox, 90s Collector outage (`R7`), LLM outage fallback (`R13`), verify zero duplicate actions & clean degraded mode. |
| **Frontend** | `frontend/` | TypeScript typecheck (`tsc --noEmit`), production `next build`, Zod schema validation tests, and BST (`+06:00`) formatting checks. |

---

## 2. Anti-Hardcoding Verification Policy

Judges may regenerate fixtures using `tools/make_fixtures.py --seed <NEW_SEED>` and rename record IDs.
Therefore, acceptance tests **MUST**:
1. Run against fresh `--seed` outputs (not only `20261203`).
2. Rename `REQ-*`, `CFG-*`, `INC-*`, and commit SHAs in test fixtures before running the pipeline to prove zero reliance on hardcoded IDs or scenario names.

---

## 3. Running Tests

```powershell
# Run all architecture, unit, and contract tests
.\.venv\Scripts\python.exe -m pytest -v

# Run architecture boundary test alone
.\.venv\Scripts\python.exe -m pytest tests/test_architecture.py -v

# Frontend build & type check
cd frontend; npm run build
```
