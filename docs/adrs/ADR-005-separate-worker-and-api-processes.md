# ADR-005: Separate API and Background Worker Processes

- **Status:** Accepted
- **Date:** 2026-12-04

## Context
Requirement R17 mandates running ≥2 FastAPI API instances behind Nginx with zero lost or duplicated actions if an API instance or worker restarts mid-incident. Running background loops inside FastAPI worker processes causes duplicate cron/outbox execution across `api-1` and `api-2` and blocks HTTP readiness.

## Decision
Run `backend/entrypoints/api.py` (stateless `api-1`, `api-2` behind Nginx) and `backend/entrypoints/worker.py` as separate OS/container processes coordinated solely through PostgreSQL (`outbox_events` with `SELECT FOR UPDATE SKIP LOCKED` and `idempotency_records`).

## Consequences
- **Positive:** Horizontal API scaling and failover require zero in-memory coordination; outbox dispatch, long verification holds, and notifications survive API crashes; worker stalls are independently detectable via queue age (Section 14B alert #2).
- **Negative:** Requires running two processes (`uvicorn` + `worker`) during full async verification tests.
