"""Contract tests for Part 2 Ports & Adapters (Fixture vs Live, Rules vs LLM vs Fault, ACL)."""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone

import httpx
import pytest

from backend.adapters.changes import ALL_CHANGE_SOURCES, FixtureChangeEventAdapter, FourSourceChangeAdapter
from backend.adapters.reasoning import FaultAdapter, LLMAdapter, RulesAdapter, create_reasoning_adapter
from backend.adapters.reasoning.acl import normalize_otel_attributes, parse_istio_access_log, parse_llm_json
from backend.adapters.telemetry import (
    FixtureTelemetryAdapter,
    LokiLogAdapter,
    PrometheusMetricsAdapter,
    TempoTraceAdapter,
    create_telemetry_adapters,
)
from backend.agent.tool_registry import ToolExecutionContext, ToolRegistry, ToolValidationError
from backend.config import Settings


def test_acl_normalizes_otel_and_istio_text_logs() -> None:
    norm = normalize_otel_attributes({"http.response.status_code": 503, "Service_Name": "payments-api"})
    assert norm["http.status_code"] == 503
    assert norm["service.name"] == "payments-api"

    text_log = '[2026-12-03T02:04:01Z] "POST /v1/payments/charge HTTP/1.1" 503 UO - outbound|8080||ledger-service.payments.svc.cluster.local x-request-id=req-42 reporter=source'
    parsed = parse_istio_access_log(text_log, default_service="payments-api")
    assert parsed["response_flags"] == "UO"
    assert parsed["status_code"] == 503
    assert parsed["reporter"] == "source"
    assert parsed["request_id"] == "req-42"

    fenced = '```json\n{"ok": true}\n```'
    assert parse_llm_json(fenced) == {"ok": True}


def test_live_telemetry_adapters_contract_with_mock_http() -> None:
    def handler(request: httpx.Request) -> httpx.Response:
        url = str(request.url)
        if "/loki/api/v1/query_range" in url:
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "data": {
                        "result": [
                            {"stream": {"service_name": "payments-api", "level": "warn"}, "values": [["1700000000000000000", "503 UO reset reason: overflow"]]}
                        ]
                    },
                },
            )
        if "/api/v1/query_range" in url:
            return httpx.Response(
                200,
                json={
                    "status": "success",
                    "data": {
                        "result": [
                            {"metric": {"__name__": "upstream_rq_pending_overflow", "service": "payments-api"}, "values": [[1700000000, "42"]]}
                        ]
                    },
                },
            )
        if "/api/search" in url:
            return httpx.Response(200, json={"traces": [{"traceID": "tr-live-1"}]})
        if "/api/traces/tr-live-1" in url:
            return httpx.Response(
                200,
                json={
                    "batches": [
                        {
                            "resource": {"attributes": [{"key": "service.name", "value": {"stringValue": "payments-api"}}]},
                            "scopeSpans": [
                                {"spans": [{"traceId": "tr-live-1", "spanId": "sp-1", "kind": "CLIENT", "status": {"code": "ERROR"}, "attributes": []}]}
                            ],
                        }
                    ]
                },
            )
        return httpx.Response(404)

    client = httpx.Client(transport=httpx.MockTransport(handler))
    now = datetime.now(timezone.utc)
    prom = PrometheusMetricsAdapter("http://prom:9090", client=client)
    loki = LokiLogAdapter("http://loki:3100", client=client)
    tempo = TempoTraceAdapter("http://tempo:3200", client=client)

    m = prom.query_range("upstream_rq_pending_overflow", now - timedelta(minutes=5), now)
    l = loki.query_logs("overflow", now - timedelta(minutes=5), now)
    t = tempo.query_traces("{}", now - timedelta(minutes=5), now)

    assert len(m) == 1 and m[0].value == 42.0
    assert len(l) == 1 and l[0].response_flags == "UO"
    assert len(t) == 1 and t[0].span_kind == "CLIENT"


def test_reasoning_adapters_contract_and_factories() -> None:
    s_rules = Settings(reasoning_adapter="rules")
    s_fault = Settings(reasoning_adapter="fault")
    s_llm = Settings(reasoning_adapter="llm", llm_api_key="")

    r_rules = create_reasoning_adapter(s_rules)
    r_fault = create_reasoning_adapter(s_fault)
    r_llm = create_reasoning_adapter(s_llm)

    assert isinstance(r_rules, RulesAdapter)
    assert isinstance(r_fault, FaultAdapter)
    assert isinstance(r_llm, LLMAdapter)

    # LLMAdapter without key degrades cleanly to RulesAdapter
    step = r_llm.propose_step({"incident_id": "INC-TEST", "service": "payments-api", "called_tools": []})
    assert step["degraded_mode"] is True
    assert step["tool_name"] == "query_metrics"


def test_tool_registry_enforces_allowlist_and_four_source_changes() -> None:
    with pytest.raises(ToolValidationError):
        ToolRegistry.validate_args("kubectl_delete_namespace", {"target": "payments"})

    m, l, t = create_telemetry_adapters(Settings(telemetry_adapter="fixture"), fixture_path="fixtures/corrected/scenario-A.compact.json")
    assert isinstance(m, FixtureTelemetryAdapter)
    c = FourSourceChangeAdapter([FixtureChangeEventAdapter(fixture_path="fixtures/advanced/scenario-K.json")])
    records, sources = c.list_changes()
    assert set(ALL_CHANGE_SOURCES).issubset(set(sources))
    assert len(records) >= 4

    ctx = ToolExecutionContext(metrics=m, logs=l, traces=t, changes=c)
    res = ToolRegistry.execute("list_changes", {}, ctx)
    assert res["status"] == "ok"
    assert len(ctx.collected_evidence_ids) >= 4
