# Live Demonstration Plan — CHA-BAGAN OPS AI

> **Goal:** Deliver a crisp, verifiable 3–5 minute technical demonstration covering R1–R17 and Scenarios A–R with zero fabricated metrics.

---

## 1. Pre-Demo Checklist

- [ ] Clean git branch at frozen commit hash recorded in `docs/EVIDENCE_LOG.md`.
- [ ] PostgreSQL 16 running (`core` profile with `nginx`, `api-1`, `api-2`, `worker` for HA demo; `observability` profile started if demonstrating live OTel/Prom/Loki/Tempo).
- [ ] Demo users seeded (`sre@kolapatapay.demo`, `platform@kolapatapay.demo`, `owner@kolapatapay.demo`, `manager@kolapatapay.demo`).
- [ ] `pytest` full suite green immediately prior to demo freeze.

---

## 2. Three-Minute Core Demo Script

1. **Login & RBAC (0:00–0:20):** Sign in at `/login` as `SRE On-Call`. Show backend role enforcement (`Platform Health` shows active `api-1`/`api-2` behind Nginx at `:8080`).
2. **Honest SLI & Live Recompute — Scenario A & B (0:20–1:00):**
   - Run **Scenario A** (`corrected`): show `4,260 / 30,000 = 14.2%` (`142x` 5m burn, `11.8x` 1h extrapolated with explicit assumption).
   - Live-change SLO target `99.9% → 99%` on `/scenarios` without re-ingest; show immediate burn-rate recompute.
   - Run **Scenario B** (`corrected`): show `4,242` canary failures excluded → user-visible `18 / 25,758 = 0.07%` (`0.7x` burn, no false page).
3. **Mechanism Attribution & Safety Gate — Scenario A, F, G (1:00–2:00):**
   - Inspect Scenario A `/incidents/[id]`: `DestinationRule/ledger-service`, `maxConnections` (`200→20`) + `http1MaxPendingRequests` (`1024→10`), commit `a41f9c2`, `MET`/`LOG`/`SPN` evidence links + ruled-out alternatives.
   - Run **Scenario F**: attempt execution → HTTP `409 RECENT_HUMAN_CHANGE` (22m human edit + `^EMERGENCY-`).
   - Run **Scenario G**: Argo CD `self_heal: true` conflict detected → refused & `ESCALATED`.
4. **Bounded Agent, Guardrails & Human Control — Scenario Q, R & Kill Switch (2:00–2:40):**
   - Show **Scenario Q** prompt injection flagged as untrusted evidence while true attribution still completes.
   - Run **Scenario R** (`FaultAdapter`): show `LLM-F1..F5` rejected by Output, Tool, Policy, and Budget guardrails + full trajectory.
   - Toggle **Kill Switch**: all active incidents drop to `L0` within 1 step.
5. **Verification, Learning & HA Failover (2:40–3:15):**
   - Show **Scenario M** (`cause_removed=True, symptom_resolved=False`) + human-only closure gate (`409` before verification).
   - Show `/learning` correction reuse & PIR, and kill `api-1` container to show Nginx seamless failover to `api-2`.

---

## 3. Backup Plan

- If hosted `LLM_API_KEY` rate-limits or internet drops, `CircuitBreaker` automatically switches to `RulesAdapter`, surfaces the `Degraded Mode` banner, and completes the entire workflow offline.
- If Docker memory pressure occurs on 8 GB RAM, stop `observability` profile and run `FixtureTelemetryAdapter` + `core` profile (or native local `uvicorn` + `postgres` only).
