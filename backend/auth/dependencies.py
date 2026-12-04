"""FastAPI authentication & RBAC enforcement dependencies."""
from __future__ import annotations

import uuid
from dataclasses import dataclass

import jwt
from fastapi import Depends, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.adapters.persistence.orm import RoleRow, UserRow
from backend.auth.rbac import PERMISSION_MATRIX, normalize_role, require_permission
from backend.auth.security import TokenPairSpec, decode_access_token
from backend.domain.models import DomainError, Role

COOKIE_SPEC = TokenPairSpec()


class UnauthorizedDomainError(DomainError):
    def __init__(self, message: str = "Authentication required.", detail: str = "") -> None:
        super().__init__("UNAUTHORIZED", message, detail, status_code=401)


@dataclass(frozen=True)
class AuthenticatedUser:
    user_id: uuid.UUID
    email: str
    display_name: str
    role: Role
    permissions: frozenset[str]


def _extract_bearer_or_cookie_token(request: Request) -> str | None:
    cookie_token = request.cookies.get(COOKIE_SPEC.access_cookie_name)
    if cookie_token:
        return cookie_token
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip() or None
    return None


def get_db(request: Request):
    session_factory = request.app.state.session_factory
    session: Session = session_factory()
    try:
        yield session
    finally:
        session.close()


def get_current_user(request: Request, session: Session = Depends(get_db)) -> AuthenticatedUser:
    """Resolve and verify JWT from HttpOnly cookie or Bearer header against PostgreSQL."""
    token = _extract_bearer_or_cookie_token(request)
    if not token:
        raise UnauthorizedDomainError(
            "Missing authentication credentials.",
            "Sign in at POST /auth/login or supply a valid Bearer token.",
        )

    settings = request.app.state.settings
    try:
        claims = decode_access_token(token, settings.jwt_secret_key)
        user_id = uuid.UUID(str(claims["sub"]))
    except (jwt.PyJWTError, KeyError, ValueError) as exc:
        raise UnauthorizedDomainError("Invalid or expired access token.", str(exc)) from exc

    user_row = session.get(UserRow, user_id)
    if user_row is None or not user_row.is_active:
        raise UnauthorizedDomainError("User account is inactive or missing.")

    role_row = session.get(RoleRow, user_row.role_id)
    if role_row is None:
        raise UnauthorizedDomainError("Assigned RBAC role is missing.")

    role_enum = normalize_role(role_row.name)
    perms = PERMISSION_MATRIX.get(role_enum, frozenset())
    return AuthenticatedUser(
        user_id=user_row.id,
        email=user_row.email,
        display_name=user_row.display_name,
        role=role_enum,
        permissions=perms,
    )


def require_perm(permission: str):
    """Return a FastAPI dependency enforcing backend RBAC permission."""

    def _dependency(user: AuthenticatedUser = Depends(get_current_user)) -> AuthenticatedUser:
        require_permission(user.role, permission)
        return user

    return _dependency
