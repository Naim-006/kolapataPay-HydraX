"""Security primitives contract for Argon2id hashing, short-lived JWTs, and refresh-token rotation."""
from __future__ import annotations

import hashlib
import secrets
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone


@dataclass(frozen=True)
class TokenPairSpec:
    access_cookie_name: str = "chabagan_access"
    refresh_cookie_name: str = "chabagan_refresh"
    access_ttl_minutes: int = 15
    refresh_ttl_days: int = 7


def hash_refresh_token(raw_token: str) -> str:
    """Hash opaque refresh token using SHA-256 before persistence."""
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def refresh_expiry(ttl_days: int = 7) -> datetime:
    return datetime.now(timezone.utc) + timedelta(days=ttl_days)
