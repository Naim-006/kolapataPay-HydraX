"""Remediation adapters (SimulatedCluster vs GitOps Saga via REMEDIATION_ADAPTER)."""
from __future__ import annotations

from typing import Literal

RemediationMode = Literal["simulated", "gitops"]


def resolve_remediation_mode(configured: str) -> RemediationMode:
    if configured not in ("simulated", "gitops"):
        raise ValueError(
            f"Unsupported REMEDIATION_ADAPTER: {configured!r} (expected 'simulated' or 'gitops')"
        )
    return configured  # type: ignore[return-value]
