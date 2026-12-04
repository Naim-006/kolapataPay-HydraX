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
        model: str = "gemini-2.5-flash",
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
        return bool(self.api_key and self.api_key.strip() and self.api_key.strip() != "CHANGE_ME")

    def _build_prompt(self, context: dict[str, Any]) -> str:
        # Pass only sanitized observations and strict schema contract
        safe_ctx = {
            "incident_id": context.get("incident_id"),
            "service": context.get("service"),
            "step_index": context.get("step_index", 0),
            "called_tools": context.get("called_tools", []),
            "known_evidence_ids": context.get("known_evidence_ids", []),
            "sanitized_summary": context.get("sanitized_summary", ""),
        }
        return (
            "You are an SRE Incident Commander assistant. Respond ONLY with a single JSON object. "
            "Either call an allowlisted tool {\"phase\":\"OBSERVE\",\"tool_name\":...,\"tool_args\":{...},\"reasoning_summary\":...} "
            "or return a final proposal {\"phase\":\"PLAN\",\"raw_output\":\"<JSON matching AgentProposalOutput>\",\"reasoning_summary\":...}. "
            f"Context: {json.dumps(safe_ctx)}"
        )

    def _call_provider(self, prompt: str) -> str:
        if self.provider == "gemini":
            url = self.endpoint or (
                f"https://generativelanguage.googleapis.com/v1beta/models/{self.model}:generateContent"
                f"?key={self.api_key}"
            )
            body = {"contents": [{"parts": [{"text": prompt}]}]}
            headers = {"Content-Type": "application/json"}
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
            headers = {"Authorization": f"Bearer {self.api_key}", "Content-Type": "application/json"}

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
            return str(parts[0].get("text", "")) if parts else ""
        choices = data.get("choices") or []
        return str((choices[0].get("message") or {}).get("content", "")) if choices else ""

    def propose_step(self, context: dict[str, Any]) -> dict[str, Any]:
        if not self._has_valid_key():
            step = self.fallback.propose_step(context)
            step["degraded_mode"] = True
            step["fallback_reason"] = "LLM_API_KEY not configured; using RulesAdapter fallback"
            return step

        prompt = self._build_prompt(context)
        try:
            raw_text = self.breaker.call(self._call_provider, prompt)
            parsed = parse_llm_json(raw_text)
            self._last_error = None
            parsed.setdefault("degraded_mode", False)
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
