"""GitHub REST API client for reading and creating real GitOps config commits."""
from __future__ import annotations

import base64
from datetime import datetime, timezone
import re
import subprocess
from typing import Any

import httpx

_GITHUB_API = "https://api.github.com"


def _github_headers(token: str = "") -> dict[str, str]:
    headers = {
        "Accept": "application/vnd.github+json",
        "User-Agent": "chabagan-ops-ai",
        "X-GitHub-Api-Version": "2022-11-28",
    }
    if token.strip():
        headers["Authorization"] = f"Bearer {token.strip()}"
    return headers


def fetch_github_commits(
    repo: str,
    *,
    limit: int = 6,
    token: str = "",
) -> tuple[str, list[dict[str, Any]]]:
    """Fetch recent commits from GitHub REST API with local git log fallback."""
    commits: list[dict[str, Any]] = []
    source_used = "github_api"
    try:
        resp = httpx.get(
            f"{_GITHUB_API}/repos/{repo}/commits",
            params={"per_page": limit},
            headers=_github_headers(token),
            timeout=5.0,
            follow_redirects=True,
        )
        if resp.status_code == 200:
            for item in resp.json()[:limit]:
                commit_obj = item.get("commit") or {}
                author_obj = commit_obj.get("author") or {}
                full_sha = str(item.get("sha", ""))
                commits.append(
                    {
                        "sha": full_sha[:8],
                        "full_sha": full_sha,
                        "message": str(commit_obj.get("message", "")).splitlines()[0],
                        "author": str(author_obj.get("name") or "unknown"),
                        "committed_at": str(author_obj.get("date") or ""),
                        "url": str(item.get("html_url") or f"https://github.com/{repo}/commit/{full_sha}"),
                        "source": "github_api",
                    }
                )
        else:
            source_used = "local_git_fallback"
    except Exception:
        source_used = "local_git_fallback"

    if not commits:
        try:
            proc = subprocess.run(
                ["git", "log", f"-n{limit}", "--pretty=format:%H|%an|%aI|%s"],
                capture_output=True,
                text=True,
                timeout=3,
                check=False,
            )
            for line in proc.stdout.splitlines():
                parts = line.split("|", 3)
                if len(parts) == 4:
                    full_sha = parts[0]
                    commits.append(
                        {
                            "sha": full_sha[:8],
                            "full_sha": full_sha,
                            "author": parts[1],
                            "committed_at": parts[2],
                            "message": parts[3],
                            "url": f"https://github.com/{repo}/commit/{full_sha}",
                            "source": "local_git",
                        }
                    )
        except Exception:
            pass

    return source_used, commits


def _ensure_branch_exists(
    client: httpx.Client,
    repo: str,
    branch: str,
    headers: dict[str, str],
) -> None:
    """Create target branch from the repository default branch if it does not exist."""
    ref_resp = client.get(f"{_GITHUB_API}/repos/{repo}/git/ref/heads/{branch}", headers=headers)
    if ref_resp.status_code == 200:
        return
    if ref_resp.status_code != 404:
        return

    repo_resp = client.get(f"{_GITHUB_API}/repos/{repo}", headers=headers)
    if repo_resp.status_code != 200:
        return
    default_branch = str(repo_resp.json().get("default_branch") or "main")

    base_ref = client.get(f"{_GITHUB_API}/repos/{repo}/git/ref/heads/{default_branch}", headers=headers)
    if base_ref.status_code != 200:
        return
    base_sha = (base_ref.json().get("object") or {}).get("sha")
    if not base_sha:
        return

    client.post(
        f"{_GITHUB_API}/repos/{repo}/git/refs",
        headers=headers,
        json={"ref": f"refs/heads/{branch}", "sha": base_sha},
    )


def create_gitops_config_commit(
    *,
    repo: str,
    branch: str,
    token: str,
    object_kind: str,
    object_name: str,
    field: str,
    previous_value: str,
    current_value: str,
    author: str,
) -> dict[str, Any] | None:
    """Push a real YAML config commit to GitHub and return commit metadata, or None on failure."""
    if not token.strip() or not repo.strip():
        return None

    safe_name = re.sub(r"[^a-zA-Z0-9._-]+", "-", object_name.strip()) or "mesh-config"
    path = f"deploy/gitops/{safe_name}.yaml"
    headers = _github_headers(token)

    try:
        with httpx.Client(timeout=10.0, follow_redirects=True) as client:
            _ensure_branch_exists(client, repo, branch, headers)

            existing_sha: str | None = None
            get_resp = client.get(
                f"{_GITHUB_API}/repos/{repo}/contents/{path}",
                params={"ref": branch},
                headers=headers,
            )
            if get_resp.status_code == 200:
                existing_sha = get_resp.json().get("sha")

            yaml_content = (
                f"# Managed by Cha-Bagan Ops AI GitOps integration\n"
                f"apiVersion: networking.istio.io/v1beta1\n"
                f"kind: {object_kind}\n"
                f"metadata:\n"
                f"  name: {object_name}\n"
                f"  annotations:\n"
                f"    chabagan.ops/author: \"{author}\"\n"
                f"    chabagan.ops/updated-at: \"{datetime.now(timezone.utc).isoformat()}\"\n"
                f"spec:\n"
                f"  {field}: {current_value}  # previous: {previous_value}\n"
            )
            encoded = base64.b64encode(yaml_content.encode("utf-8")).decode("ascii")
            body: dict[str, Any] = {
                "message": f"gitops: {object_name} {field} {previous_value} -> {current_value}",
                "content": encoded,
                "branch": branch,
            }
            if existing_sha:
                body["sha"] = existing_sha

            put_resp = client.put(
                f"{_GITHUB_API}/repos/{repo}/contents/{path}",
                headers=headers,
                json=body,
            )
            if put_resp.status_code not in (200, 201):
                return None

            commit_data = put_resp.json().get("commit") or {}
            full_sha = str(commit_data.get("sha") or "")
            if not full_sha:
                return None
            html_url = str(commit_data.get("html_url") or f"https://github.com/{repo}/commit/{full_sha}")
            return {
                "sha": full_sha[:8],
                "full_sha": full_sha,
                "html_url": html_url,
                "branch": branch,
                "path": path,
                "repo": repo,
            }
    except Exception:
        return None
