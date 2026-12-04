"""Audit sanitization and Phase 3C.2 leakage-corrected structured feature preparation."""

from __future__ import annotations

import re
from typing import Any

import pandas as pd

from .config import UNSEEN_CATEGORY_TOKEN
from .validation import assert_no_leakage_columns, validate_feature_columns

# Legacy regex helpers retained for audit verification & leakage detection tests.
_DATE_OF_JUDGMENT_DDMMYYYY = re.compile(
    r"\bdate\s+of\s+judgment\s*[:\-]?\s*\d{1,2}[/\-.]\d{1,2}[/\-.]\d{2,4}\b",
    re.IGNORECASE,
)
_DATE_OF_JUDGMENT_BARE = re.compile(r"\bdate\s+of\s+judgment\b[^a-z\n]{0,20}", re.IGNORECASE)
_CITATOR_BLOCK = re.compile(
    r"\bcitator\s+info\b.*?(?=\b(?:act|headnote|judgment|order)\b|$)",
    re.IGNORECASE | re.DOTALL,
)
_CITATION_BLOCK = re.compile(
    r"\bcitation\b.*?(?=\b(?:citator\s+info|act|headnote|judgment|order)\b|$)",
    re.IGNORECASE | re.DOTALL,
)
_TRAILING_MARKER = re.compile(
    r"\b(?:headnote|judgment|j\s+u\s+d\s+g\s+m\s+e\s+n\s+t|order)\b\s*1\.?\s*$",
    re.IGNORECASE,
)
_BARE_HEADNOTE_HEADER = re.compile(r"\bheadnote\b", re.IGNORECASE)
_WHITESPACE = re.compile(r"\s+")

_JUDGMENT_YEAR_RE = re.compile(
    r"date\s+of\s+judgment\s*[:\-]?\s*\d{1,2}[/\-.]\d{1,2}[/\-.]((?:19|20)\d{2})",
    re.IGNORECASE,
)

# Verdict/disposition phrases detected by Phase 3C.1 audit (used by regression tests).
VERDICT_LEAKAGE_PATTERN = re.compile(
    r"\b(?:"
    r"appeal\s+(?:is\s+|was\s+|stands\s+|hereby\s+|accordingly\s+)?(?:allowed|dismissed|disposed)"
    r"|writ\s+petition\s+(?:is\s+|was\s+)?(?:allowed|dismissed)"
    r"|we\s+(?:hereby\s+)?(?:allow|dismiss|hold)"
    r"|disposed\s+of\s+accordingly"
    r")\b",
    re.IGNORECASE,
)


def extract_judgment_year_for_audit(text: Any) -> float | None:
    """Extract judgment year solely for offline chronological robustness audit (never a feature)."""
    if not isinstance(text, str) or not text:
        return None
    match = _JUDGMENT_YEAR_RE.search(text)
    if not match:
        return None
    year = int(match.group(1))
    return float(year) if 1950 <= year <= 2026 else None


def sanitize_case_info(text: Any) -> str:
    """Header cleanup helper used only for duplicate group hashing in data_loader."""
    if text is None or (isinstance(text, float) and pd.isna(text)):
        return ""
    s = str(text)
    low = s.lower()
    if "date of judgment" in low:
        s = _DATE_OF_JUDGMENT_DDMMYYYY.sub(" ", s)
        s = _DATE_OF_JUDGMENT_BARE.sub(" ", s)
    if "citator" in low:
        s = _CITATOR_BLOCK.sub(" ", s)
    if "citation" in low:
        s = _CITATION_BLOCK.sub(" ", s)
    if "headnote" in low or "judgment" in low or "order" in low or "j u d g m e n t" in low:
        s = _TRAILING_MARKER.sub(" ", s)
        if "headnote" in low:
            s = _BARE_HEADNOTE_HEADER.sub(" ", s)
    return _WHITESPACE.sub(" ", s).strip()


def contains_verdict_leakage(text: Any) -> bool:
    """Return True if raw string contains direct Supreme Court verdict/disposition clauses."""
    if not isinstance(text, str) or not text:
        return False
    return bool(VERDICT_LEAKAGE_PATTERN.search(text))


def normalize_structured_value(value: Any, default: str = UNSEEN_CATEGORY_TOKEN) -> str:
    """Normalize structured category/type strings without emitting an 'unknown' shortcut category."""
    if value is None or (isinstance(value, float) and pd.isna(value)):
        return default
    cleaned = _WHITESPACE.sub(" ", str(value)).strip().lower()
    if cleaned in ("", "unknown", "nan", "none", "null", "na"):
        return default
    return cleaned


def build_feature_frame(df: pd.DataFrame) -> pd.DataFrame:
    """Construct verified Phase 3C.2 structured feature frame, completely excluding `case_info`."""
    out = pd.DataFrame(index=df.index)
    if {"case_category_clean", "case_type_clean"}.issubset(df.columns):
        out["case_category_clean"] = df["case_category_clean"].map(normalize_structured_value)
        out["case_type_clean"] = df["case_type_clean"].map(normalize_structured_value)
    else:
        out["case_category_clean"] = df["case_category"].map(normalize_structured_value)
        out["case_type_clean"] = df["case_type"].map(normalize_structured_value)
    validate_feature_columns(out.columns)
    assert_no_leakage_columns(out, context="build_feature_frame")
    return out
