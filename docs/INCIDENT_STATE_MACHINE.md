# Incident State Machine (Section 9) — CHA-BAGAN OPS AI

---

## 1. Ten Lifecycle States

`DETECTED` · `ATTRIBUTING` · `ATTRIBUTED` · `NEEDS_REVIEW` · `PLANNING` · `AWAITING_APPROVAL` · `EXECUTING` · `VERIFYING` · `RESOLVED` · `ESCALATED`

---

## 2. Allowed & Special Transitions

| From State | Allowed Next States | Trigger / Condition |
| :--- | :--- | :--- |
| `DETECTED` | `ATTRIBUTING`, `ESCALATED` | Pipeline starts correlation & attribution; or immediate fatal fault escalation. |
| `ATTRIBUTING` | `ATTRIBUTED`, `NEEDS_REVIEW`, `ESCALATED` | Attribution succeeds with evidence (`ATTRIBUTED`), insufficient/ambiguous evidence (`NEEDS_REVIEW` + 1 question), or budget/fault halt (`ESCALATED`). |
| `NEEDS_REVIEW` | `ATTRIBUTING`, `ATTRIBUTED`, `PLANNING`, `ESCALATED` | Operator provides missing context/override (`ATTRIBUTING`/`ATTRIBUTED`), confirms plan (`PLANNING`), or escalates. |
| `ATTRIBUTED` | `PLANNING`, `NEEDS_REVIEW`, `ESCALATED` | Proceeds to recovery planning, or human/guard declines attribution (`NEEDS_REVIEW`). |
| `PLANNING` | `AWAITING_APPROVAL`, `EXECUTING`, `ESCALATED` | Plan requires approval (`AWAITING_APPROVAL`), passes L3 + safety chain (`EXECUTING`), or blocked by self-heal/no safe action (`ESCALATED`). |
| `AWAITING_APPROVAL` | `EXECUTING`, `PLANNING`, `ESCALATED` | Authorized human approves (`EXECUTING`), edits/rejects plan (`PLANNING`), or approval times out (`ESCALATED`, never auto-approves). |
| `EXECUTING` | `VERIFYING`, `ESCALATED` | Remediation step finishes (`VERIFYING`), or execution/Saga fails & compensates (`ESCALATED`). |
| `VERIFYING` | `RESOLVED`, `PLANNING`, `ESCALATED` | Human closes after `cause_removed && symptom_resolved` (`RESOLVED`); **verification fails → `PLANNING`** (e.g., Scenario M); repeated verify failure → `ESCALATED`. |
| `ESCALATED` | `PLANNING`, `ATTRIBUTING`, `RESOLVED` | **Authorized human resumes → `PLANNING`** (or re-investigates `ATTRIBUTING`); or manual human resolution after verification (`RESOLVED`). |
| `RESOLVED` | `ATTRIBUTING` | **Reopen → `ATTRIBUTING`** while preserving full prior closure history in `domain_events`. |

---

## 3. Mandatory State Machine Rules

1. **Invalid Transitions Impossible by Construction:** Any unlisted `(from_state, to_state)` pair raises `ConflictDomainError("INVALID_STATE_TRANSITION", ...)` mapped to HTTP `409`.
2. **Separation of Concerns:** Processing `status` (`IncidentStatus`) and human decision state (`ReviewStatus`: `NONE`, `PENDING_CONFIRMATION`, `CONFIRMED`, `CORRECTED`, `DECLINED`, `HUMAN_TAKEOVER`) are stored and audited separately.
3. **Human-Only Verified Closure:** The AI agent can never transition an incident to `RESOLVED`. `POST /incidents/{id}/closure` rejects closure with HTTP `409 VERIFICATION_REQUIRED` unless both `cause_removed` and `symptom_resolved` are verified true.
4. **Budget Snapshot at Closure:** Closing an incident records `budget_consumed_pct` and `closed_at` (UTC) while preserving all prior `domain_events`.
