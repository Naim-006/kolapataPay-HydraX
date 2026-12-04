"""Eight-stage Pipes & Filters pipeline contract.

Lifecycle: Collect -> Observe -> Correlate -> Attribute -> Decide -> Remediate -> Verify -> Learn
"""
from __future__ import annotations

from dataclasses import dataclass, field
from enum import Enum
from typing import Any, Protocol
from uuid import UUID


class PipelineStageName(str, Enum):
    COLLECT = "collect"
    OBSERVE = "observe"
    CORRELATE = "correlate"
    ATTRIBUTE = "attribute"
    DECIDE = "decide"
    REMEDIATE = "remediate"
    VERIFY = "verify"
    LEARN = "learn"


@dataclass
class PipelineContext:
    incident_id: UUID
    scenario_ref: str | None = None
    early_exit_reason: str | None = None
    stage_outputs: dict[str, Any] = field(default_factory=dict)


@dataclass(frozen=True)
class StageResult:
    stage: PipelineStageName
    succeeded: bool
    halted: bool = False
    reason: str = ""
    payload: dict[str, Any] = field(default_factory=dict)


class PipelineFilter(Protocol):
    stage: PipelineStageName

    def run(self, ctx: PipelineContext) -> StageResult: ...
