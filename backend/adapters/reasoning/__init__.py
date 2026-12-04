"""Reasoning adapters (Rules, Hosted LLM, and Scenario R Fault adapter via REASONING_ADAPTER)."""
from __future__ import annotations

from typing import Literal

ReasoningMode = Literal["rules", "llm", "fault"]


def resolve_reasoning_mode(configured: str) -> ReasoningMode:
    if configured not in ("rules", "llm", "fault"):
        raise ValueError(f"Unsupported REASONING_ADAPTER: {configured!r} (expected 'rules', 'llm', or 'fault')")
    return configured  # type: ignore[return-value]
