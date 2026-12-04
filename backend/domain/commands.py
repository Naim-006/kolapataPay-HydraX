"""Pure-stdlib Command & GitOps Saga models with reverse compensations (R5, R11)."""
from __future__ import annotations

from dataclasses import dataclass, field
import difflib
import hashlib
from typing import Any


@dataclass(frozen=True)
class CommandSpec:
    idempotency_key: str
    action_type: str
    target: str
    parameters: dict[str, Any] = field(default_factory=dict)
    dry_run: bool = False


@dataclass(frozen=True)
class SagaStepRecord:
    step_name: str
    status: str  # pending | completed | failed | compensated
    detail: str


@dataclass(frozen=True)
class GitOpsSagaResult:
    saga_status: str  # synced | awaiting_ci | failed_compensated
    steps: list[SagaStepRecord]
    compensations_run: list[str]
    pr_ref: str | None = None
    sync_confirmed: bool = False
    error_reason: str | None = None


def run_gitops_saga_workflow(
    *,
    spec: CommandSpec,
    safety_passed: bool,
    human_approved: bool,
    ci_passed: bool = True,
    sync_succeeded: bool = True,
    field_conflict_detected: bool = False,
) -> GitOpsSagaResult:
    """Execute GitOps Saga steps and run reverse compensations on failure."""
    steps: list[SagaStepRecord] = []
    compensations: list[str] = []

    if not safety_passed:
        return GitOpsSagaResult(
            saga_status="failed_compensated",
            steps=[SagaStepRecord("safety_chain", "failed", "Blocked by safety chain")],
            compensations_run=[],
            error_reason="Safety chain rejected remediation",
        )
    steps.append(SagaStepRecord("safety_chain", "completed", "All 8 safety guards passed"))

    if field_conflict_detected:
        steps.append(SagaStepRecord("open_revert_pr", "failed", "Field-level conflict with newer emergency commit"))
        return GitOpsSagaResult(
            saga_status="failed_compensated",
            steps=steps,
            compensations_run=["abort_pr_creation"],
            error_reason="Revert conflict detected; selective manual patch required",
        )

    pr_ref = f"PR-revert-{spec.idempotency_key[:12]}"
    steps.append(SagaStepRecord("open_revert_pr", "completed", f"Opened {pr_ref} against {spec.target}"))

    if spec.dry_run:
        return GitOpsSagaResult(
            saga_status="awaiting_ci",
            steps=steps,
            compensations_run=[],
            pr_ref=pr_ref,
            sync_confirmed=False,
        )

    if not human_approved or not ci_passed:
        reason = "Human approval missing" if not human_approved else "CI check failed on revert PR"
        steps.append(SagaStepRecord("approval_and_ci", "failed", reason))
        steps.append(SagaStepRecord("close_revert_pr", "compensated", f"Closed {pr_ref} cleanly"))
        compensations.append(f"close_pr:{pr_ref}")
        return GitOpsSagaResult(
            saga_status="failed_compensated",
            steps=steps,
            compensations_run=compensations,
            pr_ref=pr_ref,
            error_reason=reason,
        )
    steps.append(SagaStepRecord("approval_and_ci", "completed", "Human approval and CI checks passed"))

    if not sync_succeeded:
        steps.append(SagaStepRecord("confirm_gitops_sync", "failed", "GitOps sync failed or prior revision broken"))
        steps.append(SagaStepRecord("revert_pr_merge", "compensated", f"Marked {pr_ref} superseded; released lock"))
        compensations.extend(["release_sync_lock", f"mark_pr_failed:{pr_ref}"])
        return GitOpsSagaResult(
            saga_status="failed_compensated",
            steps=steps,
            compensations_run=compensations,
            pr_ref=pr_ref,
            sync_confirmed=False,
            error_reason="GitOps sync failed; escalate without infinite retry loop",
        )

    steps.append(SagaStepRecord("confirm_gitops_sync", "completed", "Controller synced target state cleanly"))
    return GitOpsSagaResult(
        saga_status="synced",
        steps=steps,
        compensations_run=[],
        pr_ref=pr_ref,
        sync_confirmed=True,
    )


