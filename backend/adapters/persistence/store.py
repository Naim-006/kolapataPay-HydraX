"""PostgreSQL AuditStore, CQRS Projections, Idempotency, and Transactional Outbox."""
from __future__ import annotations

import hashlib
import json
import uuid
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, sessionmaker

from backend.adapters.persistence.orm import (
    AttributionRow,
    ChangeEventRow,
    DomainEventRow,
    EvidenceItemRow,
    GitOpsConfigStateRow,
    IdempotencyRecordRow,
    IncidentRow,
    OperatorCorrectionRow,
    OutboxEventRow,
    PostIncidentReviewRow,
    RemediationActionRow,
    RemediationPlanRow,
    SloDefinitionRow,
    SloEvaluationRow,
)
from backend.domain.commands import render_mesh_resource_yaml
from backend.domain.lifecycle import validate_transition
from backend.domain.models import (
    AutonomyLevel,
    DomainEvent,
    IncidentStatus,
    NotFoundDomainError,
    ReviewStatus,
    Severity,
    ensure_utc,
)


def _hash_payload(payload: dict[str, Any]) -> str:
    canonical = json.dumps(payload, sort_keys=True, default=str)
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


class PostgresAuditStore:
    """Implements AuditStore plus atomic CQRS projection, idempotency, and outbox persistence."""

    def __init__(self, session_factory: sessionmaker[Session]) -> None:
        self._session_factory = session_factory

    def append_event_in_session(self, session: Session, event: DomainEvent, *, emit_outbox: bool = True) -> DomainEvent:
        db_max = session.scalar(
            select(func.coalesce(func.max(DomainEventRow.sequence_no), 0)).where(
                DomainEventRow.stream_type == event.stream_type,
                DomainEventRow.stream_id == event.stream_id,
            )
        )
        pending_max = max(
            (
                int(obj.sequence_no or 0)
                for obj in session.new
                if isinstance(obj, DomainEventRow)
                and obj.stream_type == event.stream_type
                and obj.stream_id == event.stream_id
            ),
            default=0,
        )
        next_seq = max(int(db_max or 0), pending_max) + 1
        occurred_utc = ensure_utc(event.occurred_at)
        now = datetime.now(timezone.utc)
        row = DomainEventRow(
            id=event.id,
            stream_type=event.stream_type,
            stream_id=event.stream_id,
            sequence_no=next_seq,
            event_type=event.event_type,
            actor=event.actor,
            actor_role=event.actor_role,
            payload=dict(event.payload),
            occurred_at=occurred_utc,
            recorded_at=now,
        )
        session.add(row)
        if emit_outbox:
            session.add(
                OutboxEventRow(
                    aggregate_type=event.stream_type,
                    aggregate_id=event.stream_id,
                    event_type=event.event_type,
                    payload={"event_id": str(event.id), "sequence_no": next_seq, **event.payload},
                    status="pending",
                    attempts=0,
                    available_at=now,
                )
            )
        return DomainEvent(
            id=event.id,
            stream_type=event.stream_type,
            stream_id=event.stream_id,
            sequence_no=next_seq,
            event_type=event.event_type,
            actor=event.actor,
            actor_role=event.actor_role,
            payload=dict(event.payload),
            occurred_at=occurred_utc,
        )

    def append_event(self, event: DomainEvent) -> DomainEvent:
        with self._session_factory() as session:
            with session.begin():
                return self.append_event_in_session(session, event)

    def list_events(self, stream_id: uuid.UUID) -> list[DomainEvent]:
        with self._session_factory() as session:
            rows = session.scalars(
                select(DomainEventRow)
                .where(DomainEventRow.stream_id == stream_id)
                .order_by(DomainEventRow.sequence_no.asc())
            ).all()
            return [
                DomainEvent(
                    id=r.id,
                    stream_type=r.stream_type,
                    stream_id=r.stream_id,
                    sequence_no=r.sequence_no,
                    event_type=r.event_type,
                    actor=r.actor,
                    actor_role=r.actor_role,
                    payload=dict(r.payload),
                    occurred_at=ensure_utc(r.occurred_at),
                )
                for r in rows
            ]

    def resolve_incident_row(self, session: Session, identifier: str) -> IncidentRow:
        """Resolve UUID or incident_key strictly; raise NotFoundDomainError instead of substituting."""
        try:
            uid = uuid.UUID(identifier)
            row = session.get(IncidentRow, uid)
        except ValueError:
            row = session.scalar(select(IncidentRow).where(IncidentRow.incident_key == identifier))
        if row is None:
            raise NotFoundDomainError("Incident", identifier)
        return row

    def create_incident(
        self,
        session: Session,
        *,
        incident_key: str,
        title: str,
        service: str,
        scenario_ref: str | None,
        severity: Severity,
        autonomy_level: AutonomyLevel,
        blast_radius: dict[str, Any],
        actor: str,
        actor_role: str,
        opened_at: datetime,
    ) -> IncidentRow:
        now = ensure_utc(opened_at)
        inc = IncidentRow(
            incident_key=incident_key,
            scenario_ref=scenario_ref,
            title=title,
            service=service,
            status=IncidentStatus.DETECTED.value,
            review_status=ReviewStatus.NONE.value,
            severity=severity.value,
            autonomy_level=autonomy_level.value,
            cause_removed=False,
            symptom_resolved=False,
            budget_consumed_pct=0.0,
            blast_radius=blast_radius,
            opened_at=now,
            updated_at=now,
        )
        session.add(inc)
        session.flush()
        self.append_event_in_session(
            session,
            DomainEvent(
                stream_type="incident",
                stream_id=inc.id,
                event_type="incident_detected",
                actor=actor,
                actor_role=actor_role,
                payload={"incident_key": incident_key, "service": service, "severity": severity.value},
                occurred_at=now,
            ),
        )
        return inc

    def transition_incident(
        self,
        session: Session,
        incident: IncidentRow,
        target_status: IncidentStatus,
        *,
        event_type: str,
        actor: str,
        actor_role: str,
        payload: dict[str, Any],
        occurred_at: datetime,
        review_status: ReviewStatus | None = None,
        budget_consumed_pct: float | None = None,
    ) -> IncidentRow:
        current = IncidentStatus(incident.status)
        validate_transition(
            current,
            target_status,
            cause_removed=incident.cause_removed,
            symptom_resolved=incident.symptom_resolved,
        )
        utc_now = ensure_utc(occurred_at)
        incident.status = target_status.value
        incident.updated_at = utc_now
        if review_status is not None:
            incident.review_status = review_status.value
        if target_status == IncidentStatus.RESOLVED:
            incident.closed_at = utc_now
        if budget_consumed_pct is not None:
            incident.budget_consumed_pct = budget_consumed_pct

        self.append_event_in_session(
            session,
            DomainEvent(
                stream_type="incident",
                stream_id=incident.id,
                event_type=event_type,
                actor=actor,
                actor_role=actor_role,
                payload={"from_status": current.value, "to_status": target_status.value, **payload},
                occurred_at=utc_now,
            ),
        )
        return incident

    def lookup_idempotency(
        self,
        session: Session,
        *,
        idempotency_key: str,
        incident_id: uuid.UUID,
        actor: str,
        actor_role: str,
        occurred_at: datetime,
    ) -> tuple[int, dict[str, Any]] | None:
        """Check idempotency_records; if present, record action_replayed and return stored outcome."""
        record = session.scalar(
            select(IdempotencyRecordRow).where(IdempotencyRecordRow.idempotency_key == idempotency_key)
        )
        if record is None:
            return None

        utc_now = ensure_utc(occurred_at)
        record.replay_count += 1
        record.last_replayed_at = utc_now
        self.append_event_in_session(
            session,
            DomainEvent(
                stream_type="incident",
                stream_id=incident_id,
                event_type="action_replayed",
                actor=actor,
                actor_role=actor_role,
                payload={"idempotency_key": idempotency_key, "replay_count": record.replay_count},
                occurred_at=utc_now,
            ),
            emit_outbox=False,
        )
        body = dict(record.response_body)
        body["replayed"] = True
        body["replay_count"] = record.replay_count
        return 200, body

    def save_idempotency(
        self,
        session: Session,
        *,
        idempotency_key: str,
        scope: str,
        request_payload: dict[str, Any],
        status_code: int,
        response_body: dict[str, Any],
    ) -> None:
        try:
            with session.begin_nested():
                session.add(
                    IdempotencyRecordRow(
                        idempotency_key=idempotency_key,
                        scope=scope,
                        request_hash=_hash_payload(request_payload),
                        status_code=status_code,
                        response_body=response_body,
                        replay_count=0,
                        created_at=datetime.now(timezone.utc),
                    )
                )
        except IntegrityError:
            pass

    def get_slo_definition(self, session: Session, service: str) -> SloDefinitionRow | None:
        return session.scalar(select(SloDefinitionRow).where(SloDefinitionRow.service == service))

    def list_incidents(
        self,
        session: Session,
        *,
        status: str | None = None,
        severity: str | None = None,
        service: str | None = None,
    ) -> list[IncidentRow]:
        stmt = select(IncidentRow).order_by(IncidentRow.opened_at.desc())
        if status:
            stmt = stmt.where(IncidentRow.status == status)
        if severity:
            stmt = stmt.where(IncidentRow.severity == severity)
        if service:
            stmt = stmt.where(IncidentRow.service == service)
        return list(session.scalars(stmt).all())

    def get_incident_bundle(self, session: Session, incident_id: uuid.UUID) -> dict[str, Any]:
        slo_eval = session.scalar(
            select(SloEvaluationRow)
            .where(SloEvaluationRow.incident_id == incident_id)
            .order_by(SloEvaluationRow.evaluated_at.desc())
        )
        evidence = list(
            session.scalars(
                select(EvidenceItemRow).where(EvidenceItemRow.incident_id == incident_id)
            ).all()
        )
        changes = list(
            session.scalars(
                select(ChangeEventRow)
                .where(ChangeEventRow.incident_id == incident_id)
                .order_by(ChangeEventRow.committed_at.desc())
            ).all()
        )
        attribution = session.scalar(
            select(AttributionRow)
            .where(AttributionRow.incident_id == incident_id)
            .order_by(AttributionRow.created_at.desc())
        )
        plans = list(
            session.scalars(
                select(RemediationPlanRow)
                .where(RemediationPlanRow.incident_id == incident_id)
                .order_by(RemediationPlanRow.ladder_rank.asc())
            ).all()
        )
        actions = list(
            session.scalars(
                select(RemediationActionRow)
                .where(RemediationActionRow.incident_id == incident_id)
                .order_by(RemediationActionRow.created_at.asc())
            ).all()
        )
        events = list(
            session.scalars(
                select(DomainEventRow)
                .where(DomainEventRow.stream_id == incident_id)
                .order_by(DomainEventRow.sequence_no.asc())
            ).all()
        )
        corrections = list(
            session.scalars(
                select(OperatorCorrectionRow)
                .where(OperatorCorrectionRow.incident_id == incident_id)
                .order_by(OperatorCorrectionRow.created_at.desc())
            ).all()
        )
        pir = session.scalar(
            select(PostIncidentReviewRow).where(PostIncidentReviewRow.incident_id == incident_id)
        )
        gitops_configs = list(
            session.scalars(
                select(GitOpsConfigStateRow).order_by(GitOpsConfigStateRow.updated_at.desc())
            ).all()
        )
        return {
            "slo_evaluation": slo_eval,
            "evidence": evidence,
            "changes": changes,
            "attribution": attribution,
            "plans": plans,
            "actions": actions,
            "events": events,
            "corrections": corrections,
            "pir": pir,
            "gitops_configs": gitops_configs,
        }

    def upsert_gitops_config_state(
        self,
        session: Session,
        *,
        object_kind: str,
        object_name: str,
        field_path: str,
        value: str,
        commit_sha: str,
        pr_ref: str | None,
        updated_by: str,
        updated_at: datetime,
    ) -> GitOpsConfigStateRow:
        """Persist or update simulated infra/mesh config state in PostgreSQL."""
        slug_kind = (object_kind or "resource").lower().replace("/", "-")
        slug_name = (object_name or "default").lower().replace("/", "-")
        repo_path = f"infra/mesh/{slug_kind}-{slug_name}.yaml"
        yaml_text = render_mesh_resource_yaml(
            object_kind=object_kind,
            object_name=object_name,
            field_path=field_path,
            value=value,
            commit_sha=commit_sha,
        )
        existing = session.scalar(
            select(GitOpsConfigStateRow).where(GitOpsConfigStateRow.repo_path == repo_path)
        )
        utc_ts = ensure_utc(updated_at)
        if existing is None:
            row = GitOpsConfigStateRow(
                repo_path=repo_path,
                object_kind=object_kind,
                object_name=object_name,
                config_data={field_path or "value": value},
                config_yaml=yaml_text,
                last_commit_sha=commit_sha,
                last_pr_ref=pr_ref,
                updated_by=updated_by,
                updated_at=utc_ts,
            )
            session.add(row)
            session.flush()
            return row
        data = dict(existing.config_data or {})
        data[field_path or "value"] = value
        existing.config_data = data
        existing.config_yaml = yaml_text
        existing.last_commit_sha = commit_sha
        existing.last_pr_ref = pr_ref
        existing.updated_by = updated_by
        existing.updated_at = utc_ts
        session.flush()
        return existing
