"""Argon2id password hashing, short-lived JWT access tokens, and refresh-token rotation helpers."""
from __future__ import annotations

import hashlib
import secrets
import uuid
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError

_HASHER = PasswordHasher()


@dataclass(frozen=True)
class TokenPairSpec:
    access_cookie_name: str = "chabagan_access"
    refresh_cookie_name: str = "chabagan_refresh"
    access_ttl_minutes: int = 15
    refresh_ttl_days: int = 7


def hash_password(plain_password: str) -> str:
    """Hash plaintext password using memory-hard Argon2id."""
    return _HASHER.hash(plain_password)


def verify_password(plain_password: str, password_hash: str) -> bool:
    """Verify plaintext password against Argon2id digest."""
    try:
        return _HASHER.verify(password_hash, plain_password)
    except VerifyMismatchError:
        return False
    except Exception:
        return False


def create_access_token(
    *,
    user_id: uuid.UUID,
    email: str,
    role: str,
    secret_key: str,
    ttl_minutes: int = 15,
) -> str:
    """Create short-lived HS256 JWT access token."""
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": str(user_id),
        "email": email,
        "role": role,
        "jti": str(uuid.uuid4()),
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=ttl_minutes)).timestamp()),
    }
    return jwt.encode(payload, secret_key, algorithm="HS256")


def decode_access_token(token: str, secret_key: str) -> dict[str, Any]:
    """Decode and validate HS256 JWT access token."""
    return jwt.decode(token, secret_key, algorithms=["HS256"])


def hash_refresh_token(raw_token: str) -> str:
    """Hash opaque refresh token using SHA-256 before persistence."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def refresh_expiry(ttl_days: int = 7) -> datetime:
    return datetime.now(timezone.utc) + timedelta(days=ttl_days)