def _nested_yaml_lines(field_path: str, value: str, indent: int = 2) -> list[str]:
    parts = [p for p in field_path.split(".") if p] or ["value"]
    lines: list[str] = []
    for idx, key in enumerate(parts):
        pad = " " * (indent + idx * 2)
        if idx == len(parts) - 1:
            lines.append(f"{pad}{key}: {value}")
        else:
            lines.append(f"{pad}{key}:")
    return lines


def render_mesh_resource_yaml(
    *,
    object_kind: str,
    object_name: str,
    field_path: str,
    value: str,
    commit_sha: str | None = None,
    namespace: str = "payments",
) -> str:
    """Render deterministic Istio/Kubernetes YAML for simulated infra/mesh config state."""
    kind = object_kind or "DestinationRule"
    name = object_name or "payments-api"
    api_version = (
        "networking.istio.io/v1beta1"
        if kind in {"DestinationRule", "VirtualService", "EnvoyFilter"}
        else "v1"
    )
    lines = [
        f"apiVersion: {api_version}",
        f"kind: {kind}",
        "metadata:",
        f"  name: {name}",
        f"  namespace: {namespace}",
    ]
    if commit_sha:
        lines.extend(["  annotations:", f'    gitops.kolapatapay.demo/commit: "{commit_sha}"'])
    lines.append("spec:")
    if kind == "DestinationRule":
        lines.append(f"  host: {name}.{namespace}.svc.cluster.local")
    lines.extend(_nested_yaml_lines(field_path or "config.value", str(value)))
    return "\n".join(lines) + "\n"


def build_revert_pr_artifact(
    *,
    target: str,
    object_kind: str,
    object_name: str,
    field_path: str,
    from_value: str,
    to_value: str,
    reverted_commit_sha: str | None,
    pr_ref: str,
    idempotency_key: str,
) -> dict[str, Any]:
    """Generate unified YAML diff & revert commit metadata for GitOps Saga execution."""
    slug_kind = (object_kind or "resource").lower().replace("/", "-")
    slug_name = (object_name or target).lower().replace("/", "-")
    file_path = f"infra/mesh/{slug_kind}-{slug_name}.yaml"
    revert_sha = hashlib.sha256(
        f"{idempotency_key}|{target}|{field_path}|{to_value}".encode("utf-8")
    ).hexdigest()[:7]

    before_yaml = render_mesh_resource_yaml(
        object_kind=object_kind,
        object_name=object_name,
        field_path=field_path,
        value=from_value or "current",
        commit_sha=reverted_commit_sha,
    )
    after_yaml = render_mesh_resource_yaml(
        object_kind=object_kind,
        object_name=object_name,
        field_path=field_path,
        value=to_value or "restored",
        commit_sha=revert_sha,
    )
    diff_lines = list(
        difflib.unified_diff(
            before_yaml.splitlines(keepends=True),
            after_yaml.splitlines(keepends=True),
            fromfile=f"a/{file_path}",
            tofile=f"b/{file_path}",
            lineterm="\n",
        )
    )
    return {
        "pr_ref": pr_ref,
        "pr_title": f"revert({slug_name}): restore {field_path or 'config'} {from_value} -> {to_value}",
        "branch": f"gitops/revert-{slug_name}-{revert_sha}",
        "file_path": file_path,
        "repo_path": file_path,
        "object_kind": object_kind,
        "object_name": object_name,
        "field": field_path,
        "field_path": field_path,
        "from_value": from_value,
        "to_value": to_value,
        "reverted_commit_sha": reverted_commit_sha,
        "revert_commit_sha": revert_sha,
        "before_yaml": before_yaml,
        "after_yaml": after_yaml,
        "restored_yaml": after_yaml,
        "diff_unified": "".join(diff_lines),
    }
