"""Transactional Outbox, approval-timeout escalation & verification-hold worker."""
from __future__ import annotations

import logging
import signal
import time
from datetime import datetime, timedelta, timezone
from typing import Callable
from uuid import uuid4

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from backend.adapters.persistence.database import create_session_factory
from backend.adapters.persistence.orm import DomainEventRow, IncidentRow, OutboxEventRow
from backend.config import get_settings

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("chabagan.worker")

_RUNNING = True
MAX_OUTBOX_ATTEMPTS = 5


def _handle_signal(signum: int, _frame: object) -> None:
    global _RUNNING
    logger.info("Received signal %s; shutting down worker gracefully.", signum)
    _RUNNING = False


def process_outbox_batch(
    session_factory: sessionmaker[Session],
    worker_id: str,
    limit: int = 10,
    *,
    handler: Callable[[OutboxEventRow], None] | None = None,
) -> int:
    """Claim and dispatch pending outbox events using SELECT FOR UPDATE SKIP LOCKED."""
    now = datetime.now(timezone.utc)
    dispatched = 0
    with session_factory() as session:
        with session.begin():
            rows = session.scalars(
                select(OutboxEventRow)
                .where(OutboxEventRow.status == "pending", OutboxEventRow.available_at <= now)
                .order_by(OutboxEventRow.available_at.asc())
                .limit(limit)
                .with_for_update(skip_locked=True)
            ).all()

            for row in rows:
                row.locked_by = worker_id
                row.locked_at = now
                row.attempts += 1
                try:
                    if handler is not None:
                        handler(row)
                    row.status = "dispatched"
                    row.dispatched_at = datetime.now(timezone.utc)
                    dispatched += 1
                    logger.info("Dispatched outbox event %s (%s)", row.id, row.event_type)
                except Exception as exc:
                    backoff = min(60, 2**row.attempts)
                    row.status = "dead_letter" if row.attempts >= MAX_OUTBOX_ATTEMPTS else "pending"
                    row.available_at = now + timedelta(seconds=backoff)
                    logger.warning("Outbox event %s failed (attempt %d): %s", row.id, row.attempts, exc)
    return dispatched


def escalate_timed_out_approvals(
    session_factory: sessionmaker[Session],
    *,
    timeout_minutes: int = 10,
    now: datetime | None = None,
) -> int:
    """Escalate AWAITING_APPROVAL incidents that exceed timeout_minutes; NEVER auto-approve."""
    current = now or datetime.now(timezone.utc)
    cutoff = current - timedelta(minutes=timeout_minutes)
    escalated = 0
    with session_factory() as session:
        with session.begin():
            rows = session.scalars(
                select(IncidentRow)
                .where(IncidentRow.status == "AWAITING_APPROVAL", IncidentRow.updated_at <= cutoff)
                .with_for_update(skip_locked=True)
            ).all()
            for inc in rows:
                inc.status = "ESCALATED"
                inc.updated_at = current
                max_seq = (
                    session.scalars(
                        select(DomainEventRow.sequence_no)
                        .where(DomainEventRow.stream_id == inc.id)
                        .order_by(DomainEventRow.sequence_no.desc())
                        .limit(1)
                    ).first()
                    or 0
                )
                session.add(
                    DomainEventRow(
                        id=uuid4(),
                        stream_type="incident",
                        stream_id=inc.id,
                        sequence_no=max_seq + 1,
                        event_type="approval_timeout_escalated",
                        actor="worker",
                        actor_role="system",
                        payload={"timeout_minutes": timeout_minutes, "reason": "Approval timeout; never auto-approved"},
                        occurred_at=current,
                    )
                )
                escalated += 1
                logger.warning("Escalated incident %s after %dm approval timeout.", inc.incident_key, timeout_minutes)
    return escalated


def check_verification_holds(
    session_factory: sessionmaker[Session],
    *,
    hold_minutes: int = 5,
    now: datetime | None = None,
) -> int:
    """Check VERIFYING incidents that have completed the hold window."""
    current = now or datetime.now(timezone.utc)
    cutoff = current - timedelta(minutes=hold_minutes)
    checked = 0
    with session_factory() as session:
        with session.begin():
            rows = session.scalars(
                select(IncidentRow).where(
                    IncidentRow.status == "VERIFYING",
                    IncidentRow.cause_removed.is_(True),
                    IncidentRow.symptom_resolved.is_(True),
                    IncidentRow.updated_at <= cutoff,
                )
            ).all()
            checked = len(rows)
    return checked


def main() -> None:
    signal.signal(signal.SIGTERM, _handle_signal)
    signal.signal(signal.SIGINT, _handle_signal)
    settings = get_settings()
    session_factory = create_session_factory(settings.database_url)
    worker_id = settings.instance_id or "worker-local"
    logger.info("CHA-BAGAN OPS AI worker started (id=%s)", worker_id)

    while _RUNNING:
        try:
            count = process_outbox_batch(session_factory, worker_id=worker_id)
            escalate_timed_out_approvals(session_factory, timeout_minutes=10)
            check_verification_holds(session_factory, hold_minutes=5)
            if count == 0:
                time.sleep(2.0)
        except Exception as exc:  # pragma: no cover - runtime loop resilience
            logger.warning("Worker poll error (will retry): %s", exc)
            time.sleep(3.0)


if __name__ == "__main__":
    main()
