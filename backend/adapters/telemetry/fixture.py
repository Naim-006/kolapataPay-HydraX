"""Fixture-backed Telemetry Adapter (MetricsQuery, LogQuery, TraceQuery).

Parses both compact fixtures (Part I & corrected) and advanced/variant OTLP fixtures
(Part II) dynamically by schema, without hardcoding scenario or record IDs.
"""
from __future__ import annotations

import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Any

from backend.adapters.reasoning.acl import normalize_otel_attributes, parse_istio_access_log
from backend.domain.models import LogLine, MetricSeries, TraceSpan, ensure_utc

_OTLP_SPAN_KIND_MAP: dict[int | str, str] = {
    0: "UNSPECIFIED",
    1: "INTERNAL",
    2: "SERVER",
    3: "CLIENT",
    4: "PRODUCER",
    5: "CONSUMER",
}

_OTLP_STATUS_MAP: dict[int | str, str] = {
    0: "UNSET",
    1: "OK",
    2: "ERROR",
}


def _extract_otlp_attr_value(val: Any) -> Any:
    if not isinstance(val, dict):
        return val
    for key in ("stringValue", "boolValue", "doubleValue"):
        if key in val:
            return val[key]
    if "intValue" in val:
        try:
            return int(val["intValue"])
        except (TypeError, ValueError):
            return val["intValue"]
    return val


def _parse_otlp_attributes(attrs: list[dict[str, Any]] | dict[str, Any] | None) -> dict[str, Any]:
    if not attrs:
        return {}
    if isinstance(attrs, dict):
        return normalize_otel_attributes(attrs)
    out: dict[str, Any] = {}
    for item in attrs:
        if isinstance(item, dict) and "key" in item:
            out[str(item["key"])] = _extract_otlp_attr_value(item.get("value"))
    return normalize_otel_attributes(out)


def _parse_unix_nano(nano: str | int | None, fallback: datetime) -> datetime:
    if nano is None:
        return fallback
    try:
        ns = int(nano)
        return datetime.fromtimestamp(ns / 1_000_000_000, tz=timezone.utc)
    except (TypeError, ValueError, OSError):
        return fallback


