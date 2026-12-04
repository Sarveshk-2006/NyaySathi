"""Dataset loading, complete-metadata filtering, leakage stripping & grouped splitting (Phase 3C.2)."""

from __future__ import annotations

import hashlib
from dataclasses import dataclass
from pathlib import Path

import pandas as pd
from sklearn.model_selection import StratifiedGroupKFold

from .config import (
    ALLOWED_CASE_CATEGORIES,
    ALLOWED_FEATURE_COLUMNS,
    DEFAULT_DATASET_PATH,
    ID_COLUMN,
    LEAKAGE_COLUMNS,
    MIN_CASE_TYPE_SUPPORT,
    MIN_GROUP_TEXT_LEN,
    RANDOM_STATE,
    TARGET_COLUMN,
    TEMPORAL_CUTOFF_YEAR,
    UNSEEN_CATEGORY_TOKEN,
    VALID_LABELS,
)
from .preprocessing import (
    extract_judgment_year_for_audit,
    normalize_structured_value,
    sanitize_case_info,
)
from .validation import (
    assert_disjoint_splits,
    assert_no_leakage_columns,
    assert_valid_labels,
    validate_raw_dataset_schema,
)


@dataclass(frozen=True)
class DatasetBundle:
    """Leakage-free structured dataset splits and provenance statistics."""

    train_df: pd.DataFrame
    val_df: pd.DataFrame
    test_df: pd.DataFrame
    allowed_categories: tuple[str, ...]
    allowed_case_types: tuple[str, ...]
    audit_summary: dict[str, object]


def compute_file_sha256(path: Path, chunk_size: int = 8 * 1024 * 1024) -> str:
    """Compute SHA-256 checksum of dataset file for reproducibility provenance."""
    digest = hashlib.sha256()
    with path.open("rb") as handle:
        while chunk := handle.read(chunk_size):
            digest.update(chunk)
    return digest.hexdigest()


def _assign_group_id(case_id: str, audit_text: str) -> str:
    normalized = audit_text.lower().strip()
    if len(normalized) >= MIN_GROUP_TEXT_LEN:
        return "txt_" + hashlib.sha1(normalized.encode("utf-8")).hexdigest()[:16]
    return "id_" + case_id


