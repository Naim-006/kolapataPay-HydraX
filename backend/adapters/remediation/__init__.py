"""Remediation adapters (SimulatedCluster vs GitOps Saga via REMEDIATION_ADAPTER)."""
from __future__ import annotations

from typing import Literal

from backend.adapters.remediation.gitops import GitOpsSagaAdapter
from backend.adapters.remediation.simulated import SimulatedClusterAdapter
from backend.domain.ports import RemediationPort

RemediationMode = Literal["simulated", "gitops"]


def resolve_remediation_mode(configured: str) -> RemediationMode:
    if configured not in ("simulated", "gitops"):
        raise ValueError(
            f"Unsupported REMEDIATION_ADAPTER: {configured!r} (expected 'simulated' or 'gitops')"
        )
    return configured  # type: ignore[return-value]


def build_remediation_adapter(configured: str) -> RemediationPort:
    mode = resolve_remediation_mode(configured)
    return GitOpsSagaAdapter() if mode == "gitops" else SimulatedClusterAdapter()
