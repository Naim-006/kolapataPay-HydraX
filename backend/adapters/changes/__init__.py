"""Change-event adapters across Git, GitOps, Kubernetes Audit, and Feature Flags (R10)."""
from __future__ import annotations

from pathlib import Path
from typing import Any

from backend.adapters.changes.fixture import ALL_CHANGE_SOURCES, FixtureChangeEventAdapter
from backend.adapters.changes.four_source import FourSourceChangeAdapter
from backend.config import Settings, get_settings
from backend.domain.ports import ChangeEventPort


def create_change_event_adapter(
    settings: Settings | None = None,
    *,
    fixture_data: dict[str, Any] | None = None,
    fixture_path: str | Path | None = None,
) -> ChangeEventPort:
    """Instantiate ChangeEventPort for the active runtime mode."""
    cfg = settings or get_settings()
    if cfg.telemetry_adapter == "fixture" or fixture_data is not None or fixture_path is not None:
        return FixtureChangeEventAdapter(fixture_data=fixture_data, fixture_path=fixture_path)
    return FourSourceChangeAdapter([])


__all__ = [
    "ALL_CHANGE_SOURCES",
    "FixtureChangeEventAdapter",
    "FourSourceChangeAdapter",
    "create_change_event_adapter",
]
