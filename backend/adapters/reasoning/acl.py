"""Anti-Corruption Layer (ACL) for normalizing LLM outputs, OTel attributes, and Istio logs."""
from __future__ import annotations

import json
import re
from typing import Any

_CODE_FENCE_RE = re.compile(r"^\s*```(?:json)?\s*(.*?)\s*```\s*$", re.DOTALL | re.IGNORECASE)
_ISTIO_FLAGS_RE = re.compile(r"\b(UO|UH|UT|UC|URX|RL|NR|DC|LH|UF|UAEX|SI|DI|FI|NC)\b")
_ISTIO_STATUS_RE = re.compile(r'"\s+(\d{3})\s+([A-Z,-]+)\s+')
_ISTIO_CLUSTER_RE = re.compile(r"(outbound\|[^\s\"]+|inbound\|[^\s\"]+)")
_ISTIO_REQ_ID_RE = re.compile(r"(?:x-request-id[=:]\s*|request_id[=:]\s*)([A-Za-z0-9\-_]+)", re.IGNORECASE)


class ACLParseError(ValueError):
    """Raised when an external payload fails strict Anti-Corruption Layer parsing."""


def parse_llm_json(raw_text: str) -> dict[str, Any]:
    """Strictly parse raw LLM text into a JSON object, stripping optional markdown fences."""
    if not isinstance(raw_text, str) or not raw_text.strip():
        raise ACLParseError("Empty LLM response; expected JSON object.")
    cleaned = raw_text.strip()
    fence_match = _CODE_FENCE_RE.match(cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise ACLParseError(f"Malformed LLM JSON: {exc}") from exc
    if not isinstance(parsed, dict):
        raise ACLParseError(f"Expected JSON object from LLM, got {type(parsed).__name__}.")
    return parsed


def normalize_otel_attributes(attrs: dict[str, Any]) -> dict[str, Any]:
    """Normalize mixed OTel semantic conventions (v1.21+ vs legacy) at the adapter boundary."""
    norm = dict(attrs)

    # HTTP status code normalization
    if "http.response.status_code" in norm and "http.status_code" not in norm:
        norm["http.status_code"] = norm["http.response.status_code"]
    elif "http.status_code" in norm and "http.response.status_code" not in norm:
        norm["http.response.status_code"] = norm["http.status_code"]

    # HTTP method normalization
    if "http.request.method" in norm and "http.method" not in norm:
        norm["http.method"] = norm["http.request.method"]
    elif "http.method" in norm and "http.request.method" not in norm:
        norm["http.request.method"] = norm["http.method"]

    # Service name casing normalization
    if "Service_Name" in norm and "service.name" not in norm:
        norm["service.name"] = norm["Service_Name"]

    # Envoy response flags normalization
    for key in ("istio.response_flags", "envoy.response_flags", "RESPONSE_FLAGS"):
        if key in norm and "response_flags" not in norm:
            norm["response_flags"] = norm[key]

    return norm


def parse_istio_access_log(raw: str | dict[str, Any], *, default_service: str = "unknown") -> dict[str, Any]:
    """Normalize either Istio default TEXT access log or JSON access log into a uniform dict."""
    if isinstance(raw, dict):
        msg_text = str(raw.get("message") or raw.get("msg") or json.dumps(raw))
        parsed_msg = _extract_text_log_fields(msg_text)
        return {
            "service": raw.get("service", default_service),
            "message": msg_text,
            "response_flags": raw.get("response_flags") or raw.get("RESPONSE_FLAGS") or parsed_msg["response_flags"],
            "upstream_cluster": raw.get("upstream_cluster") or raw.get("upstream") or parsed_msg["upstream_cluster"],
            "request_id": raw.get("request_id") or raw.get("x-request-id") or parsed_msg["request_id"],
            "reporter": raw.get("reporter") or parsed_msg["reporter"],
            "status_code": raw.get("status_code") or raw.get("code") or raw.get("response_code") or parsed_msg["status_code"],
        }

    text = raw.strip()
    if text.startswith("{") and text.endswith("}"):
        try:
            obj = json.loads(text)
            if isinstance(obj, dict):
                return parse_istio_access_log(obj, default_service=default_service)
        except json.JSONDecodeError:
            pass

    parsed = _extract_text_log_fields(text)
    return {
        "service": default_service,
        "message": text,
        **parsed,
    }


def _extract_text_log_fields(text: str) -> dict[str, Any]:
    response_flags: str | None = None
    status_code: int | None = None

    status_match = _ISTIO_STATUS_RE.search(text)
    if status_match:
        status_code = int(status_match.group(1))
        flags_token = status_match.group(2)
        if flags_token != "-":
            response_flags = flags_token

    if response_flags is None:
        flag_match = _ISTIO_FLAGS_RE.search(text)
        if flag_match:
            response_flags = flag_match.group(1)
        elif "reset reason: overflow" in text.lower():
            response_flags = "UO"
        elif "no healthy upstream" in text.lower():
            response_flags = "UH"
        elif "upstream request timeout" in text.lower():
            response_flags = "UT"

    cluster_match = _ISTIO_CLUSTER_RE.search(text)
    req_id_match = _ISTIO_REQ_ID_RE.search(text)
    reporter: str | None = None
    if "reporter=waypoint" in text or "waypoint" in text.lower():
        reporter = "waypoint"
    elif "reporter=destination" in text:
        reporter = "destination"
    elif "reporter=source" in text:
        reporter = "source"

    return {
        "response_flags": response_flags,
        "upstream_cluster": cluster_match.group(1) if cluster_match else None,
        "request_id": req_id_match.group(1) if req_id_match else None,
        "reporter": reporter,
        "status_code": status_code,
    }
