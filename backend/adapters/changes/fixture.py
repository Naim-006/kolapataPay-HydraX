"""Fixture-backed 4-source ChangeEventPort adapter (git, gitops, k8s_audit, feature_flag)."""
from __future__ import annotations

import json
import re
from datetime import datetime
from pathlib import Path
from typing import Any

from backend.domain.models import ChangeEventRecord, ensure_utc

ALL_CHANGE_SOURCES: tuple[str, ...] = ("git", "gitops", "k8s_audit", "feature_flag")


def _infer_object_from_path(path: str) -> tuple[str, str]:
    clean = path.strip("/")
    parts = clean.split("/")
    stem = parts[-1].rsplit(".", 1)[0] if parts else "unknown"
    lower = clean.lower()
    if "destinationrule" in lower:
        return "DestinationRule", stem
    if "virtualservice" in lower:
        return "VirtualService", stem
    if "configmap" in lower:
        return "ConfigMap", stem
    return "Deployment", stem


def _parse_change_item(idx: int, item: dict[str, Any], emergency_pattern: str = "^EMERGENCY-") -> ChangeEventRecord:
    source = str(item.get("source") or "git")
    # Compact schema: config_revisions
    if "object_kind" in item and "committed_at" in item:
        msg = str(item.get("message", ""))
        is_em = bool(item.get("is_emergency", False) or re.search(emergency_pattern, msg))
        return ChangeEventRecord(
            id=str(item.get("id") or f"CHG-{idx + 1}"),
            source=source,
            object_kind=str(item.get("object_kind", "Unknown")),
            object_name=str(item.get("object_name", "unknown")),
            field=str(item.get("field", "")),
            previous_value=str(item["previous_value"]) if item.get("previous_value") is not None else None,
            current_value=str(item["current_value"]) if item.get("current_value") is not None else None,
            commit_sha=item.get("commit_sha"),
            author=str(item.get("author", "unknown")),
            merged_by=item.get("merged_by"),
            service_account=item.get("service_account"),
            committed_at=ensure_utc(item["committed_at"]),
            merged_at=ensure_utc(item["merged_at"]) if item.get("merged_at") else None,
            synced_at=ensure_utc(item["synced_at"]) if item.get("synced_at") else None,
            message=msg,
            is_emergency=is_em,
            change_record_id=item.get("change_record_id"),
            signed=item.get("signed"),
            raw_payload=dict(item),
        )

    # Advanced schema: change_events across 4 sources
    at_ts = ensure_utc(item["at"])
    msg = str(item.get("message") or item.get("note") or "")
    is_em = bool(item.get("is_emergency", False) or re.search(emergency_pattern, msg))

    if source == "git":
        obj_kind, obj_name = _infer_object_from_path(str(item.get("path", "")))
        return ChangeEventRecord(
            id=str(item.get("id") or f"CHG-{idx + 1}"),
            source="git",
            object_kind=obj_kind,
            object_name=obj_name,
            field=str(item.get("field", "")),
            previous_value=str(item["previous"]) if item.get("previous") is not None else None,
            current_value=str(item["current"]) if item.get("current") is not None else None,
            commit_sha=item.get("sha"),
            author=str(item.get("author", "unknown")),
            merged_by=item.get("merged_by"),
            service_account=item.get("service_account"),
            committed_at=at_ts,
            merged_at=ensure_utc(item["merged_at"]) if item.get("merged_at") else None,
            synced_at=ensure_utc(item["synced_at"]) if item.get("synced_at") else None,
            message=msg,
            is_emergency=is_em,
            change_record_id=item.get("change_record_id"),
            signed=item.get("signed"),
            raw_payload=dict(item),
        )

    if source == "gitops":
        app = str(item.get("app", "unknown"))
        controller = str(item.get("controller", "argocd"))
        return ChangeEventRecord(
            id=str(item.get("id") or f"CHG-{idx + 1}"),
            source="gitops",
            object_kind=f"GitOps/{controller}",
            object_name=app,
            field=str(item.get("event", "sync")),
            previous_value=None,
            current_value=str(item.get("result") or item.get("revision") or ""),
            commit_sha=item.get("revision"),
            author=str(item.get("initiated_by") or controller),
            merged_by=None,
            service_account=controller,
            committed_at=at_ts,
            synced_at=at_ts,
            message=msg or f"{controller} {item.get('event', 'sync')}",
            is_emergency=is_em,
            change_record_id=item.get("change_record_id"),
            signed=None,
            raw_payload=dict(item),
        )

    if source == "k8s_audit":
        resource = str(item.get("resource", "unknown/unknown"))
        kind_part, name_part = resource.split("/", 1) if "/" in resource else ("Resource", resource)
        return ChangeEventRecord(
            id=str(item.get("id") or f"CHG-{idx + 1}"),
            source="k8s_audit",
            object_kind=kind_part,
            object_name=name_part,
            field=str(item.get("field") or item.get("verb") or "patch"),
            previous_value=str(item["previous"]) if item.get("previous") is not None else None,
            current_value=str(item["current"]) if item.get("current") is not None else None,
            commit_sha=None,
            author=str(item.get("user", "unknown")),
            merged_by=None,
            service_account=item.get("service_account"),
            committed_at=at_ts,
            message=msg,
            is_emergency=is_em,
            change_record_id=item.get("change_record_id"),
            signed=None,
            raw_payload=dict(item),
        )

    # feature_flag
    flag_name = str(item.get("flag", "unknown"))
    return ChangeEventRecord(
        id=str(item.get("id") or f"CHG-{idx + 1}"),
        source="feature_flag",
        object_kind="FeatureFlag",
        object_name=flag_name,
        field="enabled",
        previous_value=str(item["previous"]) if item.get("previous") is not None else None,
        current_value=str(item["current"]) if item.get("current") is not None else None,
        commit_sha=None,
        author=str(item.get("actor", "unknown")),
        merged_by=None,
        service_account=item.get("provider"),
        committed_at=at_ts,
        message=msg or f"flag {flag_name}: {item.get('previous')} -> {item.get('current')}",
        is_emergency=is_em,
        change_record_id=item.get("change_record_id"),
        signed=None,
        raw_payload=dict(item),
    )


