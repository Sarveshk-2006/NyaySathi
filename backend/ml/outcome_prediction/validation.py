"""Schema, input, and anti-leakage validators for Phase 3C.2 v2 modeling & inference."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence

import pandas as pd

from .config import (
    ALLOWED_FEATURE_COLUMNS,
    ID_COLUMN,
    LEAKAGE_COLUMNS,
    MAX_INF_TEXT_LEN,
    MIN_GROUP_TEXT_LEN,
    PREPROCESSED_FEATURE_COLUMNS,
    SHORT_TEXT_WARNING_LEN,
    TARGET_COLUMN,
    UNSEEN_CATEGORY_TOKEN,
    VALID_LABELS,
)


class SchemaValidationError(ValueError):
    """Raised when dataset or feature DataFrame violates required schema or leakage rules."""


class InputValidationError(ValueError):
    """Raised when prediction input fails structural or content validation."""


@dataclass(frozen=True)
class InferenceInput:
    """Validated structured payload ready for v2 pipeline inference (never includes text)."""

    case_category: str
    case_type: str
    warnings: tuple[str, ...] = ()


def validate_raw_dataset_schema(df: pd.DataFrame) -> None:
    """Ensure raw CSV contains required ID, target, case_info (for group/temporal audit), and structured fields."""
    required = {ID_COLUMN, TARGET_COLUMN, "case_info", *ALLOWED_FEATURE_COLUMNS}
    missing = sorted(required - set(df.columns))
    if missing:
        raise SchemaValidationError(f"Dataset is missing required columns: {missing}")


def assert_no_leakage_columns(df: pd.DataFrame, context: str = "modeling") -> None:
    """Strictly reject any excluded text/post-judgment/target column from v2 model feature matrices."""
    forbidden = set(LEAKAGE_COLUMNS) | {TARGET_COLUMN, ID_COLUMN, "group_id", "judgment_year"}
    present = sorted(forbidden & set(df.columns))
    if present:
        raise SchemaValidationError(
            f"Leakage guard triggered in {context}: forbidden columns present: {present}"
        )


def validate_feature_columns(columns: Iterable[str]) -> None:
    """Verify exact approved structured feature columns for v2 matrices."""
    col_set = set(columns)
    expected = set(PREPROCESSED_FEATURE_COLUMNS)
    if col_set != expected:
        missing = sorted(expected - col_set)
        extra = sorted(col_set - expected)
        raise SchemaValidationError(
            f"v2 feature frame must match {sorted(expected)}; missing={missing}, extra={extra}"
        )
    assert_no_leakage_columns(pd.DataFrame(columns=list(col_set)), context="feature_columns")


def assert_valid_labels(series: pd.Series) -> None:
    """Verify target labels match the canonical 3-class set."""
    observed = set(series.dropna().unique())
    unexpected = sorted(observed - set(VALID_LABELS))
    if unexpected:
        raise SchemaValidationError(f"Unexpected target labels: {unexpected}")


def assert_disjoint_splits(
    train_df: pd.DataFrame,
    val_df: pd.DataFrame,
    test_df: pd.DataFrame,
) -> dict[str, int]:
    """Verify zero ID overlap, zero group_id overlap, and zero >=40-char text overlap across splits."""
    splits: Sequence[tuple[str, pd.DataFrame]] = (
        ("train", train_df),
        ("val", val_df),
        ("test", test_df),
    )
    id_sets = {name: set(part[ID_COLUMN].astype(str)) for name, part in splits}
    group_sets = {name: set(part["group_id"].astype(str)) for name, part in splits}

    text_col = "audit_text_clean" if "audit_text_clean" in train_df.columns else None
    text_sets = (
        {
            name: {
                t
                for t in part[text_col].astype(str).str.lower().str.strip()
                if len(t) >= MIN_GROUP_TEXT_LEN
            }
            for name, part in splits
        }
        if text_col
        else {name: set() for name, _ in splits}
    )

    overlap_stats: dict[str, int] = {}
    pairs = (("train", "val"), ("train", "test"), ("val", "test"))
    for left, right in pairs:
        id_overlap = len(id_sets[left] & id_sets[right])
        group_overlap = len(group_sets[left] & group_sets[right])
        text_overlap = len(text_sets[left] & text_sets[right])
        overlap_stats[f"{left}_{right}_id_overlap"] = id_overlap
        overlap_stats[f"{left}_{right}_group_overlap"] = group_overlap
        overlap_stats[f"{left}_{right}_text_overlap"] = text_overlap
        if id_overlap > 0 or group_overlap > 0 or text_overlap > 0:
            raise SchemaValidationError(
                f"Split leakage detected between {left} and {right}: "
                f"id={id_overlap}, group={group_overlap}, text={text_overlap}"
            )
    return overlap_stats


def _coerce_optional_str(value: object, field_name: str) -> str:
    if value is None:
        return ""
    if isinstance(value, bool) or not isinstance(value, str):
        raise InputValidationError(f"`{field_name}` must be a string or None.")
    cleaned = " ".join(value.strip().lower().split())
    if cleaned in ("", "unknown", "nan", "none", "null", "na"):
        return ""
    return cleaned


def validate_inference_payload(
    case_category: object = None,
    case_type: object = None,
    case_info: object = None,
) -> InferenceInput:
    """Validate structured pre-judgment inputs for v2 without passing unstructured text to model."""
    cat = _coerce_optional_str(case_category, "case_category")
    ctype = _coerce_optional_str(case_type, "case_type")

    text_str: str | None = None
    if case_info is not None:
        if not isinstance(case_info, str):
            raise InputValidationError("`case_info` when provided must be a string.")
        text_str = case_info.strip()[:MAX_INF_TEXT_LEN]

    if not cat and not ctype:
        raise InputValidationError(
            "At least one structured pre-judgment field (`case_category` or `case_type`) must be provided."
        )

    warnings: list[str] = []
    if not cat:
        warnings.append(
            "Missing or unknown `case_category`; treated neutrally with all-zero indicator (no missingness shortcut)."
        )
    if not ctype:
        warnings.append(
            "Missing or unknown `case_type`; treated neutrally with all-zero indicator (no 'unknown' -> Other shortcut)."
        )

    if text_str is not None:
        if len(text_str) == 0:
            warnings.append("Empty `case_info` provided; v2 relies solely on verified structured fields.")
        elif len(text_str) < SHORT_TEXT_WARNING_LEN:
            warnings.append(
                f"Short `case_info` ({len(text_str)} chars) ignored; v2 excludes unstructured `case_info` to avoid judgment leakage."
            )
        else:
            warnings.append(
                "Unstructured `case_info` text excluded by Phase 3C.2 policy; prediction reflects category/type priors only."
            )

    return InferenceInput(
        case_category=cat if cat else UNSEEN_CATEGORY_TOKEN,
        case_type=ctype if ctype else UNSEEN_CATEGORY_TOKEN,
        warnings=tuple(warnings),
    )
