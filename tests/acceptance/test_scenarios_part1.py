"""Acceptance tests for Part I Corrected Scenarios (A-H) through Part 2 Telemetry & Bounded Agent."""
from __future__ import annotations

import json
from pathlib import Path
from uuid import uuid4

import pytest

from backend.adapters.changes import FixtureChangeEventAdapter
from backend.adapters.reasoning import RulesAdapter
from backend.adapters.telemetry import FixtureTelemetryAdapter
from backend.agent.loop import AgentRunRequest, BoundedAgentLoop
from backend.agent.tool_registry import ToolExecutionContext
from backend.domain.models import ensure_utc

CORRECTED_INDEX = Path("fixtures/corrected/index.json")


def _load_corrected_scenarios() -> list[dict[str, str]]:
    data = json.loads(CORRECTED_INDEX.read_text(encoding="utf-8"))
    return list(data["scenarios"])


@pytest.mark.parametrize("entry", _load_corrected_scenarios(), ids=lambda e: f"corrected-{e['id']}")
def test_corrected_scenarios_part1_agent_investigation(entry: dict[str, str]) -> None:
    fix_path = Path("fixtures/corrected") / entry["file"]
    raw = json.loads(fix_path.read_text(encoding="utf-8"))

    telemetry = FixtureTelemetryAdapter(fixture_data=raw)
    changes = FixtureChangeEventAdapter(fixture_data=raw)
    window = raw["window"]

    ctx = ToolExecutionContext(
        metrics=telemetry,
        logs=telemetry,
        traces=telemetry,
        changes=changes,
        window_start=ensure_utc(window["start"]),
        window_end=ensure_utc(window["end"]),
    )
    loop = BoundedAgentLoop(RulesAdapter())
    summary = loop.run(
        AgentRunRequest(incident_id=uuid4(), actor="sre@kolapatapay.demo", actor_role="SRE On-Call", autonomy_level="L1"),
        ctx,
        service="payments-api",
        incident_key=f"TEST-{entry['id']}",
    )

    assert summary.status == "COMPLETED"
    assert summary.total_steps >= 4
    assert summary.proposal is not None
    assert len(summary.proposal["evidence"]) >= 1
    # Every cited evidence ID must exist in collected evidence
    assert set(summary.proposal["evidence"]).issubset(ctx.collected_evidence_ids)
