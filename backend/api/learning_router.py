"""Learning, calibration metrics, operator corrections, and PIR endpoints (R14)."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.adapters.persistence.orm import (
    AttributionRow,
    ChangeEventRow,
    EvidenceItemRow,
    IncidentRow,
    OperatorCorrectionRow,
    PostIncidentReviewRow,
)
from backend.api.deps import get_incident_service
from backend.application.service import IncidentCommandService
from backend.auth.dependencies import AuthenticatedUser, get_db, require_perm
from backend.domain.calibration import compute_calibration_metrics
from backend.domain.models import format_bst

router = APIRouter(tags=["learning"])


@router.get("/learning/calibration")
def get_calibration(
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    attrs = [
        {
            "abstained": a.abstained,
            "confirmed_by_human": a.confirmed_by_human,
            "evidence_refs": a.evidence_refs,
            "missing_evidence": a.missing_evidence,
        }
        for a in session.scalars(select(AttributionRow)).all()
    ]
    known_ids = {e.evidence_ref for e in session.scalars(select(EvidenceItemRow)).all()} | {
        c.change_ref for c in session.scalars(select(ChangeEventRow)).all()
    }
    corrs = [
        {"id": str(c.id), "reused_count": c.reused_count}
        for c in session.scalars(select(OperatorCorrectionRow)).all()
    ]
    cal = compute_calibration_metrics(attributions=attrs, known_evidence_ids=known_ids, corrections=corrs)
    return {
        "total_attributions": cal.total_attributions,
        "confirmed_correct": cal.confirmed_correct,
        "corrected_by_human": cal.corrected_by_human,
        "abstained_count": cal.abstained_count,
        "correct_abstentions": cal.correct_abstentions,
        "attribution_precision": cal.attribution_precision,
        "correct_abstention_rate": cal.correct_abstention_rate,
        "evidence_path_validity": cal.evidence_path_validity,
        "correction_reuse_count": cal.correction_reuse_count,
    }


@router.get("/learning/corrections")
def list_corrections(
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    rows = session.scalars(select(OperatorCorrectionRow).order_by(OperatorCorrectionRow.created_at.desc())).all()
    return {
        "count": len(rows),
        "corrections": [
            {
                "id": str(r.id),
                "incident_id": str(r.incident_id),
                "correction_type": r.correction_type,
                "original_claim": r.original_claim,
                "corrected_claim": r.corrected_claim,
                "operator_name": r.operator_name,
                "operator_role": r.operator_role,
                "reason": r.reason,
                "reused_count": r.reused_count,
                "created_at_bst": format_bst(r.created_at),
            }
            for r in rows
        ],
    }


@router.get("/learning/pirs")
def list_pirs(
    session: Session = Depends(get_db),
    _user: AuthenticatedUser = Depends(require_perm("incidents:read")),
) -> dict[str, Any]:
    rows = session.execute(
        select(PostIncidentReviewRow, IncidentRow)
        .join(IncidentRow, PostIncidentReviewRow.incident_id == IncidentRow.id)
        .order_by(PostIncidentReviewRow.generated_at.desc())
    ).all()
    return {
        "count": len(rows),
        "pirs": [
            {
                "id": str(pir.id),
                "incident_id": str(inc.id),
                "incident_key": inc.incident_key,
                "title": inc.title,
                "service": inc.service,
                "severity": inc.severity,
                "budget_consumed_pct": inc.budget_consumed_pct,
                "summary": pir.summary,
                "timeline": pir.timeline,
                "root_cause": pir.root_cause,
                "impact": pir.impact,
                "lessons_learned": pir.lessons_learned,
                "calibration_snapshot": pir.calibration_snapshot,
                "generated_at_bst": format_bst(pir.generated_at),
            }
            for pir, inc in rows
        ],
    }


@router.post("/incidents/{incident_id}/pir")
def generate_pir(
    incident_id: str,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("learning:pir_generate")),
) -> dict[str, Any]:
    return svc.generate_pir(incident_id, actor=user.email, actor_role=user.role.value)
