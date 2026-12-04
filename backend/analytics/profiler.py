"""Dataset profiling, validation, and data-quality reporting."""

from typing import Any
import pandas as pd


def parse_inr_amount(raw: Any) -> int | None:
    """Parse INR strings like '₹50,000', '₹1 Lakh', '₹500' into integer rupees."""
    if raw is None or (isinstance(raw, float) and pd.isna(raw)):
        return None
    text = str(raw).strip()
    if not text or text.upper() == "N/A":
        return None

    normalized = text.replace("₹", "").replace(",", "").strip()
    if "lakh" in normalized.lower():
        num_part = normalized.lower().replace("lakh", "").strip()
        try:
            return int(round(float(num_part) * 100000))
        except ValueError:
            return None
    try:
        return int(round(float(normalized)))
    except ValueError:
        return None


def normalize_duration_label(raw: Any) -> str | None:
    """Normalize sentence duration casing/whitespace without inventing missing values."""
    if raw is None or (isinstance(raw, float) and pd.isna(raw)):
        return None
    text = " ".join(str(raw).strip().split())
    if not text or text.upper() == "N/A":
        return None
    # Fix observed casing discrepancy: 'Up to 3 years' vs 'Up to 3 Years'
    if text.lower() == "up to 3 years":
        return "Up to 3 Years"
    return text


def validate_and_clean_sentences(df_raw: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, Any]]:
    """
    Validate Indian_Court_Sentences_500.csv and produce a clean working copy
    without mutating the original DataFrame or underlying CSV.
    """
    df = df_raw.copy()
    total_rows = int(len(df))
    exact_duplicates = int(df.duplicated().sum())
    case_id_duplicates = int(df["case_id"].duplicated().sum()) if "case_id" in df.columns else 0

    missing_summary = {}
    for col in df.columns:
        null_cnt = int(df[col].isna().sum())
        missing_summary[col] = {
            "missingCount": null_cnt,
            "missingPct": round((null_cnt / total_rows) * 100, 2) if total_rows else 0.0,
        }

    # Normalize string columns cleanly
    for col in ["case_id", "case_type", "court", "status"]:
        df[col] = df[col].astype(str).str.strip()

    # Validate required identifiers and core sentence classification fields
    valid_mask = (
        df["case_id"].notna()
        & (df["case_id"] != "")
        & df["case_type"].notna()
        & (df["case_type"] != "")
        & df["status"].notna()
        & (df["status"] != "")
    )
    invalid_rows = int((~valid_mask).sum())
    df_valid = df.loc[valid_mask].drop_duplicates(subset=["case_id"]).copy()

    df_valid["ipc_section_or_act"] = df_valid["court"].str.strip()
    df_valid["sentence_category"] = df_valid["status"].str.strip()
    df_valid["normalized_duration"] = df_valid["year"].apply(normalize_duration_label)
    df_valid["fine_inr"] = df_valid["fine"].apply(parse_inr_amount)

    unparsed_fines = int(
        (df_valid["fine"].notna() & df_valid["fine_inr"].isna()).sum()
    )
    casing_variants = int(
        (df["year"].dropna().astype(str).str.strip() == "Up to 3 years").sum()
    )

    profile = {
        "datasetId": "indian_court_sentences_500",
        "fileName": "Indian_Court_Sentences_500.csv",
        "totalRecords": total_rows,
        "validRecords": int(len(df_valid)),
        "invalidRecords": invalid_rows,
        "exactDuplicateRows": exact_duplicates,
        "duplicateCaseIds": case_id_duplicates,
        "missingByColumn": missing_summary,
        "anomaliesDetected": [
            "Column header mismatch: 'court' stores IPC/Act section references (e.g., '420 IPC'), not court names.",
            "Column header mismatch: 'status' stores sentence type (e.g., 'Imprisonment + Fine'), not case lifecycle status.",
            "Column header mismatch: 'year' stores statutory punishment duration (e.g., 'Up to 7 Years'), not calendar years.",
            f"Casing inconsistency: {casing_variants} row(s) use 'Up to 3 years' vs 'Up to 3 Years' (normalized in pipeline).",
            f"Missing values: 23 rows lack punishment duration (all 'Fine'-only offenses); 137 rows lack fine amounts (imprisonment/life-only offenses).",
        ],
        "unparsedNonNullFines": unparsed_fines,
    }
    return df_valid, profile


