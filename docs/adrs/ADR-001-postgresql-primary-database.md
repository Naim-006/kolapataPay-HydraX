# ADR-001: PostgreSQL 16 as the Single Primary Database

- **Status:** Accepted
- **Date:** 2026-12-04

## Context
CHA-BAGAN OPS AI requires durable persistence for Event Sourcing (`domain_events`), CQRS read projections (`incidents`, `slo_evaluations`), shared cross-instance idempotency (`idempotency_records`), Transactional Outbox dispatch (`outbox_events`), agent trajectories, and RBAC authentication (`users`, `refresh_tokens`, `login_audit_logs`) across `api-1`, `api-2`, and `worker` under an 8 GB RAM constraint.

## Decision
Use **PostgreSQL 16** as the single primary relational & JSONB database (managed via SQLAlchemy 2.0 + Alembic). Do not introduce MongoDB, Redis, Supabase, Firebase, or a separate message broker.

## Consequences
- **Positive:** Atomic ACID transactions bind state updates, domain events, idempotency records, and outbox rows together; `SELECT FOR UPDATE SKIP LOCKED` enables safe multi-worker outbox consumption; JSONB handles flexible evidence payloads with relational FK integrity; single container runs cleanly in `256m` RAM.
- **Negative:** High-frequency worker polling requires indexed queries (`ix_outbox_status_available`) and bounded batch sizes.
