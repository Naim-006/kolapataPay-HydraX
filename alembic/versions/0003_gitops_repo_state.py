"""Add persistent simulated GitOps repository state table (infra/mesh).

Revision ID: 0003_gitops_repo_state
Revises: 0002_auth_rbac
Create Date: 2026-12-05
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0003_gitops_repo_state"
down_revision = "0002_auth_rbac"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "gitops_config_states",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("repo_path", sa.String(256), unique=True, nullable=False),
        sa.Column("object_kind", sa.String(64), nullable=False),
        sa.Column("object_name", sa.String(128), nullable=False),
        sa.Column("config_data", postgresql.JSONB(), nullable=False),
        sa.Column("config_yaml", sa.Text(), nullable=False),
        sa.Column("last_commit_sha", sa.String(64), nullable=False),
        sa.Column("last_pr_ref", sa.String(64), nullable=True),
        sa.Column("updated_by", sa.String(128), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_gitops_object", "gitops_config_states", ["object_kind", "object_name"])


def downgrade() -> None:
    op.drop_index("ix_gitops_object", table_name="gitops_config_states")
    op.drop_table("gitops_config_states")
