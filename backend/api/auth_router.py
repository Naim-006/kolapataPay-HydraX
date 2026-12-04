"""Custom FastAPI Authentication router (Argon2id, short-lived JWT, HttpOnly cookies, refresh rotation)."""
from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from backend.adapters.persistence.orm import (
    LoginAuditLogRow,
    RefreshTokenRow,
    RoleRow,
    UserRow,
)
from backend.api.validation import error_response
from backend.auth.dependencies import COOKIE_SPEC, AuthenticatedUser, get_current_user, get_db
from backend.auth.rbac import PERMISSION_MATRIX, normalize_role
from backend.auth.security import (
    create_access_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    refresh_expiry,
    verify_password,
)
from backend.domain.models import Role

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=192)
    password: str = Field(min_length=1, max_length=256)


class SignupRequest(BaseModel):
    email: str = Field(min_length=3, max_length=192)
    display_name: str = Field(min_length=2, max_length=128)
    password: str = Field(min_length=8, max_length=256)
    role: str | None = None


class RefreshRequest(BaseModel):
    refresh_token: str | None = None


def _client_meta(request: Request) -> tuple[str | None, str | None]:
    ip = request.client.host if request.client else None
    ua = request.headers.get("user-agent", "")[:256] or None
    return ip, ua


def _set_auth_cookies(
    response: JSONResponse,
    *,
    access_token: str,
    refresh_token: str,
    secure: bool,
    access_ttl_minutes: int,
    refresh_ttl_days: int,
) -> None:
    response.set_cookie(
        key=COOKIE_SPEC.access_cookie_name,
        value=access_token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=access_ttl_minutes * 60,
        path="/",
    )
    response.set_cookie(
        key=COOKIE_SPEC.refresh_cookie_name,
        value=refresh_token,
        httponly=True,
        secure=secure,
        samesite="lax",
        max_age=refresh_ttl_days * 86400,
        path="/",
    )


def _clear_auth_cookies(response: JSONResponse) -> None:
    response.delete_cookie(COOKIE_SPEC.access_cookie_name, path="/")
    response.delete_cookie(COOKIE_SPEC.refresh_cookie_name, path="/")


def _issue_session_response(
    *,
    session: Session,
    user: UserRow,
    role_enum: Role,
    settings: Any,
    now: datetime,
    ip: str | None,
    ua: str | None,
    audit_event_type: str,
    audit_detail: str,
    status_code: int = 200,
) -> JSONResponse:
    perms = sorted(PERMISSION_MATRIX.get(role_enum, frozenset()))
    access_token = create_access_token(
        user_id=user.id,
        email=user.email,
        role=role_enum.value,
        secret_key=settings.jwt_secret_key,
        ttl_minutes=settings.jwt_access_ttl_minutes,
    )
    raw_refresh = generate_refresh_token()
    family_id = uuid.uuid4()
    session.add(
        RefreshTokenRow(
            user_id=user.id,
            token_family_id=family_id,
            token_hash=hash_refresh_token(raw_refresh),
            expires_at=refresh_expiry(settings.refresh_token_ttl_days),
            created_at=now,
        )
    )
    session.add(
        LoginAuditLogRow(
            user_id=user.id,
            email=user.email,
            event_type=audit_event_type,
            ip_address=ip,
            user_agent=ua,
            detail=audit_detail,
            occurred_at=now,
        )
    )
    session.commit()

    resp = JSONResponse(
        status_code=status_code,
        content={
            "user": {
                "id": str(user.id),
                "email": user.email,
                "display_name": user.display_name,
                "role": role_enum.value,
                "permissions": perms,
            },
            "token_type": "bearer",
            "expires_in": settings.jwt_access_ttl_minutes * 60,
        },
    )
    _set_auth_cookies(
        resp,
        access_token=access_token,
        refresh_token=raw_refresh,
        secure=settings.cookie_secure,
        access_ttl_minutes=settings.jwt_access_ttl_minutes,
        refresh_ttl_days=settings.refresh_token_ttl_days,
    )
    return resp