class FixtureChangeEventAdapter:
    """Queries change events from compact or 4-source advanced fixtures."""

    def __init__(self, fixture_data: dict[str, Any] | None = None, *, fixture_path: str | Path | None = None) -> None:
        if fixture_data is None and fixture_path is not None:
            fixture_data = json.loads(Path(fixture_path).read_text(encoding="utf-8"))
        self._data: dict[str, Any] = fixture_data or {}
        em_pattern = str((self._data.get("context") or {}).get("declared_emergency_pattern") or "^EMERGENCY-")
        raw_items = list(self._data.get("config_revisions", [])) + list(self._data.get("change_events", []))
        self._records: list[ChangeEventRecord] = [
            _parse_change_item(idx, item, emergency_pattern=em_pattern) for idx, item in enumerate(raw_items)
        ]

    def list_changes(
        self,
        start: datetime | None = None,
        end: datetime | None = None,
        object_name: str | None = None,
    ) -> tuple[list[ChangeEventRecord], list[str]]:
        start_utc = ensure_utc(start) if start is not None else None
        end_utc = ensure_utc(end) if end is not None else None
        filtered: list[ChangeEventRecord] = []
        for rec in self._records:
            if start_utc and rec.committed_at < start_utc:
                continue
            if end_utc and rec.committed_at > end_utc:
                continue
            if object_name and object_name.lower() not in rec.object_name.lower() and object_name.lower() not in rec.field.lower():
                continue
            filtered.append(rec)
        return filtered, list(ALL_CHANGE_SOURCES)
