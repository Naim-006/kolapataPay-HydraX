"""Bounded Agent Loop contract (Observe -> Plan -> Act via Typed Tool -> Reflect)."""
from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any
from uuid import UUID


@dataclass(frozen=True)
class AgentBudgetConfig:
    max_agent_steps: int = 12
    max_tool_calls: int = 30
    max_tokens: int = 60000
    max_wall_clock_seconds: int = 300
    max_identical_plans: int = 2
    max_actions_per_hour: int = 3


@dataclass(frozen=True)
class AgentRunRequest:
    incident_id: UUID
    actor: str
    actor_role: str
    autonomy_level: str = "L1"
    kill_switch_active: bool = False
    budgets: AgentBudgetConfig = field(default_factory=AgentBudgetConfig)


@dataclass(frozen=True)
class AgentRunSummary:
    run_id: UUID
    incident_id: UUID
    adapter_name: str
    status: str
    total_steps: int
    halt_reason: str | None = None
    trajectory: list[dict[str, Any]] = field(default_factory=list)