@router.post("/signup", status_code=201)
def signup(payload: SignupRequest, request: Request, session: Session = Depends(get_db)) -> JSONResponse:
    settings = request.app.state.settings
    now = datetime.now(timezone.utc)
    email = payload.email.strip().lower()
    display_name = payload.display_name.strip()
    ip, ua = _client_meta(request)

    if "@" not in email or "." not in email.split("@")[-1]:
        return error_response(422, "VALIDATION_ERROR", "Please provide a valid email address.")

    existing = session.scalar(select(UserRow).where(UserRow.email == email))
    if existing is not None:
        return error_response(409, "EMAIL_ALREADY_REGISTERED", "An account with this email already exists.")

    try:
        role_enum = normalize_role(payload.role) if payload.role else Role.SERVICE_OWNER
    except ValueError as exc:
        return error_response(422, "INVALID_ROLE", str(exc))

    role_row = session.scalar(select(RoleRow).where(RoleRow.name == role_enum.value))
    if role_row is None:
        return error_response(503, "ROLES_NOT_SEEDED", "RBAC roles are not initialized yet.")

    user = UserRow(
        email=email,
        display_name=display_name,
        password_hash=hash_password(payload.password),
        role_id=role_row.id,
        is_active=True,
        created_at=now,
        updated_at=now,
    )
    session.add(user)
    session.flush()
    return _issue_session_response(
        session=session,
        user=user,
        role_enum=role_enum,
        settings=settings,
        now=now,
        ip=ip,
        ua=ua,
        audit_event_type="signup_success",
        audit_detail=f"Registered account as {role_enum.value}",
        status_code=201,
    )


@router.post("/login")
def login(payload: LoginRequest, request: Request, session: Session = Depends(get_db)) -> JSONResponse:
    settings = request.app.state.settings
    now = datetime.now(timezone.utc)
    email = payload.email.strip().lower()
    ip, ua = _client_meta(request)

    user = session.scalar(select(UserRow).where(UserRow.email == email))
    if user is None or not user.is_active or not verify_password(payload.password, user.password_hash):
        session.add(
            LoginAuditLogRow(
                user_id=user.id if user else None,
                email=email,
                event_type="login_failed",
                ip_address=ip,
                user_agent=ua,
                detail="Invalid email/password or inactive account",
                occurred_at=now,
            )
        )
        session.commit()
        return error_response(401, "INVALID_CREDENTIALS", "Invalid email or password.")

    role_row = session.get(RoleRow, user.role_id)
    if role_row is None:
        return error_response(500, "ROLE_MISSING", "Assigned role could not be resolved.")

    role_enum = normalize_role(role_row.name)
    return _issue_session_response(
        session=session,
        user=user,
        role_enum=role_enum,
        settings=settings,
        now=now,
        ip=ip,
        ua=ua,
        audit_event_type="login_success",
        audit_detail=f"Signed in as {role_enum.value}",
        status_code=200,
    )


