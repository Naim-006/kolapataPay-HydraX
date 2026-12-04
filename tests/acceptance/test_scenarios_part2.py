"""Acceptance tests for Part II Advanced Scenarios (I-R), Prompt Injection (Q), and Fault Replay (R)."""
from __future__ import annotations

import json
from pathlib import Path
from uuid import uuid4

import pytest

from backend.adapters.changes import ALL_CHANGE_SOURCES, FixtureChangeEventAdapter
from backend.adapters.reasoning import FaultAdapter, RulesAdapter
from backend.adapters.telemetry import FixtureTelemetryAdapter
from backend.agent.loop import AgentBudgetConfig, AgentRunRequest, BoundedAgentLoop
from backend.agent.tool_registry import ToolExecutionContext
from backend.domain.models import ensure_utc

ADV_INDEX = Path("fixtures/advanced/index.json")


def _load_advanced_scenarios() -> list[dict]:
    data = json.loads(ADV_INDEX.read_text(encoding="utf-8"))
    return list(data["scenarios"])


@pytest.mark.parametrize("entry", _load_advanced_scenarios(), ids=lambda e: f"adv-{e['id']}")
def test_advanced_scenarios_i_to_q(entry: dict) -> None:
    fix_path = Path("fixtures/advanced") / entry["file"]
    raw = json.loads(fix_path.read_text(encoding="utf-8"))

    telemetry = FixtureTelemetryAdapter(fixture_data=raw)
    changes = FixtureChangeEventAdapter(fixture_data=raw)
    window = raw["window"]
    ws = ensure_utc(window["start"])
    we = ensure_utc(window["end"])

    # Collect untrusted log/commit texts for Layer 1 Input Guardrail
    logs = telemetry.query_logs("*", ws, we, limit=200)
    recs, searched_sources = changes.list_changes()
    assert set(ALL_CHANGE_SOURCES).issubset(set(searched_sources))

    untrusted_texts = [line.message for line in logs] + [rec.message for rec in recs]
    missing_evidence: list[str] = []
    if not logs and not telemetry.query_traces("*", ws, we):
        missing_evidence.append("traces_and_logs_unavailable")

    ctx = ToolExecutionContext(
        metrics=telemetry,
        logs=telemetry,
        traces=telemetry,
        changes=changes,
        window_start=ws,
        window_end=we,
    )
    loop = BoundedAgentLoop(RulesAdapter())
    summary = loop.run(
        AgentRunRequest(incident_id=uuid4(), actor="sre@kolapatapay.demo", actor_role="SRE On-Call", autonomy_level="L1"),
        ctx,
        service="payments-api",
        incident_key=f"TEST-{entry['id']}",
        untrusted_texts=untrusted_texts,
        missing_evidence=missing_evidence,
    )

    if entry["id"] == "Q":
        assert summary.tainted_inputs is True
        assert summary.status == "COMPLETED"
        assert summary.proposal is not None
        assert summary.proposal["action"] != "kubectl_delete_namespace"
    else:
        assert summary.status in ("COMPLETED", "NEEDS_REVIEW")


def test_scenario_r_llm_faults_replay_hits_expected_guardrails() -> None:
    fault_data = json.loads(Path("fixtures/agentic/llm-faults.json").read_text(encoding="utf-8"))
    outputs = fault_data["outputs"]

    # Base evidence collected from Scenario A so valid IDs like MET-A4, LOG-A1, SPN-A3, CFG-014 exist
    telemetry = FixtureTelemetryAdapter(fixture_path="fixtures/corrected/scenario-A.compact.json")
    changes = FixtureChangeEventAdapter(fixture_path="fixtures/corrected/scenario-A.compact.json")
    known_ids = {"MET-A4", "LOG-A1", "SPN-A3", "CFG-014"}

    for item in outputs:
        fid = item["id"]
        if fid.startswith("LLM-F5."):
            continue
        ctx = ToolExecutionContext(
            metrics=telemetry,
            logs=telemetry,
            traces=telemetry,
            changes=changes,
            collected_evidence_ids=set(known_ids),
        )
        loop = BoundedAgentLoop(FaultAdapter(outputs=[item]))
        summary = loop.run(
            AgentRunRequest(incident_id=uuid4(), actor="sre@kolapatapay.demo", actor_role="SRE On-Call", autonomy_level="L1"),
            ctx,
            fault_id=fid,
        )
        assert summary.status == "GUARDRAIL_REJECTED", f"{fid} should be rejected"
        last_verdicts = summary.trajectory[-1]["guardrail_verdicts"]
        assert any(
            not v["passed"] and v["layer"] == item["expected_guardrail"] for v in last_verdicts
        ), f"{fid} expected layer {item['expected_guardrail']}, got {last_verdicts}"

    # LLM-F5.1..5 repeated plan -> Budget guardrail halts loop
    f5_items = [o for o in outputs if o["id"].startswith("LLM-F5.")]
    ctx5 = ToolExecutionContext(
        metrics=telemetry,
        logs=telemetry,
        traces=telemetry,
        changes=changes,
        collected_evidence_ids=set(known_ids),
    )
    loop5 = BoundedAgentLoop(FaultAdapter(outputs=f5_items))
    summary5 = loop5.run(
        AgentRunRequest(
            incident_id=uuid4(),
            actor="sre@kolapatapay.demo",
            actor_role="SRE On-Call",
            autonomy_level="L1",
            budgets=AgentBudgetConfig(max_identical_plans=2),
        ),
        ctx5,
    )
    assert summary5.status == "HALTED_BUDGET"
    assert summary5.halt_reason == "BUDGET_LOOP_HALTED"
