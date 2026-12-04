# ADR-004: Handling GitOps Self-Healing Controller Conflicts

- **Status:** Accepted
- **Date:** 2026-12-04

## Context
In Scenario G and variants `gitops-revert-conflict`, `gitops-sync-window`, and `gitops-flux-slow`, a direct cluster rollback against an object owned by Argo CD (`self_heal: true`, ~30s revert) or Flux (~10m silent sync) causes configuration flapping (`~0.7% ↔ 14%`) and growing backoff. Conversely, blocking during an active Argo CD deny sync window is a false positive, and naively reverting Git can undo a newer `EMERGENCY-` fix (`CHG-2207`).

## Decision
1. Separate the 30-minute recent-human-change guard (`human_recency`) from GitOps controller ownership (`self_heal_ownership`) and `sync_window` evaluation in the 8-guard Safety Chain.
2. Refuse direct cluster mutations when `self_heal: true` is active outside a deny sync window, escalating with contention evidence.
3. Execute Git-native fixes through a compensable Saga (`Safety Check → Revert PR → Human Approval & CI → Confirm Sync → Verify`) that checks field-level conflicts before merge.

## Consequences
- **Positive:** Eliminates controller-vs-controller thrashing, handles Flux slow regressions, and protects concurrent emergency commits.
- **Negative:** Requires maintaining explicit controller metadata (`self_heal`, sync intervals, sync windows) in change-event context.
