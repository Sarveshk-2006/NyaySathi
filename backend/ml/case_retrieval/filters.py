"""Structured metadata and statutory filters for historical case search."""

from __future__ import annotations

import re
import sqlite3
from dataclasses import dataclass
from typing import Any


class InvalidFilterError(ValueError):
    """Raised when a retrieval filter value is malformed or out of valid domain range."""


@dataclass(frozen=True)
class RetrievalFilters:
    """Optional structured filters applied strictly via verified indexed columns."""

    case_category: str | None = None
    case_type: str | None = None
    ipc_section: str | None = None
    article: str | None = None
    act_name: str | None = None
    court: str | None = None
    court_provenance: str | None = None
    court_only_verified: bool = False
    year_from: int | None = None
    year_to: int | None = None
    historical_outcome: str | None = None


def _normalize_opt(val: object, field_name: str) -> str | None:
    if val is None:
        return None
    if not isinstance(val, str):
        raise InvalidFilterError(f"Filter `{field_name}` must be a string or None.")
    s = " ".join(val.strip().lower().split())
    if not s or s == "all":
        return None
    return s


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _validate_non_wildcard_text(val: str, field_name: str) -> str:
    # Reject inputs composed solely of LIKE wildcards / punctuation.
    stripped = re.sub(r"[%_\s\\.,;:\-]+", "", val)
    if not stripped:
        raise InvalidFilterError(f"Filter `{field_name}` must contain alphanumeric search characters.")
    return val


def _parse_year(val: object, field_name: str) -> int | None:
    if val is None:
        return None
    if isinstance(val, bool) or not isinstance(val, int):
        raise InvalidFilterError(f"Filter `{field_name}` must be an integer year between 1900 and 2100.")
    if val < 1900 or val > 2100:
        raise InvalidFilterError(f"Filter `{field_name}` out of range (1900-2100).")
    return val


def filter_candidate_doc_ids(conn: sqlite3.Connection, filters: RetrievalFilters | None) -> set[int] | None:
    """Return matching `doc_id` set using SQLite indexes, or None if no filters are active."""
    if filters is None:
        return None

    clauses: list[str] = []
    params: list[Any] = []

    cat = _normalize_opt(filters.case_category, "case_category")
    if cat:
        clauses.append("case_category = ?")
        params.append(cat)

    ctype = _normalize_opt(filters.case_type, "case_type")
    if ctype:
        clauses.append("case_type = ?")
        params.append(ctype)

    outcome = _normalize_opt(filters.historical_outcome, "historical_outcome")
    if outcome:
        clauses.append("LOWER(historical_outcome) = ?")
        params.append(outcome)

    court_q = _normalize_opt(filters.court, "court")
    if court_q:
        _validate_non_wildcard_text(court_q, "court")
        clauses.append("LOWER(court) LIKE ? ESCAPE '\\'")
        params.append(f"%{_escape_like(court_q)}%")

    prov_q = _normalize_opt(filters.court_provenance, "court_provenance")
    if prov_q:
        clauses.append("LOWER(court_provenance) = ?")
        params.append(prov_q)

    if filters.court_only_verified:
        clauses.append("court_verified = 1")

    y_from = _parse_year(filters.year_from, "year_from")
    y_to = _parse_year(filters.year_to, "year_to")
    if y_from is not None and y_to is not None and y_from > y_to:
        raise InvalidFilterError("`year_from` cannot exceed `year_to`.")

    if y_from is not None:
        clauses.append("judgment_year IS NOT NULL AND judgment_year >= ?")
        params.append(y_from)

    if y_to is not None:
        clauses.append("judgment_year IS NOT NULL AND judgment_year <= ?")
        params.append(y_to)

    ipc_q = _normalize_opt(filters.ipc_section, "ipc_section")
    if ipc_q:
        _validate_non_wildcard_text(ipc_q, "ipc_section")
        num_m = re.search(r"(\d{1,3}[a-z]?)", ipc_q, re.I)
        token = f"ipc_{num_m.group(1).lower()}" if num_m else ipc_q
        clauses.append("LOWER(provisions_tokens) LIKE ? ESCAPE '\\'")
        params.append(f"%{_escape_like(token)}%")

    art_q = _normalize_opt(filters.article, "article")
    if art_q:
        _validate_non_wildcard_text(art_q, "article")
        num_m = re.search(r"(\d{1,3}[a-z]?)", art_q, re.I)
        token = f"art_{num_m.group(1).lower()}" if num_m else art_q
        clauses.append("LOWER(provisions_tokens) LIKE ? ESCAPE '\\'")
        params.append(f"%{_escape_like(token)}%")

    act_q = _normalize_opt(filters.act_name, "act_name")
    if act_q:
        _validate_non_wildcard_text(act_q, "act_name")
        clauses.append("LOWER(acts_json) LIKE ? ESCAPE '\\'")
        params.append(f"%{_escape_like(act_q)}%")

    if not clauses:
        return None

    sql = "SELECT doc_id FROM documents WHERE " + " AND ".join(clauses)
    rows = conn.execute(sql, params).fetchall()
    return {int(r[0]) for r in rows}
