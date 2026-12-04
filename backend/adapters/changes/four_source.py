"""Composite 4-Source ChangeEventPort adapter (git, gitops, k8s_audit, feature_flag)."""
from __future__ import annotations

from datetime import datetime

from backend.adapters.changes.fixture import ALL_CHANGE_SOURCES
from backend.domain.models import ChangeEventRecord
from backend.domain.ports import ChangeEventPort


class FourSourceChangeAdapter:
    """Aggregates multiple ChangeEventPort sources and reports all queried sources."""

    def __init__(self, adapters: list[ChangeEventPort] | None = None) -> None:
        self._adapters: list[ChangeEventPort] = adapters or []

    def list_changes(
        self,
        start: datetime | None = None,
        end: datetime | None = None,
        object_name: str | None = None,
    ) -> tuple[list[ChangeEventRecord], list[str]]:
        all_records: list[ChangeEventRecord] = []
        searched_sources: list[str] = list(ALL_CHANGE_SOURCES)
        for adapter in self._adapters:
            records, sources = adapter.list_changes(start=start, end=end, object_name=object_name)
            all_records.extend(records)
            for src in sources:
                if src not in searched_sources:
                    searched_sources.append(src)
        all_records.sort(key=lambda r: r.committed_at, reverse=True)
        return all_records, searched_sources
