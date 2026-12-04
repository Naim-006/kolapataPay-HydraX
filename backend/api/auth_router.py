"""Authentication API router skeleton (/auth/login, /auth/refresh, /auth/logout, /auth/me)."""
from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from backend.api.validation import not_implemented_response

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=192)
    password: str = Field(min_length=1, max_length=256)


@router.post("/login")
def login(_payload: LoginRequest) -> JSONResponse:
    return not_implemented_response("POST /auth/login", milestone="Milestone 2")


@router.post("/refresh")
def refresh() -> JSONResponse:
    return not_implemented_response("POST /auth/refresh", milestone="Milestone 2")


@router.post("/logout")
def logout() -> JSONResponse:
    return not_implemented_response("POST /auth/logout", milestone="Milestone 2")


@router.get("/me")
def me() -> JSONResponse:
    return not_implemented_response("GET /auth/me", milestone="Milestone 2")
