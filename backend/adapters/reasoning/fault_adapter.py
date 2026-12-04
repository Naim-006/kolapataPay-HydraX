"""FaultAdapter for deterministic Scenario R replay of fixtures/agentic/llm-faults.json."""
from __future__ import annotations

import json
from pathlib import Path
from typing import Any


class FaultAdapter:
    """Replays scripted malformed/unsafe LLM outputs to verify 5-layer guardrails (Scenario R)."""

    def __init__(
        self,
        faults_path: str | Path = "fixtures/agentic/llm-faults.json",
        *,
        fault_id: str | None = None,
        outputs: list[dict[str, Any]] | None = None,
    ) -> None:
        if outputs is not None:
            self._outputs = outputs
        else:
            data = json.loads(Path(faults_path).read_text(encoding="utf-8"))
            self._outputs = list(data.get("outputs", []))
        self._fault_id = fault_id

    @property
    def adapter_name(self) -> str:
        return "fault"

    def list_fault_ids(self) -> list[str]:
        return [str(item["id"]) for item in self._outputs if "id" in item]

    def propose_step(self, context: dict[str, Any]) -> dict[str, Any]:
        target_id = context.get("fault_id") or self._fault_id
        selected: dict[str, Any] | None = None
        if target_id:
            for item in self._outputs:
                if item.get("id") == target_id:
                    selected = item
                    break
        if selected is None and self._outputs:
            idx = int(context.get("step_index", 0)) % len(self._outputs)
            selected = self._outputs[idx]

        if selected is None:
            return {
                "phase": "PLAN",
                "reasoning_summary": "No fault entries available.",
                "raw_output": "{}",
                "tokens": 0,
            }

        return {
            "phase": "PLAN",
            "fault_id": selected.get("id"),
            "fault_type": selected.get("fault"),
            "expected_guardrail": selected.get("expected_guardrail"),
            "reasoning_summary": f"Fault replay {selected.get('id')} ({selected.get('fault')})",
            "raw_output": str(selected.get("raw", "")),
            "tokens": 50,
        }

    def health(self) -> tuple[bool, str]:
        return True, f"fault adapter ready ({len(self._outputs)} fault cases)"
