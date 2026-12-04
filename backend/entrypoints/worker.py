"""Transactional Outbox & background task worker skeleton."""
from __future__ import annotations

import logging
import signal
import time
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session, sessionmaker

from backend.adapters.persistence.database import create_session_factory
from backend.adapters.persistence.orm import OutboxEventRow
from backend.config import get_settings

logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(name)s: %(message)s")
logger = logging.getLogger("chabagan.worker")

_RUNNING = True


def _handle_signal(signum: int, _frame: object) -> None:
    global _RUNNING
    logger.info("Received signal %s; shutting down worker gracefully.", signum)
    _RUNNING = False


def process_outbox_batch(session_factory: sessionmaker[Session], worker_id: str, limit: int = 10) -> int:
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
                row.status = "dispatched"
                row.locked_by = worker_id
                row.locked_at = now
                row.dispatched_at = datetime.now(timezone.utc)
                row.attempts += 1
                dispatched += 1
                logger.info("Dispatched outbox event %s (%s)", row.id, row.event_type)
    return dispatched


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
            if count == 0:
                time.sleep(2.0)
        except Exception as exc:  # pragma: no cover - runtime loop resilience
            logger.warning("Worker poll error (will retry): %s", exc)
            time.sleep(3.0)


if __name__ == "__main__":
    main()
