# Hexagonal Architecture (Ports & Adapters) — CHA-BAGAN OPS AI

---

## 1. Boundary Rule (AST-Enforced)

All business logic in `backend/domain/` **MUST** depend exclusively on the Python 3.12 standard library and other `backend.domain.*` modules.

Forbidden in `backend/domain/`:
- Web/API frameworks (`fastapi`, `starlette`, `pydantic`, `pydantic_settings`)
- Persistence/DB (`sqlalchemy`, `psycopg`, `alembic`)
- HTTP/AI clients (`httpx`, `requests`, `google`, `openai`, `groq`, `anthropic`)
- Observability/Infra (`opentelemetry`, `prometheus_client`, `git`, `kubernetes`, `yaml`)
- Any upper/outer `backend.*` package (`backend.application`, `backend.adapters`, `backend.api`, `backend.auth`, `backend.agent`, `backend.entrypoints`)

Automated enforcement: [tests/test_architecture.py](file:///D:/kolapataPay-HydraX/tests/test_architecture.py) parses every `.py` file under `backend/domain/` with Python's `ast` module and fails pytest if any forbidden import exists.

---

## 2. Port Inventory

Canonical port Protocols live in `backend/domain/ports.py` and are re-exported cleanly via `backend/ports/` (`__init__.py`) for application and adapter consumers.

### Driving Port
| Port | Direction | Purpose | Primary Implementations |
| :--- | :--- | :--- | :--- |
| `IncidentCommand` | Inbound (Driving) | Trigger scenarios/ingestion, query incidents, submit attributions, plans, approvals, actions, verification, and closure. | `backend/application/` service called by `backend/api/` & `backend/entrypoints/api.py` |

### Driven Ports
| Port | Purpose | Config Variable | Adapters |
| :--- | :--- | :--- | :--- |
| `MetricsQuery` | Query metric series (`PromQL` or fixture) | `TELEMETRY_ADAPTER` | `FixtureMetricsAdapter`, `PrometheusMetricsAdapter` |
| `LogQuery` | Query proxy/app logs (`LogQL` or fixture) | `TELEMETRY_ADAPTER` | `FixtureLogAdapter`, `LokiLogAdapter` |
| `TraceQuery` | Query trace spans (`TraceQL` or fixture) | `TELEMETRY_ADAPTER` | `FixtureTraceAdapter`, `TempoTraceAdapter` |
| `ChangeEventPort` | List changes across `git`, `gitops`, `k8s_audit`, `feature_flag` | `TELEMETRY_ADAPTER` | `FixtureChangeAdapter`, `FourSourceChangeAdapter` |
| `ReasoningPort` | AI/rule-based bounded investigation step | `REASONING_ADAPTER` | `LLMAdapter` (Gemini/OpenAI/Groq), `RulesAdapter`, `FaultAdapter` |
| `RemediationPort` | Execute & undo remediation actions | `REMEDIATION_ADAPTER` | `SimulatedClusterAdapter`, `GitOpsSagaAdapter` |
| `NotificationPort` | Deliver operator alerts & notifications | Outbox dispatcher | `LogNotificationAdapter`, `WebhookNotificationAdapter` |
| `AuditStore` | Append-only `domain_events`, projections, idempotency, outbox | `DATABASE_URL` | `PostgresAuditStore` (`backend/adapters/persistence/`) |
| `Clock` | Deterministic UTC time abstraction | Runtime DI | `SystemClock`, `TestClock` |

---

## 3. Configuration-Based Adapter Swapping

Switching any adapter requires **zero changes** to `backend/domain/` or `backend/application/`. Set environment variables (or `.env`):

```env
TELEMETRY_ADAPTER=fixture          # fixture | live
REASONING_ADAPTER=rules            # rules | llm | fault
REMEDIATION_ADAPTER=simulated      # simulated | gitops
```

During judging, running the same incident with `REASONING_ADAPTER=rules` vs `REASONING_ADAPTER=llm` vs `REASONING_ADAPTER=fault` (or `TELEMETRY_ADAPTER=fixture` vs `live`) exercises identical domain rules and safety policies through different boundary adapters.

---

## 4. Anti-Corruption Layer (ACL) Responsibilities

All vendor/external format translation happens strictly inside `backend/adapters/`:
- **Telemetry ACL:** Normalizes mixed OTel span attributes (`http.status_code` vs `http.response.status_code`), parses Istio `TEXT` and `JSON` proxy logs (`RESPONSE_FLAGS`), converts counter resets/scrape gaps into domain `MetricSeries`.
- **Reasoning ACL:** Extracts JSON from raw LLM text, validates against strict Pydantic output schemas, rejects unverified `evidence_id`s before domain acceptance.
- **Persistence ACL:** Maps SQLAlchemy ORM rows (`UUID`, `TIMESTAMPTZ`, `JSONB`) to pure domain dataclasses.
