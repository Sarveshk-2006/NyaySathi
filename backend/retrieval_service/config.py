"""Environment configuration for the standalone NyaySathi historical retrieval service."""

from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from backend.ml.case_retrieval.config import ARTIFACTS_DIR


def _parse_csv(raw: str, default: tuple[str, ...]) -> tuple[str, ...]:
    vals = [v.strip() for v in raw.split(",") if v.strip()]
    return tuple(vals) if vals else default


def _parse_bool(raw: str | None, default: bool) -> bool:
    if raw is None or not raw.strip():
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


@dataclass(frozen=True)
class RetrievalServiceSettings:
    artifacts_dir: Path
    firebase_project_id: str
    require_auth: bool
    check_revoked: bool
    cors_allowed_origins: tuple[str, ...]
    rate_limit_per_minute: int
    json_logs: bool = True


def load_settings() -> RetrievalServiceSettings:
    artifacts_raw = os.environ.get("RETRIEVAL_ARTIFACTS_DIR", "").strip()
    artifacts_dir = Path(artifacts_raw) if artifacts_raw else ARTIFACTS_DIR

    firebase_pid = (
        os.environ.get("FIREBASE_PROJECT_ID", "").strip()
        or os.environ.get("VITE_FIREBASE_PROJECT_ID", "").strip()
    )
    cors_origins = _parse_csv(
        os.environ.get("RETRIEVAL_CORS_ORIGINS", ""),
        ("http://localhost:8080", "http://127.0.0.1:8080", "https://nyaysathi-seven.vercel.app"),
    )
    require_auth = _parse_bool(os.environ.get("RETRIEVAL_REQUIRE_AUTH"), True)
    check_revoked = _parse_bool(os.environ.get("RETRIEVAL_CHECK_REVOKED"), False)
    json_logs = _parse_bool(os.environ.get("RETRIEVAL_JSON_LOGS"), True)
    try:
        rate_limit = max(5, min(300, int(os.environ.get("RETRIEVAL_RATE_LIMIT_PER_MIN", "40"))))
    except ValueError:
        rate_limit = 40

    return RetrievalServiceSettings(
        artifacts_dir=artifacts_dir,
        firebase_project_id=firebase_pid,
        require_auth=require_auth,
        check_revoked=check_revoked,
        cors_allowed_origins=cors_origins,
        rate_limit_per_minute=rate_limit,
        json_logs=json_logs,
    )

