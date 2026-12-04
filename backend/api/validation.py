"""Strict 5-step API validation order contract & structured error helpers (Section 12 / 16)."""
from __future__ import annotations

from typing import Any

from fastapi.responses import JSONResponse

from backend.domain.models import DomainError


def error_response(status_code: int, code: str, message: str, detail: str = "") -> JSONResponse:
    return JSONResponse(
        status_code=status_code,
        content={"error": code, "message": message, "detail": detail},
    )


def not_implemented_response(endpoint: str, milestone: str = "Milestone 2") -> JSONResponse:
    return error_response(
        status_code=501,
        code="NOT_IMPLEMENTED",
        message=f"Endpoint '{endpoint}' is scaffolded and pending {milestone} implementation.",
        detail="See docs/API_CONTRACTS.md and docs/IMPLEMENTATION_ROADMAP.md.",
    )


def domain_error_to_response(exc: DomainError) -> JSONResponse:
    return error_response(exc.status_code, exc.code, exc.message, exc.detail)


def build_validation_pipeline_doc() -> list[str]:
    """Documented canonical validation order enforced by all mutating action endpoints."""
    return [
        "1. Field presence & type (400/422 VALIDATION_ERROR)",
        "2. Identifier resolution (404 NOT_FOUND; never substitute defaults)",
        "3. Idempotency check (200 replay with original outcome + action_replayed event)",
        "4. Authorization & approval (403 FORBIDDEN / 409 APPROVAL_REQUIRED or RECENT_HUMAN_CHANGE)",
        "5. State preconditions (409 INVALID_STATE_TRANSITION or VERIFICATION_REQUIRED)",
    ]
