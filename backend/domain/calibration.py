"""Pure-stdlib Calibration Metrics & Operator Correction Reuse (R14)."""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any


@dataclass(frozen=True)
class CalibrationMetrics:
    total_attributions: int
    confirmed_correct: int
    corrected_by_human: int
    abstained_count: int
    correct_abstentions: int
    attribution_precision: float | None
    correct_abstention_rate: float | None
    evidence_path_validity: float | None
    correction_reuse_count: int


def compute_calibration_metrics(
    *,
    attributions: list[dict[str, Any]],
    known_evidence_ids: set[str],
    corrections: list[dict[str, Any]],
) -> CalibrationMetrics:
    """Compute calibration metrics honestly from persisted attributions and human corrections."""
    total = len(attributions)
    non_abstained = [a for a in attributions if not a.get("abstained", False)]
    abstained = [a for a in attributions if a.get("abstained", False)]

    confirmed_correct = sum(1 for a in non_abstained if a.get("confirmed_by_human", False))
    corrected_count = len(corrections)
    # Only measure precision when human confirmation/correction labels exist
    labeled_non_abstained = confirmed_correct + sum(1 for a in non_abstained if a.get("was_corrected", False))
    precision = (confirmed_correct / labeled_non_abstained) if labeled_non_abstained > 0 else None

    correct_abs = sum(1 for a in abstained if a.get("missing_evidence"))
    abstention_rate = (correct_abs / len(abstained)) if abstained else None

    total_refs = 0
    valid_refs = 0
    for a in attributions:
        for ref in a.get("evidence_refs", []):
            total_refs += 1
            if ref in known_evidence_ids:
                valid_refs += 1
    validity = (valid_refs / total_refs) if total_refs > 0 else None
    reuse_total = sum(int(c.get("reused_count", 0)) for c in corrections)

    return CalibrationMetrics(
        total_attributions=total,
        confirmed_correct=confirmed_correct,
        corrected_by_human=corrected_count,
        abstained_count=len(abstained),
        correct_abstentions=correct_abs,
        attribution_precision=round(precision, 4) if precision is not None else None,
        correct_abstention_rate=round(abstention_rate, 4) if abstention_rate is not None else None,
        evidence_path_validity=round(validity, 4) if validity is not None else None,
        correction_reuse_count=reuse_total,
    )


def find_reusable_corrections(
    *,
    service: str,
    candidate_objects: set[str],
    stored_corrections: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """Match stored operator corrections relevant to current incident services/objects."""
    matches: list[dict[str, Any]] = []
    for corr in stored_corrections:
        claimed = corr.get("corrected_claim") or {}
        obj_name = str(claimed.get("object_name", ""))
        target_svc = str(claimed.get("service", ""))
        if (obj_name and obj_name in candidate_objects) or (target_svc and target_svc == service):
            matches.append(
                {
                    "correction_id": str(corr.get("id", "")),
                    "object_name": obj_name,
                    "field": str(claimed.get("field", "")),
                    "reason": str(corr.get("reason", "")),
                }
            )
    return matches
