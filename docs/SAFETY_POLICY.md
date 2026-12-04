# Safety Policy & Recovery Ladder — CHA-BAGAN OPS AI

---

## 1. Eight-Guard Safety Chain (Chain of Responsibility)

Every remediation action passes through these **8 guards in exact sequence** before execution (`backend/domain/safety_gate.py`). A failure at any guard halts the chain, names the blocking guard, preserves state, and returns a structured refusal (`409` or held plan).

| Order | Guard | Rule & Behavior |
| :---: | :--- | :--- |
| **1** | `human_recency` | Refuse automatic action if the target was modified by an identified human within `30 minutes` (`RECENT_HUMAN_CHANGE`). Report human principal, timestamp (UTC+6), and retained state. **Never conflate with Argo CD 30s or Flux 10m sync timers.** |
| **2** | `emergency_pattern` | Refuse automatic revert if commit/change matches `^EMERGENCY-` or carries an emergency `change_record_id` (`CHG-*`), holding for explicit human approval (`APPROVAL_REQUIRED`). |
| **3** | `self_heal_ownership` | Check if target object is managed by a self-healing GitOps controller (`self_heal: true` on Argo CD / Flux). If active outside a deny sync window, refuse direct cluster mutation and escalate (`Scenario G`) or route through Git PR Saga. |
| **4** | `sync_window` | Check active GitOps sync windows. Recognize deny windows (`gitops-sync-window` variant: self-heal is paused, so do not false-positive block a Git PR). Account for Flux ~10-minute silent sync intervals (`gitops-flux-slow`). |
| **5** | `idempotency_and_reversibility` | Verify `idempotency_key` is present, non-empty, and whether action is classified idempotent & reversible (`retry_with_backoff`, `refresh`, `circuit_break` vs `roll_back`, `quarantine`). |
| **6** | `blast_radius` | Verify action target & scope match measured blast radius (e.g., never restart caller `payments-api` first for an upstream `ledger-service` fault; check `gitops-revert-conflict` against newer `EMERGENCY-` commits like `CHG-2207`). |
| **7** | `autonomy_level` | Compare effective incident autonomy (`L0–L3`, overridden to `L0` if Kill Switch is active) against required action tier from `config/agent.yaml`. |
| **8** | `human_approval` | Require explicit recorded approval from an authorized role (`SRE`, `Platform Engineer`, or `Engineering Manager` for SEV-1/overrides) when autonomy < `L3` or target is held (`409 APPROVAL_REQUIRED`). |

---

## 2. Ordered 7-Step Recovery Ladder

Actions are evaluated and ranked from least disruptive to most disruptive:

1. `retry_with_backoff` (idempotent, reversible, L3-eligible when safe)
2. `refresh` (config/cache refresh, idempotent, L3-eligible)
3. `circuit_break` (single-route circuit break, reversible, L3-eligible)
4. `fall_back` (degraded fallback / load shed — e.g., held load-shedding in Scenario M)
5. `roll_back` (revert config/PR — L1/L2 gated, subject to GitOps Saga & human-recency check)
6. `quarantine` (isolate unhealthy pod/instance — e.g., Scenario E single crashed pod)
7. `escalate` (human takeover / on-call page when automated options are blocked or fail)

**Rule:** Never restart a failing caller service (`payments-api`) first when evidence points to an upstream dependency or connection pool breaker.

---

## 3. Command Contract & GitOps Saga Compensations

Every remediation command implements:
- `idempotency_key` (unique per action intent)
- `precondition()` (verifies state & target validity)
- `dry_run()` (simulates diff & impact without side effects)
- `execute()` (applies simulated change or opens Git revert PR)
- `undo()` / compensation (reverts partial steps in reverse order)

**GitOps Remediation Saga (R11):**
`Safety Check → Open Revert PR → Human Approval & CI → Confirm GitOps Sync → Verify Recovery`
If CI fails, merge conflicts occur (`CHG-2207`), or sync fails, reverse compensations close the temporary PR, release locks, record failure, and transition to `ESCALATED` without looping.
