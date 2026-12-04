"""Chaos & Resilience tests: Collector outage, LLM outage fallback, Kill Switch, 14B alerts, Agent API."""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient

from backend.adapters.reasoning import LLMAdapter
from backend.adapters.resilience import Bulkhead, BulkheadFullError, CircuitBreaker, CircuitBreakerPolicy, CircuitState, RetryBudget
from backend.adapters.telemetry.live import LiveTelemetryUnavailableError, PrometheusMetricsAdapter
from backend.auth.dependencies import AuthenticatedUser, get_current_user
from backend.auth.rbac import PERMISSION_MATRIX
from backend.domain.models import Role
from backend.entrypoints.api import create_app
from backend.observability import init_platform_observability


def test_collector_outage_trips_circuit_breaker_cleanly() -> None:
    def failing_handler(_request: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("otel-collector unreachable")

    client = httpx.Client(transport=httpx.MockTransport(failing_handler))
    breaker = CircuitBreaker("prom-chaos", CircuitBreakerPolicy(failure_threshold=2, recovery_timeout_seconds=30))
    prom = PrometheusMetricsAdapter("http://prom:9090", circuit_breaker=breaker, client=client)

    now = datetime.now(timezone.utc)
    for _ in range(2):
        with pytest.raises(LiveTelemetryUnavailableError):
            prom.query_range("up", now - timedelta(minutes=5), now)

    assert breaker.state == CircuitState.OPEN
    with pytest.raises(LiveTelemetryUnavailableError):
        prom.query_range("up", now - timedelta(minutes=5), now)


def test_llm_outage_falls_back_to_rules_without_dropping_observations() -> None:
    def outage_handler(_request: httpx.Request) -> httpx.Response:
        return httpx.Response(503, json={"error": "upstream unavailable"})

    client = httpx.Client(transport=httpx.MockTransport(outage_handler))
    breaker = CircuitBreaker("llm-chaos", CircuitBreakerPolicy(failure_threshold=2, recovery_timeout_seconds=30))
    adapter = LLMAdapter(
        provider="gemini",
        api_key="fake-test-key",
        circuit_breaker=breaker,
        client=client,
    )

    step = adapter.propose_step({"incident_id": "INC-CHAOS", "service": "payments-api", "called_tools": []})
    assert step["degraded_mode"] is True
    assert step["tool_name"] == "query_metrics"


def test_llm_backup_key_fallback_and_gemini_header() -> None:
    seen_keys: list[str] = []

    def fallback_handler(request: httpx.Request) -> httpx.Response:
        key = request.headers.get("X-goog-api-key", "")
        seen_keys.append(key)
        if key == "primary-bad":
            return httpx.Response(503, json={"error": {"code": 503, "message": "busy"}})
        return httpx.Response(
            200,
            json={
                "candidates": [
                    {
                        "content": {
                            "parts": [
                                {
                                    "text": '{"phase":"OBSERVE","tool_name":"query_metrics","tool_args":{"query":"*","step_seconds":60},"reasoning_summary":"Checking SLI"}'
                                }
                            ]
                        }
                    }
                ],
                "usageMetadata": {"totalTokenCount": 42},
            },
        )

    client = httpx.Client(transport=httpx.MockTransport(fallback_handler))
    adapter = LLMAdapter(
        provider="gemini",
        model="gemini-flash-lite-latest",
        api_key="primary-bad, secondary-good",
        client=client,
    )
    step = adapter.propose_step({"incident_id": "INC-BACKUP", "service": "payments-api", "called_tools": []})
    assert seen_keys == ["primary-bad", "secondary-good"]
    assert step["degraded_mode"] is False
    assert step["tool_name"] == "query_metrics"
    assert step["tokens"] == 42


def test_bulkhead_and_retry_budget_enforcement() -> None:
    bh = Bulkhead("test-bh", max_concurrent=1, acquire_timeout_seconds=0.01)
    with bh.enter():
        with pytest.raises(BulkheadFullError):
            with bh.enter():
                pass

    rb = RetryBudget("test-rb", window_seconds=60.0, max_retry_ratio=0.2, min_retries_per_window=2)
    rb.record_call()
    assert rb.record_retry() is True
    assert rb.record_retry() is True
    assert rb.record_retry() is False


def test_platform_14b_alerts_fire_and_clear_and_metrics_endpoint() -> None:
    obs = init_platform_observability(otel_enabled=False, service_name="cha-bagan-ops-api", otlp_endpoint="http://localhost:4318")
    obs.platform_slo_burn_rate = 16.0
    obs.self_heal_reverted_count = 1
    alerts = {a["name"]: a for a in obs.evaluate_14b_alerts()}
    assert alerts["platform_own_slo_page_burn"]["firing"] is True
    assert alerts["self_heal_reverted_remediation"]["firing"] is True

    obs.platform_slo_burn_rate = 0.5
    obs.self_heal_reverted_count = 0
    cleared = {a["name"]: a for a in obs.evaluate_14b_alerts()}
    assert cleared["platform_own_slo_page_burn"]["firing"] is False
    assert cleared["self_heal_reverted_remediation"]["firing"] is False


def test_agent_router_kill_switch_autonomy_budgets_and_metrics() -> None:
    app = create_app()
    client = TestClient(app)

    # /metrics exposed for Prometheus scraping
    r_metrics = client.get("/metrics")
    assert r_metrics.status_code == 200
    assert "chabagan_dead_mans_switch" in r_metrics.text

    # Unauthenticated caller must receive 401
    r_unauth = client.post("/agent/kill-switch", json={"active": True, "reason": "Unauthorized check"})
    assert r_unauth.status_code == 401

    app.dependency_overrides[get_current_user] = lambda: AuthenticatedUser(
        user_id=uuid4(),
        email="sre@kolapatapay.demo",
        display_name="Amina Rahman (SRE)",
        role=Role.SRE_ON_CALL,
        permissions=PERMISSION_MATRIX[Role.SRE_ON_CALL],
    )

    # Activate kill switch
    r_ks = client.post("/agent/kill-switch", json={"active": True, "reason": "Chaos drill"})
    assert r_ks.status_code == 200
    assert r_ks.json()["effective_default_autonomy"] == "L0"

    # Run bounded agent loop under kill switch -> effective_autonomy is L0
    inc_id = str(uuid4())
    r_run = client.post(
        f"/incidents/{inc_id}/agent/run",
        json={"reasoning_mode": "rules", "service": "payments-api", "fixture_path": "fixtures/corrected/scenario-A.compact.json"},
    )
    assert r_run.status_code == 200
    body = r_run.json()
    assert body["effective_autonomy"] == "L0"
    assert body["status"] == "COMPLETED"

    # Trajectory persisted
    r_traj = client.get(f"/incidents/{inc_id}/trajectory")
    assert r_traj.status_code == 200
    assert r_traj.json()["total_steps"] == body["total_steps"]
