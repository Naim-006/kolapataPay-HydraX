"""AST-based Hexagonal Architecture boundary test.

Fails if any file under backend/domain/ imports non-stdlib or infrastructure libraries.
"""
from __future__ import annotations

import ast
import sys
from pathlib import Path

DOMAIN_DIR = Path(__file__).resolve().parent.parent / "backend" / "domain"

FORBIDDEN_ROOTS = {
    "fastapi",
    "starlette",
    "pydantic",
    "pydantic_settings",
    "sqlalchemy",
    "psycopg",
    "psycopg2",
    "alembic",
    "httpx",
    "requests",
    "aiohttp",
    "urllib3",
    "google",
    "openai",
    "groq",
    "anthropic",
    "opentelemetry",
    "git",
    "kubernetes",
    "prometheus_client",
    "yaml",
}


def _allowed_stdlib() -> set[str]:
    return set(sys.stdlib_module_names) | {"__future__", "backend"}


def test_domain_has_zero_infrastructure_imports() -> None:
    assert DOMAIN_DIR.exists(), f"Missing domain directory: {DOMAIN_DIR}"
    py_files = sorted(DOMAIN_DIR.rglob("*.py"))
    assert py_files, "No Python files found under backend/domain/"

    allowed = _allowed_stdlib()
    violations: list[str] = []

    for path in py_files:
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    root = alias.name.split(".", 1)[0]
                    if root in FORBIDDEN_ROOTS or root not in allowed:
                        violations.append(f"{path.name}:{node.lineno} imports '{alias.name}'")
            elif isinstance(node, ast.ImportFrom):
                if node.module is None:
                    continue
                root = node.module.split(".", 1)[0]
                if root in FORBIDDEN_ROOTS or root not in allowed:
                    violations.append(f"{path.name}:{node.lineno} imports from '{node.module}'")
                if root == "backend" and not node.module.startswith("backend.domain"):
                    violations.append(
                        f"{path.name}:{node.lineno} domain must not import non-domain module '{node.module}'"
                    )

    assert not violations, "Hexagonal domain boundary violations found:\n" + "\n".join(violations)
