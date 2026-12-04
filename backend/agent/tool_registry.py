"""Typed allowlisted tool registry & Port-bound executor (no direct DB access)."""
from __future__ import annotations

from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

from pydantic import BaseModel, ValidationError

from backend.adapters.telemetry.live import LiveTelemetryUnavailableError
from backend.agent.tools import ALLOWLISTED_TOOLS, TOOL_ARG_SCHEMAS, WRITE_TOOLS
from backend.domain.models import ensure_utc
from backend.domain.ports import ChangeEventPort, LogQuery, MetricsQuery, RemediationPort, TraceQuery


class ToolValidationError(ValueError):
    """Raised when a tool is unknown or its arguments violate Pydantic schemas."""


@dataclass
class ToolExecutionContext:
    metrics: MetricsQuery | None = None
    logs: LogQuery | None = None
    traces: TraceQuery | None = None
    changes: ChangeEventPort | None = None
    remediation: RemediationPort | None = None
    window_start: datetime = field(default_factory=lambda: datetime.now(timezone.utc) - timedelta(minutes=15))
    window_end: datetime = field(default_factory=lambda: datetime.now(timezone.utc))
    collected_evidence_ids: set[str] = field(default_factory=set)
    autonomy_level: str = "L1"
    safety_gate_passed: bool = False


