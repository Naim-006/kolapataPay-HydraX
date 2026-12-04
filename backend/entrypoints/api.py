"""FastAPI entrypoint with dependency-aware /healthz, /readyz, and core endpoints."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse, PlainTextResponse
from sqlalchemy import func, select

from backend.adapters.persistence.database import check_db_connectivity, create_session_factory
from backend.adapters.persistence.orm import OutboxEventRow
from backend.adapters.resilience import CircuitBreaker
from backend.auth.seed import seed_rbac_and_users, seed_slo_definitions
from backend.api.agent_router import router as agent_router
from backend.api.auth_router import router as auth_router
from backend.api.incidents_router import router as incidents_router
from backend.api.learning_router import router as learning_router
from backend.api.platform_router import router as platform_router
from backend.api.scenarios_router import router as scenarios_router
from backend.api.slo_router import router as slo_router
from backend.config import get_settings, load_yaml_config
from backend.domain.models import BST_TZ, DomainError, format_bst
from backend.observability import init_platform_observability


def create_app() -> FastAPI:
    settings = get_settings()
    session_factory = create_session_factory(settings.database_url)
    db_ready, _ = check_db_connectivity(session_factory)
    if db_ready:
        try:
            slo_cfg = load_yaml_config(settings.slo_config_path)
            with session_factory() as seed_session:
                with seed_session.begin():
                    seed_rbac_and_users(seed_session)
                    seed_slo_definitions(seed_session, slo_cfg)
        except Exception:
            pass

    app = FastAPI(
        title="CHA-BAGAN OPS AI",
        version="0.1.0",
        description="Agentic AI Incident Commander for a Service Mesh (Kolapata Pay)",
    )
    app.state.settings = settings
    app.state.session_factory = session_factory
    llm_breaker_key = f"llm-{settings.llm_provider.lower()}"
    app.state.circuit_breakers = {
        "prometheus": CircuitBreaker("prometheus"),
        "loki": CircuitBreaker("loki"),
        "tempo": CircuitBreaker("tempo"),
        llm_breaker_key: CircuitBreaker(llm_breaker_key),
    }
    app.state.observability = init_platform_observability(
        otel_enabled=settings.otel_enabled,
        service_name=settings.otel_service_name,
        otlp_endpoint=settings.otel_exporter_otlp_endpoint,
    )
    app.include_router(auth_router)
    app.include_router(slo_router)
    app.include_router(scenarios_router)
    app.include_router(incidents_router)
    app.include_router(learning_router)
    app.include_router(platform_router)
    app.include_router(agent_router)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=[
            "http://localhost:3000",
            "http://127.0.0.1:3000",
            "http://localhost:3001",
            "http://127.0.0.1:3001",
        ],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @app.exception_handler(RequestValidationError)
    async def validation_error_handler(_request: Request, exc: RequestValidationError) -> JSONResponse:
        return JSONResponse(
            status_code=422,
            content={
                "error": "VALIDATION_ERROR",
                "message": "Request validation failed.",
                "detail": str(exc.errors()),
            },
        )

    @app.exception_handler(DomainError)
    async def domain_error_handler(_request: Request, exc: DomainError) -> JSONResponse:
        return JSONResponse(
            status_code=exc.status_code,
            content={"error": exc.code, "message": exc.message, "detail": exc.detail},
        )

    @app.get("/healthz")
    def healthz() -> dict[str, Any]:
        now = datetime.now(timezone.utc)
        return {
            "status": "ok",
            "instance_id": settings.instance_id,
            "timestamp_utc": now.isoformat(),
            "timestamp_bst": format_bst(now),
        }

    @app.get("/readyz")
    def readyz() -> JSONResponse:
        db_ok, db_msg = check_db_connectivity(session_factory)
        try:
            slo_cfg = load_yaml_config(settings.slo_config_path)
            agent_cfg = load_yaml_config(settings.agent_config_path)
            cfg_ok = bool(slo_cfg and agent_cfg)
            cfg_msg = "configs loaded"
        except Exception as exc:
            cfg_ok = False
            cfg_msg = str(exc)

        ready = db_ok and cfg_ok
        degraded_reasons: list[str] = []
        if settings.reasoning_adapter == "llm" and not settings.llm_api_key:
            degraded_reasons.append("LLM_API_KEY not configured; fallback to rules adapter active")
        if not settings.otel_enabled:
            degraded_reasons.append("Live OTel pipeline disabled; operating in fixture/local mode")

        payload = {
            "status": "ready" if ready else "not_ready",
            "instance_id": settings.instance_id,
            "dependencies": {
                "postgresql": {"ok": db_ok, "detail": db_msg},
                "config": {"ok": cfg_ok, "detail": cfg_msg},
            },
            "adapters": {
                "telemetry": settings.telemetry_adapter,
                "reasoning": settings.reasoning_adapter,
                "remediation": settings.remediation_adapter,
            },
            "degraded_mode": bool(degraded_reasons),
            "degraded_reasons": degraded_reasons,
            "checked_at_bst": datetime.now(BST_TZ).isoformat(),
        }
        return JSONResponse(status_code=200 if ready else 503, content=payload)

    @app.get("/services")
    def list_services() -> dict[str, Any]:
        slo_cfg = load_yaml_config(settings.slo_config_path)
        services = []
        for svc_id, meta in slo_cfg.get("services", {}).items():
            services.append({"id": svc_id, **meta})
        return {
            "edge_path": ["gateway-edge", "payments-api", ["ledger-service", "kyc-service", "fx-rates-service"]],
            "services": services,
        }

    @app.get("/slo")
    def get_slo_config() -> dict[str, Any]:
        slo_cfg = load_yaml_config(settings.slo_config_path)
        return {
            "services": slo_cfg.get("services", {}),
            "exclusions": slo_cfg.get("exclusions", []),
            "burn_rate_ladder": slo_cfg.get("burn_rate_ladder", []),
            "long_window_extrapolation": slo_cfg.get("long_window_extrapolation", {}),
            "timezone": slo_cfg.get("timezone", {"store": "UTC", "display": "+06:00"}),
        }

    @app.get("/platform/health")
    def platform_health() -> dict[str, Any]:
        db_ok, db_msg = check_db_connectivity(session_factory)
        pending_outbox = 0
        if db_ok:
            with session_factory() as session:
                pending_outbox = (
                    session.scalar(
                        select(func.count()).select_from(OutboxEventRow).where(OutboxEventRow.status == "pending")
                    )
                    or 0
                )
        breakers = getattr(app.state, "circuit_breakers", {}) or {}
        breaker_statuses = [b.status() for b in breakers.values()]
        open_breakers = [b["name"] for b in breaker_statuses if b.get("state") in {"open", "half_open"}]
        degraded_reasons: list[str] = []
        if not settings.otel_enabled:
            degraded_reasons.append("Live OTel pipeline disabled; operating in fixture/local mode")
        if settings.reasoning_adapter == "llm" and not settings.llm_api_key:
            degraded_reasons.append("LLM_API_KEY not configured; fallback to rules adapter active")
        if open_breakers:
            degraded_reasons.append(f"Circuit breaker tripped: {', '.join(open_breakers)}")
        return {
            "instance_id": settings.instance_id,
            "postgresql": {"ok": db_ok, "detail": db_msg},
            "outbox_pending": pending_outbox,
            "adapters": {
                "telemetry": settings.telemetry_adapter,
                "reasoning": settings.reasoning_adapter,
                "remediation": settings.remediation_adapter,
            },
            "circuit_breakers": breaker_statuses,
            "degraded_mode": bool(degraded_reasons),
            "degraded_reasons": degraded_reasons,
            "timestamp_bst": datetime.now(BST_TZ).isoformat(),
        }

    @app.get("/metrics")
    def prometheus_metrics() -> PlainTextResponse:
        obs = app.state.observability
        return PlainTextResponse(obs.render_prometheus_metrics(), media_type="text/plain; version=0.0.4")

    return app


app = create_app()
