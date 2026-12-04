"""Role-Based Access Control (RBAC) permission matrix for the four Kolapata Pay demo roles."""
from __future__ import annotations

from backend.domain.models import ForbiddenDomainError, Role

PERMISSION_MATRIX: dict[Role, frozenset[str]] = {
    Role.SRE_ON_CALL: frozenset(
        {
            "incidents:read",
            "scenarios:run",
            "slo:recompute",
            "attribution:confirm_or_correct",
            "plans:propose",
            "actions:approve_standard",
            "actions:execute",
            "agent:run",
            "agent:kill_switch",
            "incidents:verify_and_close",
            "learning:pir_generate",
            "platform:health_read",
        }
    ),
    Role.PLATFORM_ENGINEER: frozenset(
        {
            "incidents:read",
            "scenarios:run",
            "slo:configure",
            "slo:recompute",
            "attribution:confirm_or_correct",
            "plans:propose",
            "actions:approve_standard",
            "actions:approve_gitops",
            "actions:execute",
            "agent:run",
            "agent:autonomy_manage",
            "agent:kill_switch",
            "learning:pir_generate",
            "platform:health_read",
        }
    ),
    Role.SERVICE_OWNER: frozenset(
        {
            "incidents:read",
            "attribution:confirm_or_correct",
            "learning:pir_generate",
            "platform:health_read",
        }
    ),
    Role.ENGINEERING_MANAGER: frozenset(
        {
            "incidents:read",
            "attribution:confirm_or_correct",
            "actions:approve_standard",
            "actions:approve_gitops",
            "actions:approve_sev1_or_override",
            "actions:execute",
            "agent:autonomy_manage",
            "agent:kill_switch",
            "incidents:verify_and_close",
            "learning:pir_generate",
            "platform:health_read",
        }
    ),
}


def normalize_role(value: str | Role) -> Role:
    """Resolve canonical role names and frontend display aliases cleanly."""
    if isinstance(value, Role):
        return value
    aliases = {
        "SRE On-Call": Role.SRE_ON_CALL,
        "Platform Engineer": Role.PLATFORM_ENGINEER,
        "Platform Engineer (Mesh/GitOps)": Role.PLATFORM_ENGINEER,
        "Service Owner": Role.SERVICE_OWNER,
        "Eng Manager": Role.ENGINEERING_MANAGER,
        "Engineering Manager": Role.ENGINEERING_MANAGER,
    }
    if value in aliases:
        return aliases[value]
    raise ForbiddenDomainError(f"Unknown role '{value}'.", "Provide a valid RBAC role.")


def has_permission(role: Role, permission: str) -> bool:
    return permission in PERMISSION_MATRIX.get(role, frozenset())


def require_permission(role: Role, permission: str) -> None:
    if not has_permission(role, permission):
        allowed_roles = [r.value for r, perms in PERMISSION_MATRIX.items() if permission in perms]
        raise ForbiddenDomainError(
            f"Role '{role.value}' lacks permission '{permission}'.",
            f"Permitted roles: {', '.join(allowed_roles)}.",
        )
