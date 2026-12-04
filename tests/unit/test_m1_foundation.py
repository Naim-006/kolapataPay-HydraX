"""Milestone 1 foundation tests (domain time/errors, API health/readyz, config)."""
from __future__ import annotations

from datetime import datetime, timezone

import pytest
from fastapi.testclient import TestClient

from backend.adapters.clock import TestClock
from backend.domain.models import ensure_utc, format_bst
from backend.entrypoints.api import create_app


def test_timestamp_utc_and_bst_conversion() -> None:
    ts = "2026-12-03T02:05:00+06:00"
    utc_dt = ensure_utc(ts)
    assert utc_dt == datetime(2026, 12, 2, 20, 5, 0, tzinfo=timezone.utc)
    assert format_bst(utc_dt) == ts


def test_naive_timestamp_rejected() -> None:
    with pytest.raises(ValueError):
        ensure_utc("2026-12-03T02:05:00")


def test_test_clock_deterministic_advance() -> None:
    clock = TestClock()
    t0 = clock.now_utc()
    t1 = clock.advance(minutes=5)
    assert (t1 - t0).total_seconds() == 300


def test_api_healthz_and_services_endpoints() -> None:
    app = create_app()
    client = TestClient(app)

    r_health = client.get("/healthz")
    assert r_health.status_code == 200
    body = r_health.json()
    assert body["status"] == "ok"
    assert "+06:00" in body["timestamp_bst"]

    r_svcs = client.get("/services")
    assert r_svcs.status_code == 200
    svc_ids = {s["id"]: s for s in r_svcs.json()["services"]}
    assert svc_ids["fx-rates-service"]["edge_path"] is True
    assert svc_ids["fx-rates-cache"]["edge_path"] is False

    r_slo = client.get("/slo")
    assert r_slo.status_code == 200
    assert len(r_slo.json()["burn_rate_ladder"]) == 4
