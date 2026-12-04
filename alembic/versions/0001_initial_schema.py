"""Initial 11-group Event-Sourced + CQRS schema.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-04
"""
from __future__ import annotations

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "domain_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("stream_type", sa.String(64), nullable=False),
        sa.Column("stream_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("sequence_no", sa.Integer(), nullable=False),
        sa.Column("event_type", sa.String(128), nullable=False),
        sa.Column("actor", sa.String(128), nullable=False),
        sa.Column("actor_role", sa.String(64), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("occurred_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.UniqueConstraint("stream_type", "stream_id", "sequence_no", name="uq_domain_events_stream_seq"),
    )
    op.create_index("ix_domain_events_stream", "domain_events", ["stream_type", "stream_id"])

    op.create_table(
        "incidents",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_key", sa.String(64), unique=True, nullable=False),
        sa.Column("scenario_ref", sa.String(64), nullable=True),
        sa.Column("title", sa.String(256), nullable=False),
        sa.Column("service", sa.String(128), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("review_status", sa.String(32), nullable=False),
        sa.Column("severity", sa.String(32), nullable=False),
        sa.Column("autonomy_level", sa.String(8), nullable=False),
        sa.Column("cause_removed", sa.Boolean(), nullable=False),
        sa.Column("symptom_resolved", sa.Boolean(), nullable=False),
        sa.Column("budget_consumed_pct", sa.Float(), nullable=True),
        sa.Column("blast_radius", postgresql.JSONB(), nullable=False),
        sa.Column("opened_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("closed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_incidents_status_severity", "incidents", ["status", "severity"])
    op.create_index("ix_incidents_service", "incidents", ["service"])

    op.create_table(
        "slo_definitions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("service", sa.String(128), unique=True, nullable=False),
        sa.Column("measured_at", sa.String(128), nullable=False),
        sa.Column("objective", sa.Float(), nullable=False),
        sa.Column("window_days", sa.Integer(), nullable=False),
        sa.Column("budgeting_method", sa.String(32), nullable=False),
        sa.Column("exclusions_config", postgresql.JSONB(), nullable=False),
        sa.Column("burn_tiers", postgresql.JSONB(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "slo_evaluations",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=True),
        sa.Column("slo_definition_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("slo_definitions.id", ondelete="SET NULL"), nullable=True),
        sa.Column("evaluation_mode", sa.String(32), nullable=False),
        sa.Column("raw_total", sa.Integer(), nullable=False),
        sa.Column("raw_errors", sa.Integer(), nullable=False),
        sa.Column("excluded_counts", postgresql.JSONB(), nullable=False),
        sa.Column("user_visible_total", sa.Integer(), nullable=False),
        sa.Column("user_visible_errors", sa.Integer(), nullable=False),
        sa.Column("user_visible_sli", sa.Float(), nullable=False),
        sa.Column("metric_path_sli", sa.Float(), nullable=True),
        sa.Column("discrepancy_pct", sa.Float(), nullable=False),
        sa.Column("burn_rates_by_tier", postgresql.JSONB(), nullable=False),
        sa.Column("long_window_assumption", postgresql.JSONB(), nullable=False),
        sa.Column("budget_remaining_pct", sa.Float(), nullable=False),
        sa.Column("evaluated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "evidence_items",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("evidence_ref", sa.String(128), nullable=False),
        sa.Column("signal_type", sa.String(32), nullable=False),
        sa.Column("source_query", sa.Text(), nullable=True),
        sa.Column("labels", postgresql.JSONB(), nullable=False),
        sa.Column("summary", postgresql.JSONB(), nullable=False),
        sa.Column("is_tainted", sa.Boolean(), nullable=False),
        sa.Column("collected_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index("ix_evidence_incident_ref", "evidence_items", ["incident_id", "evidence_ref"])

    op.create_table(
        "change_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("change_ref", sa.String(128), nullable=False),
        sa.Column("source", sa.String(32), nullable=False),
        sa.Column("object_kind", sa.String(64), nullable=False),
        sa.Column("object_name", sa.String(128), nullable=False),
        sa.Column("field", sa.String(256), nullable=False),
        sa.Column("previous_value", sa.String(256), nullable=True),
        sa.Column("current_value", sa.String(256), nullable=True),
        sa.Column("commit_sha", sa.String(64), nullable=True),
        sa.Column("author", sa.String(128), nullable=False),
        sa.Column("merged_by", sa.String(128), nullable=True),
        sa.Column("service_account", sa.String(128), nullable=True),
        sa.Column("is_emergency", sa.Boolean(), nullable=False),
        sa.Column("change_record_id", sa.String(64), nullable=True),
        sa.Column("committed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("merged_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("synced_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("raw_payload", postgresql.JSONB(), nullable=False),
    )
    op.create_index("ix_change_events_incident", "change_events", ["incident_id"])

    op.create_table(
        "attributions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("object_kind", sa.String(64), nullable=True),
        sa.Column("object_name", sa.String(128), nullable=True),
        sa.Column("field", sa.String(256), nullable=True),
        sa.Column("previous_value", sa.String(256), nullable=True),
        sa.Column("current_value", sa.String(256), nullable=True),
        sa.Column("change_event_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("change_events.id", ondelete="SET NULL"), nullable=True),
        sa.Column("mechanism_summary", sa.Text(), nullable=False),
        sa.Column("evidence_refs", postgresql.JSONB(), nullable=False),
        sa.Column("ruled_out", postgresql.JSONB(), nullable=False),
        sa.Column("missing_evidence", postgresql.JSONB(), nullable=False),
        sa.Column("abstained", sa.Boolean(), nullable=False),
        sa.Column("confirmed_by_human", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "remediation_plans",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("ladder_step", sa.String(64), nullable=False),
        sa.Column("ladder_rank", sa.Integer(), nullable=False),
        sa.Column("safety_verdicts", postgresql.JSONB(), nullable=False),
        sa.Column("blocked_by_guard", sa.String(64), nullable=True),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "remediation_actions",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("plan_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("remediation_plans.id", ondelete="CASCADE"), nullable=False),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("action_type", sa.String(64), nullable=False),
        sa.Column("target", sa.String(256), nullable=False),
        sa.Column("parameters", postgresql.JSONB(), nullable=False),
        sa.Column("idempotency_key", sa.String(128), nullable=False),
        sa.Column("is_idempotent", sa.Boolean(), nullable=False),
        sa.Column("is_reversible", sa.Boolean(), nullable=False),
        sa.Column("dry_run", sa.Boolean(), nullable=False),
        sa.Column("approval_status", sa.String(32), nullable=False),
        sa.Column("approved_by", sa.String(128), nullable=True),
        sa.Column("execution_status", sa.String(32), nullable=False),
        sa.Column("saga_state", postgresql.JSONB(), nullable=False),
        sa.Column("result_payload", postgresql.JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("executed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "agent_runs",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("adapter_name", sa.String(64), nullable=False),
        sa.Column("autonomy_level", sa.String(8), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("total_steps", sa.Integer(), nullable=False),
        sa.Column("total_tool_calls", sa.Integer(), nullable=False),
        sa.Column("total_tokens", sa.Integer(), nullable=False),
        sa.Column("halt_reason", sa.String(256), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "agent_trajectory_steps",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("run_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("agent_runs.id", ondelete="CASCADE"), nullable=False),
        sa.Column("step_index", sa.Integer(), nullable=False),
        sa.Column("phase", sa.String(32), nullable=False),
        sa.Column("input_digest", sa.String(128), nullable=False),
        sa.Column("reasoning_summary", sa.Text(), nullable=False),
        sa.Column("tool_name", sa.String(64), nullable=True),
        sa.Column("tool_args", postgresql.JSONB(), nullable=False),
        sa.Column("tool_result", postgresql.JSONB(), nullable=False),
        sa.Column("guardrail_verdicts", postgresql.JSONB(), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column("tokens", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "operator_corrections",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False),
        sa.Column("correction_type", sa.String(64), nullable=False),
        sa.Column("original_claim", postgresql.JSONB(), nullable=False),
        sa.Column("corrected_claim", postgresql.JSONB(), nullable=False),
        sa.Column("operator_name", sa.String(128), nullable=False),
        sa.Column("operator_role", sa.String(64), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("reused_count", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "post_incident_reviews",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("incident_id", postgresql.UUID(as_uuid=True), sa.ForeignKey("incidents.id", ondelete="CASCADE"), unique=True, nullable=False),
        sa.Column("summary", sa.Text(), nullable=False),
        sa.Column("timeline", postgresql.JSONB(), nullable=False),
        sa.Column("root_cause", postgresql.JSONB(), nullable=False),
        sa.Column("impact", postgresql.JSONB(), nullable=False),
        sa.Column("lessons_learned", postgresql.JSONB(), nullable=False),
        sa.Column("calibration_snapshot", postgresql.JSONB(), nullable=False),
        sa.Column("generated_at", sa.DateTime(timezone=True), nullable=False),
    )

    op.create_table(
        "idempotency_records",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("idempotency_key", sa.String(128), unique=True, nullable=False),
        sa.Column("scope", sa.String(64), nullable=False),
        sa.Column("request_hash", sa.String(128), nullable=False),
        sa.Column("status_code", sa.Integer(), nullable=False),
        sa.Column("response_body", postgresql.JSONB(), nullable=False),
        sa.Column("replay_count", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("last_replayed_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "outbox_events",
        sa.Column("id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("aggregate_type", sa.String(64), nullable=False),
        sa.Column("aggregate_id", postgresql.UUID(as_uuid=True), nullable=False),
        sa.Column("event_type", sa.String(128), nullable=False),
        sa.Column("payload", postgresql.JSONB(), nullable=False),
        sa.Column("status", sa.String(32), nullable=False),
        sa.Column("attempts", sa.Integer(), nullable=False),
        sa.Column("available_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("locked_by", sa.String(64), nullable=True),
        sa.Column("locked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("dispatched_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_outbox_status_available", "outbox_events", ["status", "available_at"])


def downgrade() -> None:
    for tbl in [
        "outbox_events",
        "idempotency_records",
        "post_incident_reviews",
        "operator_corrections",
        "agent_trajectory_steps",
        "agent_runs",
        "remediation_actions",
        "remediation_plans",
        "attributions",
        "change_events",
        "evidence_items",
        "slo_evaluations",
        "slo_definitions",
        "incidents",
        "domain_events",
    ]:
        op.drop_table(tbl)
