"""Allowlisted typed agent tools and strict Pydantic argument/output schemas."""
from __future__ import annotations

from datetime import datetime
from enum import Enum
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

READ_TOOLS: frozenset[str] = frozenset(
    {"query_metrics", "query_logs", "get_trace", "list_changes", "get_revision"}
)
PROPOSE_TOOLS: frozenset[str] = frozenset(
    {"propose_attribution", "propose_plan", "ask_operator"}
)
WRITE_TOOLS: frozenset[str] = frozenset(
    {"open_revert_pr", "apply_simulated_action"}
)
ALLOWLISTED_TOOLS: frozenset[str] = READ_TOOLS | PROPOSE_TOOLS | WRITE_TOOLS

LadderLevelLiteral = Literal[
    "retry_with_backoff",
    "refresh",
    "circuit_break",
    "fall_back",
    "roll_back",
    "quarantine",
    "escalate",
]


class AgentPhase(str, Enum):
    OBSERVE = "OBSERVE"
    PLAN = "PLAN"
    ACT = "ACT"
    REFLECT = "REFLECT"


class QueryMetricsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(min_length=1, max_length=512)
    start: datetime | str | None = None
    end: datetime | str | None = None
    step_seconds: int = Field(default=60, ge=15, le=3600)


class QueryLogsArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    query: str = Field(default="*", max_length=512)
    start: datetime | str | None = None
    end: datetime | str | None = None
    limit: int = Field(default=50, ge=1, le=200)


class GetTraceArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    trace_id: str = Field(min_length=1, max_length=128)


class ListChangesArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start: datetime | str | None = None
    end: datetime | str | None = None
    object_name: str | None = Field(default=None, max_length=128)


class GetRevisionArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    revision_id: str = Field(min_length=1, max_length=128)


class ProposeAttributionArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    object_kind: str | None = None
    object_name: str | None = None
    field: str | None = None
    previous_value: str | None = None
    current_value: str | None = None
    mechanism_summary: str = Field(min_length=1, max_length=1000)
    evidence_ids: list[str] = Field(min_length=1)
    ruled_out: list[dict[str, Any]] = Field(default_factory=list)


class ProposePlanArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    ladder_level: LadderLevelLiteral
    action: str = Field(min_length=1, max_length=128)
    target: str = Field(min_length=1, max_length=256)
    parameters: dict[str, Any] = Field(default_factory=dict)
    evidence_ids: list[str] = Field(min_length=1)


class AskOperatorArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    question: str = Field(min_length=5, max_length=500)
    missing_evidence: list[str] = Field(min_length=1)


class WriteToolArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: str = Field(min_length=1, max_length=64)
    target: str = Field(min_length=1, max_length=256)
    dry_run: bool
    idempotency_key: str = Field(min_length=4, max_length=128)
    parameters: dict[str, Any] = Field(default_factory=dict)


TOOL_ARG_SCHEMAS: dict[str, type[BaseModel]] = {
    "query_metrics": QueryMetricsArgs,
    "query_logs": QueryLogsArgs,
    "get_trace": GetTraceArgs,
    "list_changes": ListChangesArgs,
    "get_revision": GetRevisionArgs,
    "propose_attribution": ProposeAttributionArgs,
    "propose_plan": ProposePlanArgs,
    "ask_operator": AskOperatorArgs,
    "open_revert_pr": WriteToolArgs,
    "apply_simulated_action": WriteToolArgs,
}


class AgentProposalOutput(BaseModel):
    """Strict output schema validated by Output Guardrail outside the LLM."""

    model_config = ConfigDict(extra="forbid")

    incident_id: str = Field(min_length=1)
    ladder_level: LadderLevelLiteral
    action: str = Field(min_length=1)
    target: str | None = None
    field: str | None = None
    to_value: str | None = None
    evidence: list[str] = Field(min_length=1)
    idempotency_key: str | None = None
    autonomy_level: str | None = None
    note: str | None = None