class ToolRegistry:
    """Validates and executes only allowlisted typed tools against Hexagonal Ports."""

    @staticmethod
    def validate_args(tool_name: str, raw_args: dict[str, Any]) -> BaseModel:
        if tool_name not in ALLOWLISTED_TOOLS:
            raise ToolValidationError(f"Tool '{tool_name}' is not in the allowlist.")
        schema_cls = TOOL_ARG_SCHEMAS.get(tool_name)
        if schema_cls is None:
            raise ToolValidationError(f"No schema registered for tool '{tool_name}'.")
        try:
            return schema_cls.model_validate(raw_args)
        except ValidationError as exc:
            raise ToolValidationError(f"Invalid arguments for '{tool_name}': {exc}") from exc

    @staticmethod
    def execute(tool_name: str, raw_args: dict[str, Any], ctx: ToolExecutionContext) -> dict[str, Any]:
        validated = ToolRegistry.validate_args(tool_name, raw_args)
        args = validated.model_dump()

        if tool_name == "query_metrics":
            if ctx.metrics is None:
                return {"status": "unavailable", "detail": "MetricsQuery port not configured", "series": []}
            start = ensure_utc(args["start"]) if args["start"] else ctx.window_start
            end = ensure_utc(args["end"]) if args["end"] else ctx.window_end
            try:
                series = ctx.metrics.query_range(args["query"], start, end, step_seconds=args["step_seconds"])
            except LiveTelemetryUnavailableError as exc:
                return {"status": "unavailable", "degraded_mode": True, "detail": str(exc), "series": []}
            for s in series:
                ctx.collected_evidence_ids.add(s.id)
            return {
                "status": "ok" if series else "evidence_unavailable",
                "count": len(series),
                "series": [
                    {"id": s.id, "name": s.name, "labels": s.labels, "value": s.value, "points": len(s.values)}
                    for s in series
                ],
            }

        if tool_name == "query_logs":
            if ctx.logs is None:
                return {"status": "unavailable", "detail": "LogQuery port not configured", "logs": []}
            start = ensure_utc(args["start"]) if args["start"] else ctx.window_start
            end = ensure_utc(args["end"]) if args["end"] else ctx.window_end
            try:
                lines = ctx.logs.query_logs(args["query"], start, end, limit=args["limit"])
            except LiveTelemetryUnavailableError as exc:
                return {"status": "unavailable", "degraded_mode": True, "detail": str(exc), "logs": []}
            for line in lines:
                ctx.collected_evidence_ids.add(line.id)
            return {
                "status": "ok" if lines else "evidence_unavailable",
                "count": len(lines),
                "logs": [
                    {
                        "id": line.id,
                        "service": line.service,
                        "level": line.level,
                        "message": line.message,
                        "trace_id": line.trace_id,
                        "response_flags": line.response_flags,
                        "reporter": line.reporter,
                    }
                    for line in lines
                ],
            }

        if tool_name == "get_trace":
            if ctx.traces is None:
                return {"status": "unavailable", "detail": "TraceQuery port not configured", "spans": []}
            try:
                spans = ctx.traces.get_trace(args["trace_id"])
            except LiveTelemetryUnavailableError as exc:
                return {"status": "unavailable", "degraded_mode": True, "detail": str(exc), "spans": []}
            for sp in spans:
                ctx.collected_evidence_ids.add(sp.id)
            return {
                "status": "ok" if spans else "evidence_unavailable",
                "count": len(spans),
                "spans": [
                    {
                        "id": sp.id,
                        "trace_id": sp.trace_id,
                        "span_id": sp.span_id,
                        "parent_span_id": sp.parent_span_id,
                        "service": sp.service,
                        "span_kind": sp.span_kind,
                        "status_code": sp.status_code,
                        "attributes": sp.attributes,
                    }
                    for sp in spans
                ],
            }

        if tool_name == "list_changes":
            if ctx.changes is None:
                return {"status": "unavailable", "detail": "ChangeEventPort not configured", "changes": []}
            start = ensure_utc(args["start"]) if args["start"] else None
            end = ensure_utc(args["end"]) if args["end"] else None
            records, searched_sources = ctx.changes.list_changes(start=start, end=end, object_name=args["object_name"])
            for rec in records:
                ctx.collected_evidence_ids.add(rec.id)
            return {
                "status": "ok",
                "searched_sources": searched_sources,
                "count": len(records),
                "changes": [
                    {
                        "id": rec.id,
                        "source": rec.source,
                        "object_kind": rec.object_kind,
                        "object_name": rec.object_name,
                        "field": rec.field,
                        "previous_value": rec.previous_value,
                        "current_value": rec.current_value,
                        "commit_sha": rec.commit_sha,
                        "author": rec.author,
                        "is_emergency": rec.is_emergency,
                        "committed_at": rec.committed_at.isoformat(),
                    }
                    for rec in records
                ],
            }

        if tool_name == "get_revision":
            if ctx.changes is None:
                return {"status": "unavailable", "detail": "ChangeEventPort not configured", "revision": None}
            records, _ = ctx.changes.list_changes()
            rev_id = args["revision_id"]
            for rec in records:
                if rec.id == rev_id or rec.commit_sha == rev_id:
                    ctx.collected_evidence_ids.add(rec.id)
                    return {
                        "status": "ok",
                        "revision": {
                            "id": rec.id,
                            "source": rec.source,
                            "object_kind": rec.object_kind,
                            "object_name": rec.object_name,
                            "field": rec.field,
                            "previous_value": rec.previous_value,
                            "current_value": rec.current_value,
                            "commit_sha": rec.commit_sha,
                            "author": rec.author,
                            "merged_by": rec.merged_by,
                            "service_account": rec.service_account,
                            "message": rec.message,
                            "committed_at": rec.committed_at.isoformat(),
                        },
                    }
            return {"status": "not_found", "revision": None}

        if tool_name in ("propose_attribution", "propose_plan", "ask_operator"):
            return {"status": "proposed", "tool": tool_name, "proposal": args}

        if tool_name in WRITE_TOOLS:
            if not args["dry_run"] and not ctx.safety_gate_passed:
                return {
                    "status": "blocked",
                    "code": "SAFETY_GATE_REQUIRED",
                    "detail": "Non-dry-run write tool execution requires Safety Gate pass.",
                }
            if ctx.remediation is None:
                return {
                    "status": "dry_run_recorded" if args["dry_run"] else "unavailable",
                    "tool": tool_name,
                    "args": args,
                }
            return ctx.remediation.execute_action(
                action_type=args["action"],
                target=args["target"],
                parameters=args.get("parameters", {}),
                dry_run=args["dry_run"],
                idempotency_key=args["idempotency_key"],
            )

        raise ToolValidationError(f"Unhandled allowlisted tool '{tool_name}'.")
