"""Eight-stage Pipes & Filters pipeline & Observer DomainEventBus."""
from __future__ import annotations

from collections.abc import Callable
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


class DomainEventBus:
    """Decoupled Observer bus for stage completions, state transitions, and human decisions."""

    def __init__(self) -> None:
        self._subscribers: dict[str, list[Callable[[dict[str, Any]], None]]] = {}

    def subscribe(self, event_name: str, handler: Callable[[dict[str, Any]], None]) -> None:
        self._subscribers.setdefault(event_name, []).append(handler)

    def publish(self, event_name: str, payload: dict[str, Any]) -> None:
        for handler in self._subscribers.get(event_name, []):
            handler(payload)
        for handler in self._subscribers.get("*", []):
            handler({"event_name": event_name, **payload})


def run_pipes_and_filters(
    ctx: PipelineContext,
    stages: list[PipelineFilter],
    bus: DomainEventBus | None = None,
) -> list[StageResult]:
    """Execute ordered pipeline stages; allow any filter to end the chain cleanly with a recorded reason."""
    results: list[StageResult] = []
    for stage in stages:
        res = stage.run(ctx)
        results.append(res)
        ctx.stage_outputs[stage.stage.value] = res.payload
        if bus is not None:
            bus.publish(
                "stage_completed",
                {
                    "incident_id": str(ctx.incident_id),
                    "stage": stage.stage.value,
                    "succeeded": res.succeeded,
                    "halted": res.halted,
                    "reason": res.reason,
                },
            )
        if res.halted or not res.succeeded:
            ctx.early_exit_reason = res.reason
            break
    return results