@router.post("/refresh")
def refresh(
    request: Request,
    payload: RefreshRequest | None = None,
    session: Session = Depends(get_db),
) -> JSONResponse:
    settings = request.app.state.settings
    now = datetime.now(timezone.utc)
    ip, ua = _client_meta(request)

    raw_token = (
        payload.refresh_token
        if payload and payload.refresh_token
        else request.cookies.get(COOKIE_SPEC.refresh_cookie_name)
    )
    if not raw_token:
        return error_response(401, "REFRESH_TOKEN_MISSING", "No refresh token was provided.")

    token_row = session.scalar(
        select(RefreshTokenRow).where(RefreshTokenRow.token_hash == hash_refresh_token(raw_token))
    )
    if token_row is None:
        return error_response(401, "INVALID_REFRESH_TOKEN", "Refresh token is unrecognized.")

    user = session.get(UserRow, token_row.user_id)
    email = user.email if user else "unknown"

    if token_row.revoked_at is not None:
        session.execute(
            update(RefreshTokenRow)
            .where(
                RefreshTokenRow.token_family_id == token_row.token_family_id,
                RefreshTokenRow.revoked_at.is_(None),
            )
            .values(revoked_at=now)
        )
        session.add(
            LoginAuditLogRow(
                user_id=token_row.user_id,
                email=email,
                event_type="refresh_reuse_detected",
                ip_address=ip,
                user_agent=ua,
                detail=f"Revoked token family {token_row.token_family_id} after reuse attempt",
                occurred_at=now,
            )
        )
        session.commit()
        resp = error_response(
            401,
            "TOKEN_REUSE_DETECTED",
            "Refresh token reuse detected; session family revoked.",
            "Sign in again at POST /auth/login.",
        )
        _clear_auth_cookies(resp)
        return resp

    if token_row.expires_at <= now or user is None or not user.is_active:
        token_row.revoked_at = now
        session.add(
            LoginAuditLogRow(
                user_id=token_row.user_id,
                email=email,
                event_type="refresh_expired",
                ip_address=ip,
                user_agent=ua,
                detail="Refresh token expired or user inactive",
                occurred_at=now,
            )
        )
        session.commit()
        resp = error_response(401, "REFRESH_EXPIRED", "Refresh token expired or user inactive.")
        _clear_auth_cookies(resp)
        return resp

    role_row = session.get(RoleRow, user.role_id)
    role_enum = normalize_role(role_row.name) if role_row else normalize_role("SRE On-Call")
    new_raw_refresh = generate_refresh_token()
    new_row = RefreshTokenRow(
        user_id=user.id,
        token_family_id=token_row.token_family_id,
        token_hash=hash_refresh_token(new_raw_refresh),
        expires_at=refresh_expiry(settings.refresh_token_ttl_days),
        created_at=now,
    )
    session.add(new_row)
    session.flush()
    token_row.revoked_at = now
    token_row.replaced_by_id = new_row.id
    session.add(
        LoginAuditLogRow(
            user_id=user.id,
            email=user.email,
            event_type="refresh_rotated",
            ip_address=ip,
            user_agent=ua,
            detail="Rotated refresh token and issued fresh access JWT",
            occurred_at=now,
        )
    )
    session.commit()

    access_token = create_access_token(
        user_id=user.id,
        email=user.email,
        role=role_enum.value,
        secret_key=settings.jwt_secret_key,
        ttl_minutes=settings.jwt_access_ttl_minutes,
    )
    resp = JSONResponse(
        status_code=200,
        content={
            "status": "refreshed",
            "expires_in": settings.jwt_access_ttl_minutes * 60,
        },
    )
    _set_auth_cookies(
        resp,
        access_token=access_token,
        refresh_token=new_raw_refresh,
        secure=settings.cookie_secure,
        access_ttl_minutes=settings.jwt_access_ttl_minutes,
        refresh_ttl_days=settings.refresh_token_ttl_days,
    )
    return resp


@router.post("/logout")
def logout(request: Request, session: Session = Depends(get_db)) -> JSONResponse:
    now = datetime.now(timezone.utc)
    ip, ua = _client_meta(request)
    raw_token = request.cookies.get(COOKIE_SPEC.refresh_cookie_name)
    if raw_token:
        token_row = session.scalar(
            select(RefreshTokenRow).where(RefreshTokenRow.token_hash == hash_refresh_token(raw_token))
        )
        if token_row:
            user = session.get(UserRow, token_row.user_id)
            session.execute(
                update(RefreshTokenRow)
                .where(
                    RefreshTokenRow.token_family_id == token_row.token_family_id,
                    RefreshTokenRow.revoked_at.is_(None),
                )
                .values(revoked_at=now)
            )
            session.add(
                LoginAuditLogRow(
                    user_id=token_row.user_id,
                    email=user.email if user else "unknown",
                    event_type="logout",
                    ip_address=ip,
                    user_agent=ua,
                    detail="User logged out; refresh token family revoked",
                    occurred_at=now,
                )
            )
            session.commit()

    resp = JSONResponse(status_code=200, content={"status": "logged_out"})
    _clear_auth_cookies(resp)
    return resp


@router.get("/me")
def me(user: AuthenticatedUser = Depends(get_current_user)) -> dict[str, Any]:
    return {
        "id": str(user.user_id),
        "email": user.email,
        "display_name": user.display_name,
        "role": user.role.value,
        "permissions": sorted(user.permissions),
    }
