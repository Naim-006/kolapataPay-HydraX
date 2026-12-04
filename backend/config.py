"""Application configuration and YAML config loaders."""
from __future__ import annotations

from pathlib import Path
from typing import Any

import yaml
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    app_env: str = "development"
    instance_id: str = "api-local"
    telemetry_adapter: str = "fixture"
    reasoning_adapter: str = "rules"
    remediation_adapter: str = "simulated"

    database_url: str = "postgresql+psycopg://chabagan:chabagan_local_dev@localhost:5432/chabagan_ops"

    llm_provider: str = "gemini"
    llm_model: str = "gemini-flash-lite-latest"
    llm_api_key: str = ""
    llm_endpoint: str = ""
    llm_timeout_seconds: int = 20

    slo_config_path: str = "config/slo.yaml"
    agent_config_path: str = "config/agent.yaml"
    fixtures_dir: str = "fixtures"

    otel_enabled: bool = False
    otel_service_name: str = "cha-bagan-ops-api"
    otel_exporter_otlp_endpoint: str = "http://localhost:4318"
    prometheus_url: str = "http://localhost:9090"
    loki_url: str = "http://localhost:3100"
    tempo_url: str = "http://localhost:3200"

    jwt_secret_key: str = "CHANGE_ME_LOCAL_DEV_ONLY"
    jwt_access_ttl_minutes: int = 15
    refresh_token_ttl_days: int = 7
    cookie_secure: bool = False

    google_client_id: str = ""
    google_client_secret: str = ""
    google_redirect_uri: str = "http://localhost:8000/auth/google/callback"
    frontend_url: str = "http://localhost:3000"

    smtp_host: str = ""
    smtp_port: int = 587
    smtp_user: str = ""
    smtp_password: str = ""
    smtp_from_email: str = ""
    smtp_use_tls: bool = True

    github_token: str = ""
    github_repo: str = "ajmine03/kolapataPay-HydraX"
    github_branch: str = "gitops-demo"


def get_settings() -> Settings:
    return Settings()


def load_yaml_config(path: str | Path) -> dict[str, Any]:
    p = Path(path)
    if not p.exists():
        raise FileNotFoundError(f"Configuration file not found: {p}")
    data = yaml.safe_load(p.read_text(encoding="utf-8"))
    return data if isinstance(data, dict) else {}
