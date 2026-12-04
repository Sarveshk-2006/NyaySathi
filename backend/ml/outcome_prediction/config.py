"""Configuration constants for NyaySathi outcome prediction (Phase 3C.2 Leakage-Corrected v2)."""

from __future__ import annotations

import os
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent

# Preserve Phase 3C v1 artifacts untouched for scientific comparison.
V1_ARTIFACTS_DIR = PACKAGE_DIR / "artifacts"
V1_MODEL_PATH = V1_ARTIFACTS_DIR / "outcome_pipeline.joblib"
V1_METADATA_PATH = V1_ARTIFACTS_DIR / "model_metadata.json"
V1_EVAL_REPORT_PATH = V1_ARTIFACTS_DIR / "evaluation_report.json"

# Active Phase 3C.2 corrected model artifact location.
ARTIFACTS_DIR = V1_ARTIFACTS_DIR / "v2"
DEFAULT_MODEL_PATH = ARTIFACTS_DIR / "outcome_pipeline.joblib"
DEFAULT_METADATA_PATH = ARTIFACTS_DIR / "model_metadata.json"
DEFAULT_EVAL_REPORT_PATH = ARTIFACTS_DIR / "evaluation_report.json"
DEFAULT_FEATURE_SCHEMA_PATH = ARTIFACTS_DIR / "feature_schema.json"

DEFAULT_DATASET_PATH = Path(
    os.environ.get("NYAYSATHI_DATASET_PATH", r"D:\Nyay-Sathi\case_files_total.csv")
)

RANDOM_STATE = 42
SCHEMA_VERSION = "3c2.2.0"

ID_COLUMN = "name"
TARGET_COLUMN = "label"
VALID_LABELS = ("Accepted", "Rejected", "Other")

# Verified strictly pre-judgment structured fields approved for v2 primary modeling.
# Note: `case_info` is excluded from primary model features because in Jud-IPL it is a
# truncated judgment document ([:5000]) without separable pre-judgment facts vs operative orders.
ALLOWED_FEATURE_COLUMNS = ("case_category", "case_type")
PREPROCESSED_FEATURE_COLUMNS = ("case_category_clean", "case_type_clean")

# Explicitly allowed non-missing pre-judgment categories (no "unknown" shortcut token).
ALLOWED_CASE_CATEGORIES = ("civil", "criminal")
MIN_CASE_TYPE_SUPPORT = 15

# Columns strictly prohibited from entering v2 model feature matrices.
LEAKAGE_COLUMNS = (
    "Unnamed: 0",
    "judgement",
    "proof_sentence",
    "tokens",
    "sentences",
    "case_info",
    "case_info_clean",
)

# Minimum character length for grouping duplicate underlying texts during train/val/test splitting.
MIN_GROUP_TEXT_LEN = 40

TEMPORAL_CUTOFF_YEAR = 2005  # Separate chronological check on dated subset (pre-2005 vs 2005+)
MIN_INF_TEXT_LEN = 10
MAX_INF_TEXT_LEN = 20000
SHORT_TEXT_WARNING_LEN = 50
UNSEEN_CATEGORY_TOKEN = "__UNSEEN_OR_MISSING__"