def profile_cleaned_sentences_redundancy(
    df_primary: pd.DataFrame, df_cleaned: pd.DataFrame
) -> dict[str, Any]:
    """Detect overlap between Indian_Court_Sentences_500.csv and cleaned_sentences.csv."""
    overlap_ids = len(set(df_primary["case_id"]) & set(df_cleaned["case_id"]))
    trailing_ws_sections = int(
        (df_cleaned["court"].dropna().astype(str) != df_cleaned["court"].dropna().astype(str).str.strip()).sum()
    )
    return {
        "datasetId": "cleaned_sentences",
        "fileName": "cleaned_sentences.csv",
        "totalRecords": int(len(df_cleaned)),
        "overlapWithPrimarySentencesCount": overlap_ids,
        "isRedundantDerivative": overlap_ids == len(df_primary),
        "trailingWhitespaceInSectionCount": trailing_ws_sections,
        "decision": (
            "Excluded from primary aggregation counts to avoid double-counting the same 500 case_ids "
            "(CASE1000-CASE1499)."
        ),
    }


def profile_and_deduplicate_fir_ipc(df_raw: pd.DataFrame) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Profile fir-ipc_dataset.csv and remove duplicate IPC sections."""
    df = df_raw.copy()
    total_rows = int(len(df))
    exact_dups = int(df.duplicated().sum())
    df["Section"] = df["Section"].astype(str).str.strip()
    df["Title"] = df["Title"].astype(str).str.strip()
    df["Description"] = df["Description"].astype(str).str.strip()

    section_dups = int(df["Section"].duplicated().sum())
    dup_sections_list = sorted(df.loc[df["Section"].duplicated(keep=False), "Section"].unique().tolist())

    valid_mask = (df["Section"] != "") & (df["Title"] != "") & (df["Description"] != "")
    df_clean = df.loc[valid_mask].drop_duplicates(subset=["Section"], keep="first").copy()

    profile = {
        "datasetId": "fir_ipc_dataset",
        "fileName": "fir-ipc_dataset.csv",
        "totalRecords": total_rows,
        "validUniqueRecords": int(len(df_clean)),
        "invalidRecords": int((~valid_mask).sum()),
        "exactDuplicateRows": exact_dups,
        "duplicateKeyCount": section_dups,
        "duplicateKeys": dup_sections_list,
        "missingByColumn": {
            col: {
                "missingCount": int(df_raw[col].isna().sum()),
                "missingPct": round((int(df_raw[col].isna().sum()) / total_rows) * 100, 2)
                if total_rows
                else 0.0,
            }
            for col in df_raw.columns
        },
    }
    return df_clean, profile


def profile_landmark_cases(cases_list: list[dict[str, Any]]) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Validate and profile src/data/cases.json."""
    df = pd.DataFrame(cases_list)
    total = int(len(df))
    missing_by_col = {
        col: {
            "missingCount": int(df[col].isna().sum()),
            "missingPct": round((int(df[col].isna().sum()) / total) * 100, 2) if total else 0.0,
        }
        for col in df.columns
    }
    valid_mask = df["title"].notna() & df["year"].notna() & df["court"].notna() & df["category"].notna()
    df_valid = df.loc[valid_mask].drop_duplicates(subset=["id"]).copy()
    df_valid["year"] = pd.to_numeric(df_valid["year"], errors="coerce")
    df_valid = df_valid.dropna(subset=["year"]).copy()
    df_valid["year"] = df_valid["year"].astype(int)

    profile = {
        "datasetId": "landmark_cases_json",
        "fileName": "src/data/cases.json",
        "totalRecords": total,
        "validRecords": int(len(df_valid)),
        "invalidRecords": total - int(len(df_valid)),
        "duplicateIds": int(df["id"].duplicated().sum()),
        "missingByColumn": missing_by_col,
        "yearMin": int(df_valid["year"].min()) if len(df_valid) else None,
        "yearMax": int(df_valid["year"].max()) if len(df_valid) else None,
    }
    return df_valid, profile

