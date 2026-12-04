"""Scenario replay router triggering the 8-stage pipeline from fixture bundles."""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from pydantic import BaseModel

from backend.api.deps import get_incident_service
from backend.application.service import IncidentCommandService
from backend.auth.dependencies import AuthenticatedUser, require_perm

router = APIRouter(prefix="/scenarios", tags=["scenarios"])


class RunScenarioRequest(BaseModel):
    variant: str | None = None
    corrected: bool = True


@router.post("/{scenario_id}/run")
def run_scenario(
    scenario_id: str,
    payload: RunScenarioRequest | None = None,
    svc: IncidentCommandService = Depends(get_incident_service),
    user: AuthenticatedUser = Depends(require_perm("scenarios:run")),
) -> dict[str, Any]:
    req = payload or RunScenarioRequest()
    return svc.trigger_scenario(
        scenario_id,
        variant=req.variant,
        corrected=req.corrected,
        actor=user.email,
        actor_role=user.role.value,
    )
