# Database Design — CHA-BAGAN OPS AI

> **Engine:** PostgreSQL 16 (single shared primary database across `api-1`, `api-2`, and `worker`)
> **Conventions:** All PKs are `UUID`; all timestamps are `TIMESTAMPTZ` stored in UTC; relational integrity enforced via Foreign Keys, Unique Constraints, and Indexes; append-only event stream (`domain_events`) drives CQRS projections.

---

## 1. Logical Table Groups (12 Groups, 21 Tables)

| Group | Tables | Responsibility |
| :--- | :--- | :--- |
| **1. Users, Roles & Permissions** | `roles`, `permissions`, `role_permissions`, `users`, `refresh_tokens`, `login_audit_logs` | Custom FastAPI auth (Argon2id), RBAC authorization matrix, refresh-token rotation with revocation families, security login audit. |
| **2. Incidents (CQRS Projection)** | `incidents` | Current incident state (`status`, `review_status`, `severity`, `autonomy_level`, `cause_removed`, `symptom_resolved`, `budget_consumed_pct`, `blast_radius`). |
| **3. Append-Only Domain Events** | `domain_events` | Immutable event-sourcing stream (`stream_type`, `stream_id`, `sequence_no` unique) enabling full audit & state reconstruction. |
| **4. SLO Definitions & Evaluations** | `slo_definitions`, `slo_evaluations` | Config-backed SLO targets/exclusions and per-evaluation SLI, excluded counts, 4-tier burn rates, long-window assumptions. |
| **5. Evidence & Change Events** | `evidence_items`, `change_events` | Collected signals (`metric`/`log`/`trace`/`gap`/`injection`, `is_tainted`) and 4-source changes (`git`, `gitops`, `k8s_audit`, `feature_flag`). |
| **6. Attributions** | `attributions` | Root-cause claims (`object_kind/name`, `field`, `previous/current_value`), `evidence_refs`, `ruled_out`, `missing_evidence`, `abstained`. |
| **7. Remediation Plans & Actions** | `remediation_plans`, `remediation_actions` | Recovery ladder steps, 8-guard `safety_verdicts`, `idempotency_key`, `dry_run`, `approval_status`, `saga_state`, `result_payload`. |
| **8. Agent Runs & Trajectory Steps** | `agent_runs`, `agent_trajectory_steps` | Bounded agent execution summary + per-step `input_digest`, `reasoning_summary`, `tool_name`, `tool_args`, `tool_result`, `guardrail_verdicts`, `duration_ms`, `tokens`. |
| **9. Operator Corrections** | `operator_corrections` | Human attribution/plan corrections (`original_claim`, `corrected_claim`, `reused_count`) reused in future investigations. |
| **10. Post-Incident Reviews** | `post_incident_reviews` | Generated PIRs (`summary`, `timeline`, `root_cause`, `impact`, `lessons_learned`, `calibration_snapshot`) 1:1 with closed incidents. |
| **11. Idempotency Records** | `idempotency_records` | Shared cross-instance replay cache (`idempotency_key` UNIQUE, `request_hash`, `status_code`, `response_body`, `replay_count`). |
| **12. Transactional Outbox** | `outbox_events` | Atomic async dispatch queue (`status`, `available_at`, `locked_by`, `attempts`) consumed via `SELECT FOR UPDATE SKIP LOCKED`. |

---

## 2. Key Indexes & Constraints

- `uq_domain_events_stream_seq`: `UNIQUE (stream_type, stream_id, sequence_no)` prevents concurrent split-brain sequence collisions.
- `ix_domain_events_stream`: `(stream_type, stream_id)` for fast stream replay.
- `incidents.incident_key`: `UNIQUE` human-readable key; `ix_incidents_status_severity (status, severity)`, `ix_incidents_service (service)`.
- `ix_evidence_incident_ref`: `(incident_id, evidence_ref)` verifies evidence ID existence in O(log N) for Output Guardrail checks.
- `idempotency_records.idempotency_key`: `UNIQUE` across `api-1` and `api-2`.
- `ix_outbox_status_available`: `(status, available_at)` optimizes worker polling with `FOR UPDATE SKIP LOCKED`.
- `users.email`: `UNIQUE`; `roles.name`: `UNIQUE`; `permissions.code`: `UNIQUE`; `refresh_tokens.token_hash`: `UNIQUE`.

---

## 3. Transaction Boundaries

1. **Incident Mutation + Event + Outbox:** Every state transition writes `incidents` update + `domain_events` append + `outbox_events` insert inside **one PostgreSQL transaction**. If any step fails, all roll back atomically.
2. **Idempotent Action Execution:** Acquires/checks `idempotency_records` in the same transaction; concurrent duplicate requests either block briefly on the unique key or read the committed outcome and return HTTP `200` + append an `action_replayed` domain event.
3. **Refresh Token Rotation:** Marks old `refresh_tokens.revoked_at` and inserts the new `refresh_tokens` row in one transaction; reuse of an already-revoked token revokes the entire `token_family_id` and records a security audit entry.

---

## 4. Data Retention & Migrations

- **Migrations:** Managed via Alembic (`alembic/versions/0001_initial_schema.py`, `0002_auth_rbac.py`).
- **Retention:** `domain_events`, `login_audit_logs`, and `agent_trajectory_steps` are append-only operational audit logs; never `DELETE` historical incident streams during normal operation.
- **ER Diagram:** See [C4_DIAGRAMS.md](file:///D:/kolapataPay-HydraX/docs/C4_DIAGRAMS.md#3-database-er-diagram).
