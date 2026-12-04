# API Contracts & Validation Order — CHA-BAGAN OPS AI

---

## 1. Strict 5-Step API Validation Order (Section 12 / Section 16)

Every mutating action endpoint **MUST** execute checks in this exact sequence:

1. **Field presence & type** → HTTP `400` or `422` (`VALIDATION_ERROR`), identifying the invalid field.
2. **Identifier resolution** → HTTP `404` (`NOT_FOUND`). Unknown `incident_id`, `service`, `plan_id`, `action_id`, or `revision` is **never** substituted with a default.
3. **Idempotency check** → HTTP `200` returning the original recorded outcome, incrementing `replay_count`, and recording `action_replayed` in `domain_events`. **Must still work even if the incident has moved to `VERIFYING` or `RESOLVED`.**
4. **Authorization & approval** → HTTP `403` (`FORBIDDEN`) if role lacks permission; HTTP `409` (`APPROVAL_REQUIRED` or `RECENT_HUMAN_CHANGE`) if approval is missing or a human/emergency change holds the target.
5. **State preconditions** → HTTP `409` (`INVALID_STATE_TRANSITION` or `VERIFICATION_REQUIRED`) if the state machine or closure precondition forbids the action.

### Structured Error Payload

```json
{
  "error": "<CODE>",
  "message": "<human readable summary>",
  "detail": "<actionable context: e.g. human principal, change timestamp, current state>"
}
```

Distinguishable HTTP `409` error codes:
- `APPROVAL_REQUIRED`: missing required human approval (names required approver role, retains prior state).
- `INVALID_STATE_TRANSITION`: disallowed transition from current incident `status` (names current status).
- `RECENT_HUMAN_CHANGE`: target modified by named human within 30 minutes or matching `^EMERGENCY-` (names principal, timestamp in UTC+6 BST, retained state).
- `VERIFICATION_REQUIRED`: attempted closure without verified recovery (`cause_removed` & `symptom_resolved`).

---

## 2. Endpoint Inventory

### Health & Platform Operations
| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/healthz` | Public | Liveness probe (`instance_id`, UTC & BST timestamps). |
| `GET` | `/readyz` | Public | Dependency-aware readiness (`postgresql`, `config`, active adapters, `degraded_mode`). Returns `503` if DB/config fails. |
| `GET` | `/platform/health` | Authenticated | Detailed outbox backlog, DB, adapter status, 14B alert states. |
| `GET` | `/platform/alerts` | Authenticated | Active/resolved 14B self-observability alerts & dead-man's switch status. |
| `GET` | `/metrics` | Internal/Prom | Prometheus metrics scrape endpoint (R13). |

### Authentication & Session Management
| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/auth/login` | Public | Verify credentials (Argon2id), issue short-lived JWT + HttpOnly refresh cookie, log to `login_audit_logs`. |
| `POST` | `/auth/refresh` | Refresh Cookie | Rotate refresh token atomically; detect token reuse and revoke family. |
| `POST` | `/auth/logout` | Authenticated | Revoke current refresh token family and clear cookies. |
| `GET` | `/auth/me` | Authenticated | Return current user profile, role, and effective RBAC permissions. |

### Services, SLO & Telemetry (R1, R8, R9)
| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `GET` | `/services` | Viewer+ | Service directory, edge-path membership, owners, SLO targets. |
| `GET` | `/slo` | Viewer+ | Current SLO definitions, exclusion rules, 4-tier burn ladder, extrapolation disclosure. |
| `PUT` | `/slo/config` | `Platform Engineer` / `SRE On-Call` | Update objective (e.g., `99.9% → 99%`), windows, or exclusions. |
| `POST` | `/slo/recompute` | `SRE On-Call`+ | Recompute SLI, exclusions, budget, and burn tiers from stored observations without re-ingest. |
| `GET` | `/slo/72h/{service}` | Viewer+ | 72h 1-min evaluation, counter resets, scrape gaps, latency SLI, per-merchant (`M-1007`), Timeslices. |
| `GET` | `/slo/export` | Viewer+ | Export current SLO configuration as OpenSLO YAML or Prometheus alerting rules. |
| `GET` | `/observations` | Viewer+ | Paginated/filtered observations, metrics, logs, spans for a time window. |
| `GET` | `/revisions` | Viewer+ | Configuration & change events across `git`, `gitops`, `k8s_audit`, `feature_flag`. |

### Scenarios & Incident Lifecycle (R2–R6, R10–R12)
| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/scenarios/{id}/run` | `SRE On-Call` / `Platform Engineer` | Load & run scenario (`A–R`, variant, `corrected` flag) through pipeline. |
| `GET` | `/incidents` | Viewer+ | List incidents (`status`, `severity`, `service` filters). |
| `GET` | `/incidents/{id}` | Viewer+ | Full incident projection: SLI, attribution, evidence, blast radius, plans, verification, audit summary. |
| `POST` | `/incidents/{id}/attribution` | `SRE On-Call` / `Service Owner` | Confirm, override, or decline (`NEEDS_REVIEW`) root-cause attribution. |
| `PATCH` | `/incidents/{id}` | `SRE On-Call` / `Engineering Manager` | Update severity (with reason) or move to review / reopen (`ATTRIBUTING`). |
| `POST` | `/incidents/{id}/plans` | `SRE On-Call` / `Platform Engineer` | Generate or edit recovery plan from 7-step ladder + 8-guard verdicts. |
| `POST` | `/incidents/{id}/approvals` | Role-gated (`SRE` / `Platform` / `Manager`) | Approve, reject, or escalate a plan or action. |
| `POST` | `/incidents/{id}/actions` | Role-gated + Safety Gate | Execute approved action (`dry_run`, `idempotency_key` required). Enforces 5-step validation order. |
| `POST` | `/incidents/{id}/verification` | `SRE On-Call` / System | Record/evaluate `cause_removed` & `symptom_resolved`, or return to `PLANNING`. |
| `POST` | `/incidents/{id}/closure` | `SRE On-Call` / `Engineering Manager` | Human-only closure (`VERIFYING → RESOLVED`). Returns `409 VERIFICATION_REQUIRED` if unverified. |
| `GET` | `/history/{entity_id}` | Viewer+ | Append-only audit timeline (`domain_events`) in UTC & BST (`+06:00`). |

### Bounded Agent, Guardrails & Learning (R14–R16)
| Method | Path | Auth | Purpose |
| :--- | :--- | :--- | :--- |
| `POST` | `/incidents/{id}/agent/run` | `SRE On-Call` / `Platform Engineer` | Trigger bounded agent loop (`rules`, `llm`, or `fault` adapter). |
| `GET` | `/incidents/{id}/trajectory` | Viewer+ | Step-by-step agent trajectory (`input_digest`, tools, guardrail verdicts, tokens, duration). |
| `POST` | `/agent/kill-switch` | `SRE On-Call` / `Engineering Manager` | Emergency kill switch: drops all active incidents to `L0` within 1 step. |
| `PUT` | `/agent/autonomy` | `Platform Engineer` / `Engineering Manager` | Update incident or global autonomy level (`L0–L3`); audited. |
| `GET` | `/learning/calibration` | Viewer+ | Attribution precision, correct-abstention rate, evidence-path validity. |
| `GET` | `/learning/corrections` | Viewer+ | List stored operator corrections and reuse counts. |
| `POST` | `/incidents/{id}/pir` | `SRE On-Call` / `Engineering Manager` | Generate Post-Incident Review from verified event stream. |