def load_and_split_dataset(
    dataset_path: Path | str = DEFAULT_DATASET_PATH,
    compute_checksum: bool = True,
) -> DatasetBundle:
    """Load Jud-IPL CSV, neutralize missingness & text leaks, and split deterministically."""
    path = Path(dataset_path)
    if not path.exists():
        raise FileNotFoundError(f"Dataset file not found: {path}")

    header_df = pd.read_csv(path, encoding="utf-8", nrows=5)
    validate_raw_dataset_schema(header_df)

    # Read ONLY needed columns (`case_info` read temporarily for group hashing & temporal audit ONLY,
    # then dropped before returning modeling features).
    load_cols = [ID_COLUMN, TARGET_COLUMN, "case_info", *ALLOWED_FEATURE_COLUMNS]
    raw_df = pd.read_csv(path, encoding="utf-8", usecols=load_cols)
    raw_rows = int(len(raw_df))
    file_size_bytes = int(path.stat().st_size)

    df = raw_df.copy()
    df["judgment_year"] = df["case_info"].map(extract_judgment_year_for_audit)
    df["audit_text_clean"] = df["case_info"].map(sanitize_case_info)
    # Immediately drop raw `case_info` so it cannot reach downstream modeling frames.
    df = df.drop(columns=["case_info"])

    # Drop invalid/missing targets and missing IDs.
    df = df[df[TARGET_COLUMN].isin(VALID_LABELS) & df[ID_COLUMN].notna()].copy()
    rows_after_label_filter = int(len(df))

    # Deterministic deduplication by case ID (`name`).
    df = df.drop_duplicates(subset=[ID_COLUMN], keep="first").reset_index(drop=True)
    rows_after_id_dedup = int(len(df))
    assert_valid_labels(df[TARGET_COLUMN])

    # Normalize structured fields and isolate missingness artifacts (`case_type == NaN` is 100% Other).
    df["case_category_clean"] = df["case_category"].map(normalize_structured_value)
    df["case_type_clean"] = df["case_type"].map(normalize_structured_value)

    missing_ct_mask = df["case_type_clean"] == UNSEEN_CATEGORY_TOKEN
    missing_cc_mask = df["case_category_clean"] == UNSEEN_CATEGORY_TOKEN
    rows_missing_case_type_removed = int(missing_ct_mask.sum())
    rows_missing_case_category_removed = int((~missing_ct_mask & missing_cc_mask).sum())

    valid_meta_mask = (
        df["case_category_clean"].isin(ALLOWED_CASE_CATEGORIES)
        & (~missing_ct_mask)
    )
    df = df[valid_meta_mask].reset_index(drop=True)
    rows_after_missingness_filter = int(len(df))

    # Assign underlying-document group ID to guarantee related/duplicate cases never cross splits.
    df["group_id"] = [
        _assign_group_id(str(cid), txt)
        for cid, txt in zip(df[ID_COLUMN], df["audit_text_clean"])
    ]

    # Two-stage StratifiedGroupKFold (~71% train / ~14.3% val / ~14.3% test).
    sgkf_test = StratifiedGroupKFold(n_splits=7, shuffle=True, random_state=RANDOM_STATE)
    _, test_idx = next(sgkf_test.split(df, df[TARGET_COLUMN], df["group_id"]))
    test_mask = pd.Series(False, index=df.index)
    test_mask.iloc[test_idx] = True

    remain_df = df[~test_mask].reset_index(drop=True)
    test_df = df[test_mask].reset_index(drop=True)

    sgkf_val = StratifiedGroupKFold(n_splits=6, shuffle=True, random_state=RANDOM_STATE)
    train_idx, val_idx = next(sgkf_val.split(remain_df, remain_df[TARGET_COLUMN], remain_df["group_id"]))
    train_df = remain_df.iloc[train_idx].reset_index(drop=True)
    val_df = remain_df.iloc[val_idx].reset_index(drop=True)

    overlap_stats = assert_disjoint_splits(train_df, val_df, test_df)

    # Determine allowed OHE case_type categories strictly from training support >= MIN_CASE_TYPE_SUPPORT.
    tr_type_counts = train_df["case_type_clean"].value_counts()
    allowed_case_types = tuple(sorted(tr_type_counts[tr_type_counts >= MIN_CASE_TYPE_SUPPORT].index.tolist()))

    feature_cols = ["case_category_clean", "case_type_clean"]
    assert_no_leakage_columns(train_df[feature_cols], context="v2_train_features")

    excluded_cols_verified = [c for c in LEAKAGE_COLUMNS if c in header_df.columns]
    audit_summary: dict[str, object] = {
        "dataset_path": str(path),
        "file_size_bytes": file_size_bytes,
        "sha256": compute_file_sha256(path) if compute_checksum else "skipped",
        "raw_rows": raw_rows,
        "excluded_columns": excluded_cols_verified,
        "rows_after_label_filter": rows_after_label_filter,
        "rows_after_id_dedup": rows_after_id_dedup,
        "duplicate_name_rows_removed": rows_after_label_filter - rows_after_id_dedup,
        "rows_missing_case_type_removed": rows_missing_case_type_removed,
        "rows_missing_case_category_removed": rows_missing_case_category_removed,
        "final_modeled_rows": rows_after_missingness_filter,
        "unique_group_ids": int(df["group_id"].nunique()),
        "allowed_categories": list(ALLOWED_CASE_CATEGORIES),
        "allowed_case_types": list(allowed_case_types),
        "split_sizes": {
            "train": int(len(train_df)),
            "val": int(len(val_df)),
            "test": int(len(test_df)),
        },
        "class_distribution_full": df[TARGET_COLUMN].value_counts().to_dict(),
        "class_distribution_train": train_df[TARGET_COLUMN].value_counts().to_dict(),
        "class_distribution_val": val_df[TARGET_COLUMN].value_counts().to_dict(),
        "class_distribution_test": test_df[TARGET_COLUMN].value_counts().to_dict(),
        "overlap_verification": overlap_stats,
    }
    return DatasetBundle(
        train_df=train_df,
        val_df=val_df,
        test_df=test_df,
        allowed_categories=tuple(ALLOWED_CASE_CATEGORIES),
        allowed_case_types=allowed_case_types,
        audit_summary=audit_summary,
    )


def extract_temporal_audit_splits(
    bundle: DatasetBundle,
    cutoff_year: int = TEMPORAL_CUTOFF_YEAR,
) -> tuple[pd.DataFrame, pd.DataFrame] | None:
    """Create strict chronological train/eval subset on dated records (non-overlapping groups)."""
    combined = pd.concat([bundle.train_df, bundle.val_df, bundle.test_df], ignore_index=True)
    dated = combined[combined["judgment_year"].notna()].copy()
    if dated.empty:
        return None
    pre_df = dated[dated["judgment_year"] < cutoff_year].reset_index(drop=True)
    post_df = dated[dated["judgment_year"] >= cutoff_year].reset_index(drop=True)
    if len(pre_df) < 100 or len(post_df) < 100:
        return None
    pre_groups = set(pre_df["group_id"])
    post_df = post_df[~post_df["group_id"].isin(pre_groups)].reset_index(drop=True)
    return pre_df, post_df
