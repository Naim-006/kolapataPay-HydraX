"""Custom FastAPI Authentication router (Argon2id, short-lived JWT, HttpOnly cookies, refresh rotation)."""
from __future__ import annotations

import hashlib
import hmac
import secrets
import smtplib
import uuid
from datetime import datetime, timezone
from email.message import EmailMessage
from typing import Any
from urllib.parse import urlencode

import httpx
from fastapi import APIRouter, Depends, Query, Request
from fastapi.responses import JSONResponse, RedirectResponse
from pydantic import BaseModel, Field
from sqlalchemy import select, update
from sqlalchemy.orm import Session

from backend.adapters.persistence.orm import (
    DomainEventRow,
    LoginAuditLogRow,
    RefreshTokenRow,
    RoleRow,
    UserRow,
)
from backend.adapters.persistence.store import PostgresAuditStore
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
from backend.domain.models import DomainEvent, Role

router = APIRouter(prefix="/auth", tags=["auth"])


class LoginRequest(BaseModel):
    email: str = Field(min_length=3, max_length=192)
    password: str = Field(min_length=1, max_length=256)
    role: str | None = None


class SignupRequest(BaseModel):
    email: str = Field(min_length=3, max_length=192)
    display_name: str = Field(min_length=2, max_length=128)
    password: str = Field(min_length=8, max_length=256)
    role: str | None = None
    roles: list[str] | None = None
    require_verification: bool = False


class VerifyEmailRequest(BaseModel):
    email: str = Field(min_length=3, max_length=192)
    code: str = Field(min_length=4, max_length=16)


class ResendVerificationRequest(BaseModel):
    email: str = Field(min_length=3, max_length=192)


class SwitchRoleRequest(BaseModel):
    role: str = Field(min_length=2, max_length=64)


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


def _smtp_configured(settings: Any) -> bool:
    return bool(
        str(getattr(settings, "smtp_host", "")).strip()
        and str(getattr(settings, "smtp_user", "")).strip()
        and str(getattr(settings, "smtp_password", "")).strip()
    )


def _send_verification_email(settings: Any, *, to_email: str, display_name: str, code: str) -> None:
    msg = EmailMessage()
    sender = str(getattr(settings, "smtp_from_email", "")).strip() or str(settings.smtp_user).strip()
    msg["Subject"] = "CHA-BAGAN OPS AI — Verify your email address"
    msg["From"] = sender
    msg["To"] = to_email
    msg.set_content(
        f"Hello {display_name},\n\n"
        f"Your CHA-BAGAN OPS AI verification code is: {code}\n\n"
        "Enter this 6-digit code on the sign-in page to activate your account.\n"
        "If you did not request this, you can safely ignore this email.\n"
    )
    port = int(getattr(settings, "smtp_port", 587))
    host = str(settings.smtp_host).strip()
    user = str(settings.smtp_user).strip()
    password = str(settings.smtp_password).strip()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=15) as smtp:
            smtp.login(user, password)
            smtp.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=15) as smtp:
            if bool(getattr(settings, "smtp_use_tls", True)):
                smtp.starttls()
            smtp.login(user, password)
            smtp.send_message(msg)


def _is_email_verified(session: Session, user_id: uuid.UUID) -> tuple[bool, str | None]:
    """Check user_verification event stream; users without verification events (seeded/legacy) default verified."""
    rows = session.scalars(
        select(DomainEventRow)
        .where(
            DomainEventRow.stream_type == "user_verification",
            DomainEventRow.stream_id == user_id,
        )
        .order_by(DomainEventRow.sequence_no.desc())
        .limit(1)
    ).all()
    if not rows:
        return True, None
    payload = rows[0].payload or {}
    return bool(payload.get("verified", False)), payload.get("code")


