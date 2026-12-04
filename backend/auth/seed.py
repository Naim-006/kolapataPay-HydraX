"""Idempotent seeding for RBAC roles, permissions, 4 demo users, and SLO definitions."""
from __future__ import annotations

import os
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.adapters.persistence.database import create_session_factory
from backend.adapters.persistence.orm import (
    PermissionRow,
    RolePermissionRow,
    RoleRow,
    SloDefinitionRow,
    UserRow,
)
from backend.auth.rbac import PERMISSION_MATRIX
from backend.auth.security import hash_password
from backend.config import get_settings, load_yaml_config
from backend.domain.models import Role

DEMO_ACCOUNTS: tuple[tuple[str, str, Role, str], ...] = (
    ("sre@kolapatapay.demo", "Amina Rahman (SRE)", Role.SRE_ON_CALL, "ChaBagan!SRE2026"),
    ("platform@kolapatapay.demo", "Tariq Mahmud (Platform)", Role.PLATFORM_ENGINEER, "ChaBagan!Plat2026"),
    ("owner@kolapatapay.demo", "Nadia Karim (Service Owner)", Role.SERVICE_OWNER, "ChaBagan!Owner2026"),
    ("manager@kolapatapay.demo", "Faisal Chowdhury (Eng Mgr)", Role.ENGINEERING_MANAGER, "ChaBagan!Mgr2026"),
)


def seed_rbac_and_users(session: Session) -> dict[str, int]:
    """Idempotently create roles, permissions, mappings, and the 4 demo accounts."""
    now = datetime.now(timezone.utc)
    perm_map: dict[str, PermissionRow] = {}
    all_perms = sorted({perm for perms in PERMISSION_MATRIX.values() for perm in perms})
    for code in all_perms:
        perm_row = session.scalar(select(PermissionRow).where(PermissionRow.code == code))
        if perm_row is None:
            perm_row = PermissionRow(code=code, description=f"Permission {code}")
            session.add(perm_row)
            session.flush()
        perm_map[code] = perm_row

    role_map: dict[Role, RoleRow] = {}
    for role_enum, perms in PERMISSION_MATRIX.items():
        role_row = session.scalar(select(RoleRow).where(RoleRow.name == role_enum.value))
        if role_row is None:
            role_row = RoleRow(name=role_enum.value, description=f"Seeded role {role_enum.value}", created_at=now)
            session.add(role_row)
            session.flush()
        role_map[role_enum] = role_row

        for perm_code in sorted(perms):
            perm_row = perm_map[perm_code]
            existing_link = session.scalar(
                select(RolePermissionRow).where(
                    RolePermissionRow.role_id == role_row.id,
                    RolePermissionRow.permission_id == perm_row.id,
                )
            )
            if existing_link is None:
                session.add(RolePermissionRow(role_id=role_row.id, permission_id=perm_row.id))

    created_users = 0
    override_pw = os.environ.get("DEMO_SEED_PASSWORD")
    for email, display_name, role_enum, dev_default_pw in DEMO_ACCOUNTS:
        existing_user = session.scalar(select(UserRow).where(UserRow.email == email))
        if existing_user is None:
            pw = override_pw or dev_default_pw
            session.add(
                UserRow(
                    email=email,
                    display_name=display_name,
                    password_hash=hash_password(pw),
                    role_id=role_map[role_enum].id,
                    is_active=True,
                    created_at=now,
                    updated_at=now,
                )
            )
            created_users += 1

    return {"roles": len(role_map), "permissions": len(perm_map), "users_created": created_users}


def seed_slo_definitions(session: Session, slo_config: dict) -> int:
    """Idempotently seed service SLO definitions from config/slo.yaml."""
    now = datetime.now(timezone.utc)
    exclusions = slo_config.get("exclusions", [])
    burn_tiers = slo_config.get("burn_rate_ladder", [])
    created_or_updated = 0
    for svc_name, meta in slo_config.get("services", {}).items():
        row = session.scalar(select(SloDefinitionRow).where(SloDefinitionRow.service == svc_name))
        if row is None:
            row = SloDefinitionRow(
                service=svc_name,
                measured_at=str(meta.get("measured_at", "gateway-edge")),
                objective=float(meta.get("objective", 0.999)),
                window_days=int(meta.get("window_days", 30)),
                budgeting_method=str(meta.get("budgeting_method", "occurrences")),
                exclusions_config=list(exclusions),
                burn_tiers=list(burn_tiers),
                updated_at=now,
            )
            session.add(row)
            created_or_updated += 1
    return created_or_updated


def seed_all() -> dict[str, int]:
    settings = get_settings()
    slo_cfg = load_yaml_config(settings.slo_config_path)
    session_factory = create_session_factory(settings.database_url)
    with session_factory() as session:
        with session.begin():
            rbac_stats = seed_rbac_and_users(session)
            slo_count = seed_slo_definitions(session, slo_cfg)
    return {**rbac_stats, "slo_definitions_created": slo_count}


if __name__ == "__main__":
    summary = seed_all()
    print(f"Seed complete: {summary}")
