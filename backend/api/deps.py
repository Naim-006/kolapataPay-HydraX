"""Shared FastAPI dependency helpers for Part 1 routers."""
from __future__ import annotations

from fastapi import Request

from backend.adapters.clock import SystemClock
from backend.adapters.persistence.store import PostgresAuditStore
from backend.adapters.remediation import build_remediation_adapter
from backend.adapters.resilience import CircuitBreaker
from backend.application.service import IncidentCommandService


def get_circuit_breakers(request: Request) -> dict[str, CircuitBreaker]:
    breakers = getattr(request.app.state, "circuit_breakers", None)
    if breakers is None:
        settings = getattr(request.app.state, "settings", None)
        llm_key = f"llm-{(settings.llm_provider if settings else 'gemini').lower()}"
        breakers = {
            "prometheus": CircuitBreaker("prometheus"),
            "loki": CircuitBreaker("loki"),
            "tempo": CircuitBreaker("tempo"),
            llm_key: CircuitBreaker(llm_key),
        }
        request.app.state.circuit_breakers = breakers
    return breakers


def get_audit_store(request: Request) -> PostgresAuditStore:
    store = getattr(request.app.state, "audit_store", None)
    if store is None:
        store = PostgresAuditStore(request.app.state.session_factory)
        request.app.state.audit_store = store
    return store


def get_incident_service(request: Request) -> IncidentCommandService:
    svc = getattr(request.app.state, "incident_service", None)
    if svc is None:
        settings = request.app.state.settings
        svc = IncidentCommandService(
            session_factory=request.app.state.session_factory,
            store=get_audit_store(request),
            remediation=build_remediation_adapter(settings.remediation_adapter),
            clock=getattr(request.app.state, "clock", SystemClock()),
            fixtures_dir=settings.fixtures_dir,
        )
        request.app.state.incident_service = svc
    return svc