def _get_user_roles(session: Session, user_id: uuid.UUID, primary_role: Role) -> list[str]:
    rows = session.scalars(
        select(DomainEventRow)
        .where(
            DomainEventRow.stream_type == "user_roles",
            DomainEventRow.stream_id == user_id,
        )
        .order_by(DomainEventRow.sequence_no.desc())
        .limit(1)
    ).all()
    if rows and isinstance(rows[0].payload, dict):
        raw_roles = rows[0].payload.get("roles")
        if isinstance(raw_roles, list) and raw_roles:
            normalized = []
            for r in raw_roles:
                try:
                    val = normalize_role(str(r)).value
                    if val not in normalized:
                        normalized.append(val)
                except ValueError:
                    pass
            if primary_role.value not in normalized:
                normalized.insert(0, primary_role.value)
            if normalized:
                return normalized
    return [primary_role.value]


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
    assigned_roles = _get_user_roles(session, user.id, role_enum)
    session.commit()

    resp = JSONResponse(
        status_code=status_code,
        content={
            "user": {
                "id": str(user.id),
                "email": user.email,
                "display_name": user.display_name,
                "role": role_enum.value,
                "roles": assigned_roles,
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

    requested_roles = [r for r in (payload.roles or []) if r and r.strip()]
    if not requested_roles:
        requested_roles = [payload.role] if payload.role else [Role.SERVICE_OWNER.value]

    normalized_roles: list[Role] = []
    try:
        for r in requested_roles:
            norm = normalize_role(r)
            if norm not in normalized_roles:
                normalized_roles.append(norm)
    except ValueError as exc:
        return error_response(422, "INVALID_ROLE", str(exc))

    role_enum = normalized_roles[0]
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
    store = PostgresAuditStore(request.app.state.session_factory)
    store.append_event_in_session(
        session,
        DomainEvent(
            stream_type="user_roles",
            stream_id=user.id,
            event_type="user_roles_assigned",
            actor=email,
            actor_role=role_enum.value,
            payload={"roles": [r.value for r in normalized_roles]},
            occurred_at=now,
        ),
        emit_outbox=False,
    )
    if payload.require_verification:
        if not _smtp_configured(settings):
            session.rollback()
            return error_response(
                503,
                "EMAIL_DELIVERY_NOT_CONFIGURED",
                "Real email verification requires SMTP settings.",
                "Set SMTP_HOST, SMTP_USER, and SMTP_PASSWORD in .env and restart FastAPI.",
            )
        code = f"{secrets.randbelow(900000) + 100000}"
        try:
            _send_verification_email(
                settings,
                to_email=email,
                display_name=display_name,
                code=code,
            )
        except Exception as exc:
            session.rollback()
            return error_response(
                502,
                "EMAIL_SEND_FAILED",
                "Could not deliver verification email via SMTP.",
                str(exc),
            )
        store.append_event_in_session(
            session,
            DomainEvent(
                stream_type="user_verification",
                stream_id=user.id,
                event_type="email_verification_pending",
                actor=email,
                actor_role=role_enum.value,
                payload={"verified": False, "code": code},
                occurred_at=now,
            ),
            emit_outbox=False,
        )
        session.commit()
        return JSONResponse(
            status_code=201,
            content={
                "verification_required": True,
                "user": {
                    "id": str(user.id),
                    "email": user.email,
                    "display_name": user.display_name,
                    "role": role_enum.value,
                    "roles": [r.value for r in normalized_roles],
                },
                "message": f"Verification code sent to {user.email}. Check your inbox to activate portal access.",
            },
        )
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

    verified, _ = _is_email_verified(session, user.id)
    if not verified:
        return error_response(
            403,
            "EMAIL_NOT_VERIFIED",
            "Please verify your email address before signing in.",
            "Enter the 6-digit verification code or request a new code.",
        )

    role_row = session.get(RoleRow, user.role_id)
    if role_row is None:
        return error_response(500, "ROLE_MISSING", "Assigned role could not be resolved.")

    role_enum = normalize_role(role_row.name)
    if payload.role:
        try:
            requested = normalize_role(payload.role)
        except ValueError as exc:
            return error_response(422, "INVALID_ROLE", str(exc))
        allowed = _get_user_roles(session, user.id, role_enum)
        if requested.value not in allowed:
            return error_response(
                403,
                "ROLE_NOT_ASSIGNED",
                f"Your account does not have the '{requested.value}' role.",
            )
        if requested != role_enum:
            req_role_row = session.scalar(select(RoleRow).where(RoleRow.name == requested.value))
            if req_role_row is not None:
                user.role_id = req_role_row.id
                user.updated_at = now
                role_enum = requested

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
def me(
    user: AuthenticatedUser = Depends(get_current_user),
    session: Session = Depends(get_db),
) -> dict[str, Any]:
    return {
        "id": str(user.user_id),
        "email": user.email,
        "display_name": user.display_name,
        "role": user.role.value,
        "roles": _get_user_roles(session, user.user_id, user.role),
        "permissions": sorted(user.permissions),
    }


@router.post("/verify-email")
def verify_email(
    payload: VerifyEmailRequest,
    request: Request,
    session: Session = Depends(get_db),
) -> JSONResponse:
    settings = request.app.state.settings
    now = datetime.now(timezone.utc)
    ip, ua = _client_meta(request)
    email = payload.email.strip().lower()
    user = session.scalar(select(UserRow).where(UserRow.email == email))
    if user is None:
        return error_response(404, "USER_NOT_FOUND", "No account found for this email.")

    verified, expected_code = _is_email_verified(session, user.id)
    if not verified:
        if not expected_code or payload.code.strip() != str(expected_code):
            return error_response(400, "INVALID_VERIFICATION_CODE", "The verification code is incorrect.")
        role_row = session.get(RoleRow, user.role_id)
        role_enum = normalize_role(role_row.name) if role_row else Role.SERVICE_OWNER
        store = PostgresAuditStore(request.app.state.session_factory)
        store.append_event_in_session(
            session,
            DomainEvent(
                stream_type="user_verification",
                stream_id=user.id,
                event_type="email_verified",
                actor=email,
                actor_role=role_enum.value,
                payload={"verified": True},
                occurred_at=now,
            ),
            emit_outbox=False,
        )
    else:
        role_row = session.get(RoleRow, user.role_id)
        role_enum = normalize_role(role_row.name) if role_row else Role.SERVICE_OWNER

    return _issue_session_response(
        session=session,
        user=user,
        role_enum=role_enum,
        settings=settings,
        now=now,
        ip=ip,
        ua=ua,
        audit_event_type="email_verified_login",
        audit_detail=f"Verified email and signed in as {role_enum.value}",
        status_code=200,
    )


@router.post("/resend-verification")
def resend_verification(
    payload: ResendVerificationRequest,
    request: Request,
    session: Session = Depends(get_db),
) -> JSONResponse:
    settings = request.app.state.settings
    now = datetime.now(timezone.utc)
    email = payload.email.strip().lower()
    user = session.scalar(select(UserRow).where(UserRow.email == email))
    if user is None:
        return error_response(404, "USER_NOT_FOUND", "No account found for this email.")
    verified, _ = _is_email_verified(session, user.id)
    if verified:
        return JSONResponse(status_code=200, content={"already_verified": True, "message": "Email is already verified."})
    if not _smtp_configured(settings):
        return error_response(
            503,
            "EMAIL_DELIVERY_NOT_CONFIGURED",
            "Real email verification requires SMTP settings.",
            "Set SMTP_HOST, SMTP_USER, and SMTP_PASSWORD in .env and restart FastAPI.",
        )

    code = f"{secrets.randbelow(900000) + 100000}"
    try:
        _send_verification_email(
            settings,
            to_email=email,
            display_name=user.display_name,
            code=code,
        )
    except Exception as exc:
        return error_response(502, "EMAIL_SEND_FAILED", "Could not deliver verification email via SMTP.", str(exc))

    role_row = session.get(RoleRow, user.role_id)
    role_name = role_row.name if role_row else Role.SERVICE_OWNER.value
    store = PostgresAuditStore(request.app.state.session_factory)
    store.append_event_in_session(
        session,
        DomainEvent(
            stream_type="user_verification",
            stream_id=user.id,
            event_type="email_verification_resent",
            actor=email,
            actor_role=role_name,
            payload={"verified": False, "code": code},
            occurred_at=now,
        ),
        emit_outbox=False,
    )
    session.commit()
    return JSONResponse(
        status_code=200,
        content={"message": f"A new verification code was sent to {email}."},
    )


@router.post("/switch-role")
def switch_role(
    payload: SwitchRoleRequest,
    request: Request,
    current: AuthenticatedUser = Depends(get_current_user),
    session: Session = Depends(get_db),
) -> JSONResponse:
    settings = request.app.state.settings
    now = datetime.now(timezone.utc)
    ip, ua = _client_meta(request)

    try:
        target_role = normalize_role(payload.role)
    except ValueError as exc:
        return error_response(422, "INVALID_ROLE", str(exc))

    allowed_roles = _get_user_roles(session, current.user_id, current.role)
    if target_role.value not in allowed_roles:
        return error_response(
            403,
            "ROLE_NOT_ASSIGNED",
            f"Role '{target_role.value}' is not assigned to this account.",
        )

    role_row = session.scalar(select(RoleRow).where(RoleRow.name == target_role.value))
    user_row = session.get(UserRow, current.user_id)
    if role_row is None or user_row is None:
        return error_response(404, "NOT_FOUND", "User or role not found.")

    user_row.role_id = role_row.id
    user_row.updated_at = now
    session.flush()
    return _issue_session_response(
        session=session,
        user=user_row,
        role_enum=target_role,
        settings=settings,
        now=now,
        ip=ip,
        ua=ua,
        audit_event_type="role_switched",
        audit_detail=f"Switched active role to {target_role.value}",
        status_code=200,
    )


def _sign_oauth_state(role_name: str, secret: str) -> str:
    nonce = secrets.token_urlsafe(12)
    payload = f"{role_name}|{nonce}"
    sig = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    return f"{payload}|{sig}"


def _verify_oauth_state(state: str, secret: str) -> str | None:
    parts = state.split("|")
    if len(parts) != 3:
        return None
    role_name, nonce, sig = parts
    payload = f"{role_name}|{nonce}"
    expected = hmac.new(secret.encode("utf-8"), payload.encode("utf-8"), hashlib.sha256).hexdigest()[:24]
    if not hmac.compare_digest(sig, expected):
        return None
    return role_name


@router.get("/google/status")
def google_oauth_status(request: Request) -> dict[str, Any]:
    settings = request.app.state.settings
    configured = bool(settings.google_client_id.strip() and settings.google_client_secret.strip())
    return {
        "configured": configured,
        "redirect_uri": settings.google_redirect_uri,
    }


@router.get("/google/login")
def google_oauth_login(
    request: Request,
    role: str | None = Query(default=None),
) -> Any:
    settings = request.app.state.settings
    if not settings.google_client_id.strip() or not settings.google_client_secret.strip():
        return error_response(
            503,
            "GOOGLE_OAUTH_NOT_CONFIGURED",
            "Google Sign-In is not configured yet.",
            "Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env and restart FastAPI.",
        )

    try:
        role_enum = normalize_role(role) if role else Role.SERVICE_OWNER
    except ValueError as exc:
        return error_response(422, "INVALID_ROLE", str(exc))

    state = _sign_oauth_state(role_enum.value, settings.jwt_secret_key)
    params = urlencode(
        {
            "client_id": settings.google_client_id.strip(),
            "redirect_uri": settings.google_redirect_uri,
            "response_type": "code",
            "scope": "openid email profile",
            "access_type": "offline",
            "prompt": "select_account",
            "state": state,
        }
    )
    return RedirectResponse(url=f"https://accounts.google.com/o/oauth2/v2/auth?{params}", status_code=302)


@router.get("/google/callback")
def google_oauth_callback(
    request: Request,
    code: str | None = Query(default=None),
    state: str | None = Query(default=None),
    error: str | None = Query(default=None),
    session: Session = Depends(get_db),
) -> Any:
    settings = request.app.state.settings
    frontend_login = f"{settings.frontend_url.rstrip('/')}/login"

    if error or not code or not state:
        return RedirectResponse(url=f"{frontend_login}?oauth_error={error or 'missing_code'}", status_code=302)

    role_name = _verify_oauth_state(state, settings.jwt_secret_key)
    if role_name is None:
        return RedirectResponse(url=f"{frontend_login}?oauth_error=invalid_state", status_code=302)

    if not settings.google_client_id.strip() or not settings.google_client_secret.strip():
        return RedirectResponse(url=f"{frontend_login}?oauth_error=not_configured", status_code=302)

    try:
        token_resp = httpx.post(
            "https://oauth2.googleapis.com/token",
            data={
                "code": code,
                "client_id": settings.google_client_id.strip(),
                "client_secret": settings.google_client_secret.strip(),
                "redirect_uri": settings.google_redirect_uri,
                "grant_type": "authorization_code",
            },
            timeout=15,
        )
        token_resp.raise_for_status()
        access_tok = token_resp.json().get("access_token")
        if not access_tok:
            return RedirectResponse(url=f"{frontend_login}?oauth_error=token_exchange_failed", status_code=302)

        info_resp = httpx.get(
            "https://openidconnect.googleapis.com/v1/userinfo",
            headers={"Authorization": f"Bearer {access_tok}"},
            timeout=15,
        )
        info_resp.raise_for_status()
        profile = info_resp.json()
    except Exception:
        return RedirectResponse(url=f"{frontend_login}?oauth_error=google_api_error", status_code=302)

    email = str(profile.get("email") or "").strip().lower()
    if not email or not profile.get("email_verified", False):
        return RedirectResponse(url=f"{frontend_login}?oauth_error=email_unverified", status_code=302)

    display_name = str(profile.get("name") or email.split("@")[0]).strip()[:128]
    now = datetime.now(timezone.utc)
    ip, ua = _client_meta(request)

    user = session.scalar(select(UserRow).where(UserRow.email == email))
    role_enum = normalize_role(role_name)
    role_row = session.scalar(select(RoleRow).where(RoleRow.name == role_enum.value))
    if role_row is None:
        return RedirectResponse(url=f"{frontend_login}?oauth_error=roles_not_seeded", status_code=302)

    store = PostgresAuditStore(request.app.state.session_factory)
    if user is None:
        user = UserRow(
            email=email,
            display_name=display_name,
            password_hash=hash_password(secrets.token_urlsafe(32)),
            role_id=role_row.id,
            is_active=True,
            created_at=now,
            updated_at=now,
        )
        session.add(user)
        session.flush()
        store.append_event_in_session(
            session,
            DomainEvent(
                stream_type="user_roles",
                stream_id=user.id,
                event_type="user_roles_assigned",
                actor=email,
                actor_role=role_enum.value,
                payload={"roles": [role_enum.value]},
                occurred_at=now,
            ),
            emit_outbox=False,
        )
    else:
        existing_roles = _get_user_roles(session, user.id, role_enum)
        if role_enum.value not in existing_roles:
            existing_roles.append(role_enum.value)
            store.append_event_in_session(
                session,
                DomainEvent(
                    stream_type="user_roles",
                    stream_id=user.id,
                    event_type="user_roles_assigned",
                    actor=email,
                    actor_role=role_enum.value,
                    payload={"roles": existing_roles},
                    occurred_at=now,
                ),
                emit_outbox=False,
            )
        user.role_id = role_row.id
        user.updated_at = now
        session.flush()

    resp = RedirectResponse(url=f"{frontend_login}?oauth=success", status_code=302)
    session_resp = _issue_session_response(
        session=session,
        user=user,
        role_enum=role_enum,
        settings=settings,
        now=now,
        ip=ip,
        ua=ua,
        audit_event_type="google_oauth_success",
        audit_detail=f"Signed in via Google OAuth as {role_enum.value}",
        status_code=302,
    )
    for cookie_header in session_resp.headers.getlist("set-cookie"):
        resp.headers.append("set-cookie", cookie_header)
    return resp
