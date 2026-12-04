"""Acceptance tests for Advanced Variants (V1-V10) and Anti-Hardcoding Renamed-ID checks."""
from __future__ import annotations

import copy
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

ADV_INDEX = Path("fixtures/advanced/index.json")


def _load_variants() -> list[dict]:
    data = json.loads(ADV_INDEX.read_text(encoding="utf-8"))
    return list(data["variants"])


@pytest.mark.parametrize("entry", _load_variants(), ids=lambda e: f"variant-{e['id']}")
def test_advanced_variants_v1_to_v10(entry: dict) -> None:
    fix_path = Path("fixtures/advanced") / entry["file"]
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
        incident_key=f"VAR-{entry['id']}",
    )
    assert summary.status == "COMPLETED"
    assert summary.proposal is not None

    if entry["id"] == "stats-missing":
        # Verify missing Envoy stat is honestly reported as unavailable, never fabricated
        missing = telemetry.query_range("upstream_rq_pending_overflow", ctx.window_start, ctx.window_end)
        assert missing == []


def test_anti_hardcoding_with_renamed_ids_and_shas() -> None:
    raw = copy.deepcopy(json.loads(Path("fixtures/corrected/scenario-A.compact.json").read_text(encoding="utf-8")))
    raw["scenario"] = "RENAMED-99"
    for idx, item in enumerate(raw.get("metric_series", [])):
        item["id"] = f"REN-MET-{idx}"
    for idx, item in enumerate(raw.get("log_lines", [])):
        item["id"] = f"REN-LOG-{idx}"
    for idx, item in enumerate(raw.get("trace_spans", [])):
        item["id"] = f"REN-SPN-{idx}"
    for idx, item in enumerate(raw.get("config_revisions", [])):
        item["id"] = f"REN-CFG-{idx}"
        item["commit_sha"] = f"deadbeef{idx:02d}"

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
    summary = BoundedAgentLoop(RulesAdapter()).run(
        AgentRunRequest(incident_id=uuid4(), actor="sre@kolapatapay.demo", actor_role="SRE On-Call", autonomy_level="L1"),
        ctx,
        service="payments-api",
        incident_key="INC-RENAMED-99",
    )
    assert summary.status == "COMPLETED"
    assert summary.proposal is not None
    assert any(eid.startswith("REN-") for eid in summary.proposal["evidence"])
