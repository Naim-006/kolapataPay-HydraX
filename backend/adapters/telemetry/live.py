"""Live OTel/Prometheus/Loki/Tempo Telemetry Adapters with Circuit Breaker & Bulkhead (R7, R13)."""
from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import httpx

from backend.adapters.reasoning.acl import normalize_otel_attributes, parse_istio_access_log
from backend.adapters.resilience import Bulkhead, CircuitBreaker, CircuitBreakerOpenError
from backend.domain.models import LogLine, MetricSeries, TraceSpan, ensure_utc


class LiveTelemetryUnavailableError(RuntimeError):
    """Raised cleanly when a live telemetry backend is unreachable or circuit-broken."""


class PrometheusMetricsAdapter:
    """Queries Prometheus HTTP API (/api/v1/query_range) with resilience protection."""

    def __init__(
        self,
        base_url: str,
        *,
        timeout_seconds: float = 5.0,
        circuit_breaker: CircuitBreaker | None = None,
        bulkhead: Bulkhead | None = None,
        client: httpx.Client | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout_seconds = timeout_seconds
        self.breaker = circuit_breaker or CircuitBreaker("prometheus")
        self.bulkhead = bulkhead or Bulkhead("prometheus", max_concurrent=4)
        self._client = client

    def _get(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        def _do() -> dict[str, Any]:
            with self.bulkhead.enter():
                if self._client is not None:
                    resp = self._client.get(f"{self.base_url}{path}", params=params, timeout=self.timeout_seconds)
                else:
                    with httpx.Client(timeout=self.timeout_seconds) as client:
                        resp = client.get(f"{self.base_url}{path}", params=params)
                resp.raise_for_status()
                return resp.json()

        return self.breaker.call(_do)

    def query_range(
        self,
        query: str,
        start: datetime,
        end: datetime,
        step_seconds: int = 60,
    ) -> list[MetricSeries]:
        start_utc = ensure_utc(start)
        end_utc = ensure_utc(end)
        try:
            payload = self._get(
                "/api/v1/query_range",
                params={
                    "query": query,
                    "start": start_utc.timestamp(),
                    "end": end_utc.timestamp(),
                    "step": max(15, step_seconds),
                },
            )
        except (CircuitBreakerOpenError, httpx.HTTPError, Exception) as exc:
            raise LiveTelemetryUnavailableError(f"Prometheus unavailable: {exc}") from exc

        results: list[MetricSeries] = []
        for idx, item in enumerate(payload.get("data", {}).get("result", [])):
            metric_labels = dict(item.get("metric") or {})
            name = metric_labels.pop("__name__", query)
            raw_vals = item.get("values") or []
            values: list[float | None] = []
            for _ts, val_str in raw_vals:
                try:
                    values.append(float(val_str))
                except (TypeError, ValueError):
                    values.append(None)
            results.append(
                MetricSeries(
                    id=f"PROM-{idx + 1}",
                    name=name,
                    labels={str(k): str(v) for k, v in metric_labels.items()},
                    window_start=start_utc,
                    window_end=end_utc,
                    value=values[-1] if values else None,
                    values=values,
                    series_type="counter",
                )
            )
        return results

    def health(self) -> tuple[bool, str]:
        try:
            if self._client is not None:
                resp = self._client.get(f"{self.base_url}/-/ready", timeout=2.0)
            else:
                with httpx.Client(timeout=2.0) as client:
                    resp = client.get(f"{self.base_url}/-/ready")
            return resp.status_code < 400, f"prometheus status={resp.status_code}"
        except Exception as exc:
            return False, f"prometheus unreachable: {exc}"


class LokiLogAdapter:
    """Queries Grafana Loki (/loki/api/v1/query_range) with bounded limits and Istio ACL."""

    def __init__(
        self,
        base_url: str,
        *,
        timeout_seconds: float = 5.0,
        circuit_breaker: CircuitBreaker | None = None,
        bulkhead: Bulkhead | None = None,
        client: httpx.Client | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout_seconds = timeout_seconds
        self.breaker = circuit_breaker or CircuitBreaker("loki")
        self.bulkhead = bulkhead or Bulkhead("loki", max_concurrent=4)
        self._client = client

    def _get(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        def _do() -> dict[str, Any]:
            with self.bulkhead.enter():
                if self._client is not None:
                    resp = self._client.get(f"{self.base_url}{path}", params=params, timeout=self.timeout_seconds)
                else:
                    with httpx.Client(timeout=self.timeout_seconds) as client:
                        resp = client.get(f"{self.base_url}{path}", params=params)
                resp.raise_for_status()
                return resp.json()

        return self.breaker.call(_do)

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
        logql = query if query.strip().startswith("{") else f'{{app=~".+"}} |= `{query}`' if query.strip() else '{app=~".+"}'
        try:
            payload = self._get(
                "/loki/api/v1/query_range",
                params={
                    "query": logql,
                    "start": int(start_utc.timestamp() * 1_000_000_000),
                    "end": int(end_utc.timestamp() * 1_000_000_000),
                    "limit": bounded_limit,
                },
            )
        except (CircuitBreakerOpenError, httpx.HTTPError, Exception) as exc:
            raise LiveTelemetryUnavailableError(f"Loki unavailable: {exc}") from exc

        lines: list[LogLine] = []
        counter = 0
        for stream in payload.get("data", {}).get("result", []):
            labels = stream.get("stream") or {}
            svc = str(labels.get("service_name") or labels.get("app") or "unknown")
            for ts_ns, raw_line in stream.get("values", []):
                counter += 1
                norm = parse_istio_access_log(raw_line, default_service=svc)
                ts = datetime.fromtimestamp(int(ts_ns) / 1_000_000_000, tz=timezone.utc)
                lines.append(
                    LogLine(
                        id=f"LOKI-{counter}",
                        timestamp=ts,
                        service=str(norm["service"]),
                        level=str(labels.get("level", "info")).lower(),
                        message=str(norm["message"]),
                        trace_id=labels.get("trace_id"),
                        response_flags=norm.get("response_flags"),
                        upstream_cluster=norm.get("upstream_cluster"),
                        request_id=norm.get("request_id"),
                        reporter=norm.get("reporter"),
                    )
                )
                if len(lines) >= bounded_limit:
                    return lines
        return lines

    def health(self) -> tuple[bool, str]:
        try:
            if self._client is not None:
                resp = self._client.get(f"{self.base_url}/ready", timeout=2.0)
            else:
                with httpx.Client(timeout=2.0) as client:
                    resp = client.get(f"{self.base_url}/ready")
            return resp.status_code < 400, f"loki status={resp.status_code}"
        except Exception as exc:
            return False, f"loki unreachable: {exc}"


class TempoTraceAdapter:
    """Queries Grafana Tempo (/api/search and /api/traces/{id}) with OTel ACL."""

    def __init__(
        self,
        base_url: str,
        *,
        timeout_seconds: float = 5.0,
        circuit_breaker: CircuitBreaker | None = None,
        bulkhead: Bulkhead | None = None,
        client: httpx.Client | None = None,
    ) -> None:
        self.base_url = base_url.rstrip("/")
        self.timeout_seconds = timeout_seconds
        self.breaker = circuit_breaker or CircuitBreaker("tempo")
        self.bulkhead = bulkhead or Bulkhead("tempo", max_concurrent=4)
        self._client = client

    def _get(self, path: str, params: dict[str, Any] | None = None) -> dict[str, Any]:
        def _do() -> dict[str, Any]:
            with self.bulkhead.enter():
                if self._client is not None:
                    resp = self._client.get(f"{self.base_url}{path}", params=params, timeout=self.timeout_seconds)
                else:
                    with httpx.Client(timeout=self.timeout_seconds) as client:
                        resp = client.get(f"{self.base_url}{path}", params=params)
                resp.raise_for_status()
                return resp.json()

        return self.breaker.call(_do)

    def query_traces(
        self,
        query: str,
        start: datetime,
        end: datetime,
        limit: int = 100,
    ) -> list[TraceSpan]:
        start_utc = ensure_utc(start)
        end_utc = ensure_utc(end)
        try:
            payload = self._get(
                "/api/search",
                params={
                    "q": query or "{}",
                    "start": int(start_utc.timestamp()),
                    "end": int(end_utc.timestamp()),
                    "limit": max(1, min(limit, 100)),
                },
            )
        except (CircuitBreakerOpenError, httpx.HTTPError, Exception) as exc:
            raise LiveTelemetryUnavailableError(f"Tempo unavailable: {exc}") from exc

        spans: list[TraceSpan] = []
        for trace_summary in payload.get("traces", []):
            tid = str(trace_summary.get("traceID") or "")
            if tid:
                spans.extend(self.get_trace(tid))
        return spans[:limit]

    def get_trace(self, trace_id: str) -> list[TraceSpan]:
        try:
            payload = self._get(f"/api/traces/{trace_id}")
        except (CircuitBreakerOpenError, httpx.HTTPError, Exception) as exc:
            raise LiveTelemetryUnavailableError(f"Tempo unavailable: {exc}") from exc

        spans: list[TraceSpan] = []
        counter = 0
        for batch in payload.get("batches", []):
            res_attrs = {
                str(a["key"]): next(iter((a.get("value") or {}).values()), None)
                for a in (batch.get("resource") or {}).get("attributes", [])
                if "key" in a
            }
            res_attrs = normalize_otel_attributes(res_attrs)
            svc = str(res_attrs.get("service.name", "unknown"))
            for scope_span in batch.get("scopeSpans", []):
                for sp in scope_span.get("spans", []):
                    counter += 1
                    sp_attrs = {
                        str(a["key"]): next(iter((a.get("value") or {}).values()), None)
                        for a in sp.get("attributes", [])
                        if "key" in a
                    }
                    merged = normalize_otel_attributes({**res_attrs, **sp_attrs})
                    spans.append(
                        TraceSpan(
                            id=f"TEMPO-{counter}",
                            trace_id=str(sp.get("traceId") or trace_id),
                            span_id=str(sp.get("spanId", "")),
                            parent_span_id=sp.get("parentSpanId") or None,
                            service=str(merged.get("service.name") or svc),
                            span_kind=str(sp.get("kind", "INTERNAL")).upper(),
                            status_code=str((sp.get("status") or {}).get("code", "UNSET")).upper(),
                            attributes=merged,
                        )
                    )
        return spans

    def health(self) -> tuple[bool, str]:
        try:
            if self._client is not None:
                resp = self._client.get(f"{self.base_url}/ready", timeout=2.0)
            else:
                with httpx.Client(timeout=2.0) as client:
                    resp = client.get(f"{self.base_url}/ready")
            return resp.status_code < 400, f"tempo status={resp.status_code}"
        except Exception as exc:
            return False, f"tempo unreachable: {exc}"
