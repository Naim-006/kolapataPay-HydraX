"""Reasoning adapters (Rules, Hosted LLM, and Scenario R Fault adapter via REASONING_ADAPTER)."""
from __future__ import annotations

from pathlib import Path
from typing import Literal

from backend.adapters.reasoning.fault_adapter import FaultAdapter
from backend.adapters.reasoning.llm_adapter import LLMAdapter
from backend.adapters.reasoning.rules_adapter import RulesAdapter
from backend.adapters.resilience import CircuitBreaker
from backend.config import Settings, get_settings
from backend.domain.ports import ReasoningPort

ReasoningMode = Literal["rules", "llm", "fault"]


def resolve_reasoning_mode(configured: str) -> ReasoningMode:
    if configured not in ("rules", "llm", "fault"):
        raise ValueError(f"Unsupported REASONING_ADAPTER: {configured!r} (expected 'rules', 'llm', or 'fault')")
    return configured  # type: ignore[return-value]


def create_reasoning_adapter(
    settings: Settings | None = None,
    *,
    mode: str | None = None,
    fault_id: str | None = None,
    circuit_breaker: CircuitBreaker | None = None,
) -> ReasoningPort:
    """Instantiate ReasoningPort for the configured REASONING_ADAPTER mode."""
    cfg = settings or get_settings()
    resolved = resolve_reasoning_mode(mode or cfg.reasoning_adapter)
    if resolved == "rules":
        return RulesAdapter()
    if resolved == "fault":
        faults_path = Path(cfg.fixtures_dir) / "agentic" / "llm-faults.json"
        return FaultAdapter(faults_path=faults_path, fault_id=fault_id)
    return LLMAdapter(
        provider=cfg.llm_provider,
        model=cfg.llm_model,
        api_key=cfg.llm_api_key,
        endpoint=cfg.llm_endpoint,
        timeout_seconds=cfg.llm_timeout_seconds,
        circuit_breaker=circuit_breaker,
    )


__all__ = [
    "FaultAdapter",
    "LLMAdapter",
    "ReasoningMode",
    "RulesAdapter",
    "create_reasoning_adapter",
    "resolve_reasoning_mode",
]
