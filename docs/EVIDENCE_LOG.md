# Evidence Log — CHA-BAGAN OPS AI

> **Honest Evidence Policy:** Every entry records the exact command run, timestamp (BST `+06:00`), observed result, and evidence label (`implemented`, `simulated`, `measured`, `proposed`). Never record unrun tests or extrapolated outputs.

---

## Milestone 0 & Milestone 1 Foundation Evidence

| Date (BST) | Check / Command | Scope | Result | Label | Reference |
| :--- | :--- | :--- | :--- | :--- | :--- |
| 2026-12-04 | `python tools/check_fixtures.py` & `python tests/check_cases.py` (in `_reference/pset_final`) | Official fixture & acceptance spec integrity | Passed (exit 0) | `measured` | [ARCHITECTURE_PLAN.md](file:///D:/kolapataPay-HydraX/docs/ARCHITECTURE_PLAN.md#L22) |
| 2026-12-04 | `.\.venv\Scripts\python.exe -m pytest -v` | AST domain purity, M1 foundation, and M1 port/lifecycle/RBAC/agent/auth contract tests | 11 passed in 2.03s | `measured` | [test_architecture.py](file:///D:/kolapataPay-HydraX/tests/test_architecture.py), [test_m1_foundation.py](file:///D:/kolapataPay-HydraX/tests/unit/test_m1_foundation.py), [test_port_contracts.py](file:///D:/kolapataPay-HydraX/tests/contract/test_port_contracts.py) |
| 2026-12-04 | `.\.venv\Scripts\python.exe -m alembic upgrade head --sql` | Offline PostgreSQL DDL generation for `0001_initial_schema` + `0002_auth_rbac` | Exited 0 (all 21 tables DDL generated) | `measured` | [0001_initial_schema.py](file:///D:/kolapataPay-HydraX/alembic/versions/0001_initial_schema.py), [0002_auth_rbac.py](file:///D:/kolapataPay-HydraX/alembic/versions/0002_auth_rbac.py) |
| 2026-12-04 | `cd frontend; npm run build` | Next.js 15.5.29 production build & TypeScript check across all 12 routes (`/`, `/dashboard`, `/login`, `/scenarios`, `/incidents`, `/incidents/[id]`, `/learning`, `/operations`, `/platform`, `/settings`) | Compiled & generated static/dynamic routes (exit 0) | `measured` | [frontend/package.json](file:///D:/kolapataPay-HydraX/frontend/package.json) |
| 2026-12-04 | `.\.venv\Scripts\python.exe -m pytest -v` | Backend Part 1: AST boundary, contract, R1/R8 SLI+72h+OpenSLO, R2–R6/R9–R14 domain engines, Argon2id/JWT auth, RBAC 401/403, renamed-ID anti-hardcoding | 31 passed, 2 skipped (PG16 integration skipped; host `postgresql-x64-19` occupies port 5432) | `simulated` | [test_domain_sli_and_72h.py](file:///D:/kolapataPay-HydraX/tests/unit/test_domain_sli_and_72h.py), [test_attribution_and_safety.py](file:///D:/kolapataPay-HydraX/tests/unit/test_attribution_and_safety.py), [test_auth_security_and_replay.py](file:///D:/kolapataPay-HydraX/tests/unit/test_auth_security_and_replay.py), [test_api_routes_and_anti_hardcoding.py](file:///D:/kolapataPay-HydraX/tests/unit/test_api_routes_and_anti_hardcoding.py) |
| 2026-12-04 | `docker compose --profile core --profile observability config --quiet` | Docker Compose syntax & profile resolution | Exit 0 (`COMPOSE_OK`, `COMPOSE_PROFILES_OK`) | `measured` | [docker-compose.yml](file:///D:/kolapataPay-HydraX/docker-compose.yml) |

*(New entries will be appended at each Milestone gate M2–M9.)*
