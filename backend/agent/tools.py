"""Allowlisted typed agent tools and strict Pydantic argument/output schemas."""
from __future__ import annotations

from enum import Enum
from typing import Literal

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


class AgentPhase(str, Enum):
    OBSERVE = "OBSERVE"
    PLAN = "PLAN"
    ACT = "ACT"
    REFLECT = "REFLECT"


class WriteToolArgs(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: str = Field(min_length=1, max_length=64)
    target: str = Field(min_length=1, max_length=256)
    dry_run: bool
    idempotency_key: str = Field(min_length=4, max_length=128)


class AgentProposalOutput(BaseModel):
    """Strict output schema validated by Output Guardrail outside the LLM."""

    model_config = ConfigDict(extra="forbid")

    incident_id: str = Field(min_length=1)
    ladder_level: Literal[
        "retry_with_backoff",
        "refresh",
        "circuit_break",
        "fall_back",
        "roll_back",
        "quarantine",
        "escalate",
    ]
    action: str = Field(min_length=1)
    target: str | None = None
    field: str | None = None
    to_value: str | None = None
    evidence: list[str] = Field(min_length=1)
    idempotency_key: str | None = None
    autonomy_level: str | None = None
    note: str | None = None
