"""Configuration constants for the Phase 3D historical case retrieval engine."""

from __future__ import annotations

import os
from pathlib import Path

PACKAGE_DIR = Path(__file__).resolve().parent
V1_ARTIFACTS_DIR = PACKAGE_DIR / "artifacts"
ARTIFACTS_DIR = V1_ARTIFACTS_DIR / "v2"

SQLITE_DB_PATH = ARTIFACTS_DIR / "corpus.sqlite"
TFIDF_VECTORIZER_PATH = ARTIFACTS_DIR / "tfidf_vectorizer.joblib"
TFIDF_MATRIX_PATH = ARTIFACTS_DIR / "tfidf_matrix.npz"
BM25_MATRIX_PATH = ARTIFACTS_DIR / "bm25_matrix.npz"
BM25_F16_MATRIX_PATH = ARTIFACTS_DIR / "bm25_f16_matrix.npz"
BM25_META_PATH = ARTIFACTS_DIR / "bm25_meta.json"
PROV_VECTORIZER_PATH = ARTIFACTS_DIR / "provision_vectorizer.joblib"
PROV_MATRIX_PATH = ARTIFACTS_DIR / "provision_matrix.npz"
LSA_SVD_PATH = ARTIFACTS_DIR / "lsa_svd.joblib"
LSA_EMBEDDINGS_PATH = ARTIFACTS_DIR / "lsa_embeddings.npy"
INDEX_METADATA_PATH = ARTIFACTS_DIR / "index_metadata.json"
BENCHMARK_REPORT_PATH = ARTIFACTS_DIR / "retrieval_benchmark.json"

DEFAULT_DATASET_PATH = Path(
    os.environ.get("NYAYSATHI_DATASET_PATH", r"D:\Nyay-Sathi\case_files_total.csv")
)

RANDOM_STATE = 42
RETRIEVAL_SCHEMA_VERSION = "3d.1.0"

# Compact sparse & semantic index dimensions
WORD_TFIDF_MAX_FEATURES = 80000
MIN_DF = 3
MAX_DF = 0.85
LSA_COMPONENTS = 128

# Okapi BM25 parameters
BM25_K1 = 1.5
BM25_B = 0.75

# Hybrid blend weights (strictly for relevance ranking, never win probabilities)
HYBRID_WEIGHTS = {
    "bm25": 0.45,
    "tfidf": 0.30,
    "provision": 0.20,
    "semantic": 0.05,
}
COMPACT_BM25_PROV_WEIGHTS = {
    "bm25": 0.75,
    "provision": 0.25,
}

MIN_QUERY_LEN = 2
MAX_QUERY_LEN = 2000
DEFAULT_TOP_K = 10
MAX_TOP_K = 50
MIN_DEDUP_TEXT_LEN = 200

HISTORICAL_RETRIEVAL_DISCLAIMER = (
    "These are historical judgments retrieved by textual and legal-provision similarity. "
    "Similarity does not establish legal applicability, precedent status, or the likely outcome of "
    "another case. Verify the original judgment and consult a qualified legal professional."
)