class FixtureTelemetryAdapter:
    """In-memory telemetry adapter backed by a parsed scenario/variant JSON fixture."""

    def __init__(self, fixture_data: dict[str, Any] | None = None, *, fixture_path: str | Path | None = None) -> None:
        if fixture_data is None and fixture_path is not None:
            fixture_data = json.loads(Path(fixture_path).read_text(encoding="utf-8"))
        self._data: dict[str, Any] = fixture_data or {}

        window = self._data.get("window", {})
        self._window_start = ensure_utc(window["start"]) if "start" in window else datetime(2026, 1, 1, tzinfo=timezone.utc)
        self._window_end = ensure_utc(window["end"]) if "end" in window else self._window_start + timedelta(minutes=5)

        self._metrics: list[MetricSeries] = self._parse_metrics()
        self._logs: list[LogLine] = self._parse_logs()
        self._spans: list[TraceSpan] = self._parse_spans()

    def _parse_metrics(self) -> list[MetricSeries]:
        series_out: list[MetricSeries] = []
        # Compact schema: metric_series
        for idx, item in enumerate(self._data.get("metric_series", [])):
            ws = ensure_utc(item["window_start"]) if item.get("window_start") else self._window_start
            we = ensure_utc(item["window_end"]) if item.get("window_end") else self._window_end
            val = item.get("value")
            vals = item.get("values") or ([] if val is None else [val])
            series_out.append(
                MetricSeries(
                    id=str(item.get("id") or f"MET-{idx + 1}"),
                    name=str(item.get("name", "")),
                    labels={str(k): str(v) for k, v in (item.get("labels") or {}).items()},
                    window_start=ws,
                    window_end=we,
                    value=float(val) if val is not None else None,
                    values=[float(v) if v is not None else None for v in vals],
                    series_type=str(item.get("type") or item.get("series_type") or "counter"),
                )
            )
        # Advanced schema: counters (4,320 1-min points)
        for idx, item in enumerate(self._data.get("counters", [])):
            vals = item.get("values") or []
            last_non_null = next((float(v) for v in reversed(vals) if v is not None), None)
            series_out.append(
                MetricSeries(
                    id=str(item.get("id") or f"CNT-{idx + 1}"),
                    name=str(item.get("name", "")),
                    labels={str(k): str(v) for k, v in (item.get("labels") or {}).items()},
                    window_start=self._window_start,
                    window_end=self._window_end,
                    value=last_non_null,
                    values=[float(v) if v is not None else None for v in vals],
                    series_type=str(item.get("type") or "counter"),
                )
            )
        return series_out

    def _parse_logs(self) -> list[LogLine]:
        logs_out: list[LogLine] = []
        # Compact schema: log_lines
        for idx, item in enumerate(self._data.get("log_lines", [])):
            norm = parse_istio_access_log(item, default_service=str(item.get("service", "unknown")))
            logs_out.append(
                LogLine(
                    id=str(item.get("id") or f"LOG-{idx + 1}"),
                    timestamp=ensure_utc(item["timestamp"]) if item.get("timestamp") else self._window_start,
                    service=str(norm["service"]),
                    level=str(item.get("level", "info")).lower(),
                    message=str(norm["message"]),
                    trace_id=item.get("trace_id"),
                    response_flags=norm.get("response_flags"),
                    upstream_cluster=norm.get("upstream_cluster"),
                    request_id=norm.get("request_id"),
                    reporter=norm.get("reporter"),
                )
            )
        # Advanced schema: otlp.logs.resourceLogs
        otlp_logs = (self._data.get("otlp") or {}).get("logs") or {}
        if isinstance(otlp_logs, dict):
            counter = 0
            for res_log in otlp_logs.get("resourceLogs", []):
                res_attrs = _parse_otlp_attributes((res_log.get("resource") or {}).get("attributes"))
                res_svc = str(res_attrs.get("service.name", "unknown"))
                for scope_log in res_log.get("scopeLogs", []):
                    for rec in scope_log.get("logRecords", []):
                        counter += 1
                        rec_attrs = _parse_otlp_attributes(rec.get("attributes"))
                        body = rec.get("body")
                        raw_msg = body.get("stringValue", "") if isinstance(body, dict) else str(body or "")
                        svc = str(rec_attrs.get("service.name") or res_svc)
                        norm = parse_istio_access_log({"message": raw_msg, **rec_attrs, "service": svc}, default_service=svc)
                        logs_out.append(
                            LogLine(
                                id=str(rec.get("id") or f"OTLP-LOG-{counter}"),
                                timestamp=_parse_unix_nano(rec.get("timeUnixNano"), self._window_start),
                                service=svc,
                                level=str(rec.get("severityText", "info")).lower(),
                                message=raw_msg,
                                trace_id=rec.get("traceId") or rec_attrs.get("trace_id"),
                                response_flags=norm.get("response_flags") or rec_attrs.get("response_flags"),
                                upstream_cluster=norm.get("upstream_cluster") or rec_attrs.get("upstream_cluster"),
                                request_id=norm.get("request_id") or rec_attrs.get("request_id"),
                                reporter=norm.get("reporter") or rec_attrs.get("reporter"),
                            )
                        )
        return logs_out

    def _parse_spans(self) -> list[TraceSpan]:
        spans_out: list[TraceSpan] = []
        # Compact schema: trace_spans
        for idx, item in enumerate(self._data.get("trace_spans", [])):
            attrs = normalize_otel_attributes(item.get("attributes") or {})
            spans_out.append(
                TraceSpan(
                    id=str(item.get("id") or f"SPN-{idx + 1}"),
                    trace_id=str(item.get("trace_id", "")),
                    span_id=str(item.get("span_id", "")),
                    parent_span_id=item.get("parent_span_id") or None,
                    service=str(item.get("service", "unknown")),
                    span_kind=str(item.get("span_kind", "INTERNAL")).upper(),
                    status_code=str(item.get("status_code", "UNSET")).upper(),
                    attributes=attrs,
                )
            )
        # Advanced schema: otlp.traces.resourceSpans
        otlp_traces = (self._data.get("otlp") or {}).get("traces") or {}
        if isinstance(otlp_traces, dict):
            counter = 0
            for res_span in otlp_traces.get("resourceSpans", []):
                res_attrs = _parse_otlp_attributes((res_span.get("resource") or {}).get("attributes"))
                res_svc = str(res_attrs.get("service.name", "unknown"))
                for scope_span in res_span.get("scopeSpans", []):
                    for sp in scope_span.get("spans", []):
                        counter += 1
                        sp_attrs = _parse_otlp_attributes(sp.get("attributes"))
                        merged_attrs = {**res_attrs, **sp_attrs}
                        if "name" in sp and "span.name" not in merged_attrs:
                            merged_attrs["span.name"] = sp["name"]
                        raw_kind = sp.get("kind", 0)
                        span_kind = _OTLP_SPAN_KIND_MAP.get(raw_kind, str(raw_kind)).upper()
                        raw_status = (sp.get("status") or {}).get("code", 0)
                        status_code = _OTLP_STATUS_MAP.get(raw_status, str(raw_status)).upper()
                        svc = str(merged_attrs.get("service.name") or res_svc)
                        spans_out.append(
                            TraceSpan(
                                id=str(sp.get("id") or f"OTLP-SPN-{counter}"),
                                trace_id=str(sp.get("traceId", "")),
                                span_id=str(sp.get("spanId", "")),
                                parent_span_id=sp.get("parentSpanId") or None,
                                service=svc,
                                span_kind=span_kind,
                                status_code=status_code,
                                attributes=merged_attrs,
                            )
                        )
        return spans_out

    def query_range(
        self,
        query: str,
        start: datetime,
        end: datetime,
        step_seconds: int = 60,
    ) -> list[MetricSeries]:
        del step_seconds
        start_utc = ensure_utc(start)
        end_utc = ensure_utc(end)
        q = query.strip().lower()
        results: list[MetricSeries] = []
        for series in self._metrics:
            if series.window_end < start_utc or series.window_start > end_utc:
                continue
            if not q or q == "*":
                results.append(series)
                continue
            haystack = f"{series.name} " + " ".join(f"{k}={v}" for k, v in series.labels.items())
            if q in haystack.lower():
                results.append(series)
        return results

    def query_logs(
        self,
        query: str,
        start: datetime,
        end: datetime,
        limit: int = 200,
    ) -> list[LogLine]:
        bounded_limit = max(1, min(limit, 200))
        start_utc = ensure_utc(start)
        end_utc = ensure_utc(end)
        q = query.strip().lower()
        results: list[LogLine] = []
        for line in self._logs:
            if line.timestamp < start_utc or line.timestamp > end_utc:
                continue
            if not q or q == "*":
                results.append(line)
            else:
                haystack = f"{line.service} {line.level} {line.message} {line.response_flags or ''} {line.upstream_cluster or ''} {line.reporter or ''}"
                if q in haystack.lower():
                    results.append(line)
            if len(results) >= bounded_limit:
                break
        return results

    def query_traces(
        self,
        query: str,
        start: datetime,
        end: datetime,
        limit: int = 100,
    ) -> list[TraceSpan]:
        del start, end
        bounded_limit = max(1, min(limit, 200))
        q = query.strip().lower()
        results: list[TraceSpan] = []
        for span in self._spans:
            if not q or q == "*":
                results.append(span)
            else:
                haystack = f"{span.service} {span.span_kind} {span.status_code} {span.trace_id} " + " ".join(
                    f"{k}={v}" for k, v in span.attributes.items()
                )
                if q in haystack.lower():
                    results.append(span)
            if len(results) >= bounded_limit:
                break
        return results

    def get_trace(self, trace_id: str) -> list[TraceSpan]:
        return [span for span in self._spans if span.trace_id == trace_id]

    def health(self) -> tuple[bool, str]:
        return True, "fixture telemetry adapter ready"
