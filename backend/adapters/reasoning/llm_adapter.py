"""Hosted LLM ReasoningPort adapter (Gemini / OpenAI / Groq) with Circuit Breaker & Rules fallback."""
from __future__ import annotations

import json
from typing import Any

import httpx

from backend.adapters.reasoning.acl import parse_llm_json
from backend.adapters.reasoning.rules_adapter import RulesAdapter
from backend.adapters.resilience import Bulkhead, CircuitBreaker, CircuitBreakerOpenError, RetryBudget


class LLMAdapter:
    """Provider-independent hosted LLM adapter using httpx with resilience + automatic Rules fallback."""

    def __init__(
        self,
        *,
        provider: str = "gemini",
        model: str = "gemini-flash-lite-latest",
        api_key: str = "",
        endpoint: str = "",
        timeout_seconds: int = 20,
        circuit_breaker: CircuitBreaker | None = None,
        bulkhead: Bulkhead | None = None,
        retry_budget: RetryBudget | None = None,
        fallback: RulesAdapter | None = None,
        client: httpx.Client | None = None,
    ) -> None:
        self.provider = provider.lower()
        self.model = model
        self.api_key = api_key
        self._api_keys = [
            k.strip()
            for k in api_key.split(",")
            if k.strip() and k.strip() != "CHANGE_ME"
        ]
        self.endpoint = endpoint
        self.timeout_seconds = timeout_seconds
        self.breaker = circuit_breaker or CircuitBreaker(f"llm-{self.provider}")
        self.bulkhead = bulkhead or Bulkhead(f"llm-{self.provider}", max_concurrent=4)
        self.retry_budget = retry_budget or RetryBudget(f"llm-{self.provider}")
        self.fallback = fallback or RulesAdapter()
        self._client = client
        self._last_error: str | None = None

    @property
    def adapter_name(self) -> str:
        return f"llm:{self.provider}"

    def _has_valid_key(self) -> bool:
        return bool(self._api_keys)

    def _build_prompt(self, context: dict[str, Any]) -> str:
        # Pass only sanitized structured observations and strict schema contract (never raw log messages)
        safe_changes = [
            {
                "evidence_id": c.get("evidence_id") or c.get("id"),
                "source": c.get("source"),
                "object_kind": c.get("object_kind"),
                "object_name": c.get("object_name"),
                "field": c.get("field"),
                "previous_value": c.get("previous_value"),
                "new_value": c.get("new_value"),
            }
            for c in list(context.get("changes") or [])[:5]
            if isinstance(c, dict)
        ]
        safe_logs = [
            {
                "evidence_id": ln.get("evidence_id") or ln.get("id"),
                "service": ln.get("service"),
                "response_flags": ln.get("response_flags"),
                "status_code": ln.get("status_code"),
            }
            for ln in list(context.get("logs") or [])[:5]
            if isinstance(ln, dict)
        ]
        safe_ctx = {
            "incident_id": context.get("incident_id"),
            "service": context.get("service"),
            "step_index": context.get("step_index", 0),
            "called_tools": context.get("called_tools", []),
            "known_evidence_ids": context.get("known_evidence_ids", []),
            "observed_changes": safe_changes,
            "observed_logs": safe_logs,
            "missing_evidence": context.get("missing_evidence", []),
            "sanitized_summary": context.get("sanitized_summary", ""),
        }
        return (
            "You are an SRE Incident Commander assistant. Respond ONLY with a single JSON object (no markdown fences). "
            "NEVER repeat a tool already listed in called_tools. "
            "Call each missing tool among query_metrics, query_logs, list_changes at most once. Exact allowed tool_args (no extra keys!): "
            'query_metrics={"query":"*","step_seconds":60}; '
            'query_logs={"query":"*","limit":50}; '
            'list_changes={}; '
            'get_trace={"trace_id":"<id>"}; '
            'get_revision={"revision_id":"<id>"}. '
            'Return OBSERVE step as {"phase":"OBSERVE","tool_name":"...","tool_args":{...},"reasoning_summary":"..."}. '
            "Once query_metrics, query_logs, and list_changes are all in called_tools (and known_evidence_ids is non-empty), "
            "you MUST immediately return a PLAN step: "
            '{"phase":"PLAN","raw_output":"<JSON string matching AgentProposalOutput>","reasoning_summary":"..."} '
            "where AgentProposalOutput has ONLY keys: incident_id, ladder_level "
            '(one of: retry_with_backoff, refresh, circuit_break, fall_back, roll_back, quarantine, escalate), '
            "action (MUST be one of: open_revert_pr, roll_back, circuit_break, circuit_break_single_route, retry_with_backoff, refresh, fall_back, quarantine, load_shed, escalate), "
            "target, field, to_value, evidence (non-empty list of exact strings copied verbatim from known_evidence_ids — NEVER invent IDs like id-1), "
            "idempotency_key, note. "
            f"Context: {json.dumps(safe_ctx)}"
        )

    def _post_with_key(self, active_key: str, prompt: str) -> tuple[str, int]:
        if self.provider == "gemini":
            url = self.endpoint or (
                f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
            )
            body: dict[str, Any] = {
                "contents": [{"parts": [{"text": prompt}]}],
                "generationConfig": {
                    "responseMimeType": "application/json",
                    "temperature": 0.1,
                },
            }
            headers = {
                "Content-Type": "application/json",
                "X-goog-api-key": active_key,
            }
        else:
            if self.provider == "groq":
                url = self.endpoint or "https://api.groq.com/openai/v1/chat/completions"
            else:
                url = self.endpoint or "https://api.openai.com/v1/chat/completions"
            body = {
                "model": self.model,
                "messages": [{"role": "user", "content": prompt}],
                "temperature": 0.1,
            }
            headers = {"Authorization": f"Bearer {active_key}", "Content-Type": "application/json"}

        self.retry_budget.record_call()
        with self.bulkhead.enter():
            if self._client is not None:
                resp = self._client.post(url, json=body, headers=headers, timeout=self.timeout_seconds)
            else:
                with httpx.Client(timeout=self.timeout_seconds) as client:
                    resp = client.post(url, json=body, headers=headers)
            resp.raise_for_status()
            data = resp.json()

        if self.provider == "gemini":
            candidates = data.get("candidates") or []
            parts = ((candidates[0].get("content") or {}).get("parts") or []) if candidates else []
            text = str(parts[0].get("text", "")) if parts else ""
            tokens = int((data.get("usageMetadata") or {}).get("totalTokenCount") or 0)
            return text, tokens

        choices = data.get("choices") or []
        text = str((choices[0].get("message") or {}).get("content", "")) if choices else ""
        tokens = int((data.get("usage") or {}).get("total_tokens") or 0)
        return text, tokens

    def _call_provider(self, prompt: str) -> tuple[str, int]:
        last_exc: Exception | None = None
        for active_key in self._api_keys:
            try:
                return self._post_with_key(active_key, prompt)
            except (httpx.HTTPError, ValueError) as exc:
                last_exc = exc
        assert last_exc is not None
        raise last_exc

    def propose_step(self, context: dict[str, Any]) -> dict[str, Any]:
        if not self._has_valid_key():
            step = self.fallback.propose_step(context)
            step["degraded_mode"] = True
            step["fallback_reason"] = "LLM_API_KEY not configured; using RulesAdapter fallback"
            return step

        prompt = self._build_prompt(context)
        try:
            raw_text, tokens = self.breaker.call(self._call_provider, prompt)
            parsed = parse_llm_json(raw_text)
            self._last_error = None
            parsed.setdefault("degraded_mode", False)
            if tokens and not parsed.get("tokens"):
                parsed["tokens"] = tokens
            return parsed
        except (CircuitBreakerOpenError, httpx.HTTPError, ValueError, Exception) as exc:
            self._last_error = str(exc)
            step = self.fallback.propose_step(context)
            step["degraded_mode"] = True
            step["fallback_reason"] = f"LLM outage/error ({exc}); degraded to RulesAdapter"
            return step

    def health(self) -> tuple[bool, str]:
        if not self._has_valid_key():
            return False, "LLM_API_KEY missing; fallback to rules active"
        st = self.breaker.status()
        if st["state"] == "OPEN":
            return False, f"LLM circuit breaker OPEN ({st.get('last_error')})"
        if self._last_error:
            return False, f"LLM degraded: {self._last_error}"
        return True, f"LLM adapter ready ({self.provider}/{self.model})"
