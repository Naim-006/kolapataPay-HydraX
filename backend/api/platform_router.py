"""Platform self-observability alerts router (Section 14B alerts, R13)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from backend.adapters.persistence.orm import DomainEventRow, OutboxEventRow
from backend.auth.dependencies import AuthenticatedUser, get_db, require_perm
from backend.domain.models import format_bst
from backend.domain.platform_alerts import evaluate_14b_alerts

router = APIRouter(prefix="/platform", tags=["platform"])


@router.get("/alerts")
def get_platform_alerts(
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("platform:health_read")),
) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    oldest_pending = session.scalar(
        select(func.min(OutboxEventRow.available_at)).where(OutboxEventRow.status == "pending")
    )
    outbox_age = max(0.0, (now - oldest_pending).total_seconds()) if oldest_pending else 0.0

    self_heal_reverts = (
        session.scalar(
            select(func.count())
            .select_from(DomainEventRow)
            .where(DomainEventRow.event_type == "action_refused")
        )
        or 0
    )

    alerts = evaluate_14b_alerts(
        platform_burn_rate=0.0,
        oldest_pending_outbox_age_seconds=outbox_age,
        self_heal_reverted_platform_action=bool(self_heal_reverts > 0),
    )
    return {
        "checked_at_bst": format_bst(now),
        "alerts": [
            {
                "alert_id": a.alert_id,
                "title": a.title,
                "firing": a.firing,
                "severity": a.severity,
                "detail": a.detail,
            }
            for a in alerts
        ],
    }
