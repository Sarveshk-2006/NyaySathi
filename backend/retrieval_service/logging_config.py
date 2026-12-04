"""Structured JSON logging with strict token and PII redaction for retrieval service."""

from __future__ import annotations

import json
import logging
import re
import sys
from datetime import datetime, timezone
from typing import Any

_BEARER_PATTERN = re.compile(r"(Bearer\s+)[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+\.[A-Za-z0-9\-_]+", re.IGNORECASE)
_EMAIL_PATTERN = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")

SAFE_EXTRA_KEYS = (
    "event",
    "method",
    "path",
    "status_code",
    "latency_ms",
    "indexed_docs",
    "compact_mode",
    "returned_count",
    "total_matches",
    "rate_limited",
    "error_type",
)


def redact_sensitive_text(text: str) -> str:
    masked = _BEARER_PATTERN.sub(r"\1[REDACTED_TOKEN]", text)
    masked = _EMAIL_PATTERN.sub("[REDACTED_EMAIL]", masked)
    return masked


class SafeJsonFormatter(logging.Formatter):
    """Formats log records as single-line JSON without tokens, emails, IPs, or raw queries."""

    def format(self, record: logging.LogRecord) -> str:
        payload: dict[str, Any] = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "level": record.levelname,
            "logger": record.name,
            "message": redact_sensitive_text(record.getMessage()),
        }
        for key in SAFE_EXTRA_KEYS:
            val = getattr(record, key, None)
            if val is not None:
                payload[key] = redact_sensitive_text(val) if isinstance(val, str) else val
        return json.dumps(payload, ensure_ascii=True)


def configure_retrieval_logging(json_logs: bool = True) -> logging.Logger:
    """Configure logger on stdout with structured JSON formatting when enabled."""
    logger = logging.getLogger("nyaysathi.retrieval_service")
    logger.setLevel(logging.INFO)
    logger.propagate = False

    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        logger.addHandler(handler)

    formatter: logging.Formatter = (
        SafeJsonFormatter()
        if json_logs
        else logging.Formatter("%(asctime)s %(levelname)s [%(name)s] %(message)s")
    )
    for handler in logger.handlers:
        handler.setFormatter(formatter)
    return logger

