"""Compact v2 retrieval index builder: SQLite provenance store + float16 BM25 + Provisions."""

from __future__ import annotations

import argparse
import json
import sqlite3
import time
import zlib
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from scipy import sparse
from sklearn.decomposition import TruncatedSVD
from sklearn.feature_extraction.text import CountVectorizer, TfidfVectorizer
from sklearn.preprocessing import normalize

from .config import (
    ARTIFACTS_DIR,
    BM25_B,
    BM25_F16_MATRIX_PATH,
    BM25_K1,
    BM25_MATRIX_PATH,
    BM25_META_PATH,
    DEFAULT_DATASET_PATH,
    INDEX_METADATA_PATH,
    LSA_COMPONENTS,
    LSA_EMBEDDINGS_PATH,
    LSA_SVD_PATH,
    MAX_DF,
    MIN_DF,
    PROV_MATRIX_PATH,
    PROV_VECTORIZER_PATH,
    RANDOM_STATE,
    RETRIEVAL_SCHEMA_VERSION,
    SQLITE_DB_PATH,
    TFIDF_MATRIX_PATH,
    TFIDF_VECTORIZER_PATH,
    WORD_TFIDF_MAX_FEATURES,
)
from .data_loader import RetrievalDocument, compute_file_sha256, load_deduplicated_corpus


def _write_sqlite_corpus(db_path: Path, docs: list[RetrievalDocument]) -> None:
    if db_path.exists():
        db_path.unlink()

    conn = sqlite3.connect(str(db_path))
    try:
        conn.execute("PRAGMA journal_mode = OFF;")
        conn.execute("PRAGMA synchronous = OFF;")
        conn.execute(
            """
            CREATE TABLE documents (
                doc_id INTEGER PRIMARY KEY,
                case_id TEXT NOT NULL UNIQUE,
                title TEXT NOT NULL,
                title_source TEXT NOT NULL,
                court TEXT NOT NULL,
                court_provenance TEXT NOT NULL,
                court_verified INTEGER NOT NULL,
                judgment_date TEXT,
                judgment_year INTEGER,
                case_category TEXT NOT NULL,
                case_type TEXT NOT NULL,
                historical_outcome TEXT NOT NULL,
                citations_json TEXT NOT NULL,
                provisions_json TEXT NOT NULL,
                acts_json TEXT NOT NULL,
                provisions_tokens TEXT NOT NULL,
                source_url TEXT,
                text_hash TEXT NOT NULL,
                char_count INTEGER NOT NULL,
                case_info_zlib BLOB NOT NULL,
                judgement_zlib BLOB NOT NULL
            )
            """
        )

        rows = (
            (
                d.doc_id,
                d.case_id,
                d.title,
                d.title_source,
                d.court,
                d.court_provenance,
                1 if d.court_verified else 0,
                d.judgment_date,
                d.judgment_year,
                d.case_category,
                d.case_type,
                d.historical_outcome,
                json.dumps(d.citations),
                json.dumps(
                    {
                        "ipc_sections": d.provisions["ipc_sections"],
                        "crpc_sections": d.provisions["crpc_sections"],
                        "articles": d.provisions["articles"],
                        "sections": d.provisions["sections"],
                        "acts": d.provisions["acts"],
                    }
                ),
                json.dumps(d.provisions["acts"]),
                " ".join(d.provisions["canonical_tokens"]),
                d.source_url,
                d.text_hash,
                len(d.full_text),
                zlib.compress(d.case_info_text.encode("utf-8"), level=6),
                zlib.compress(d.judgement_text.encode("utf-8"), level=6),
            )
            for d in docs
        )
        conn.executemany(
            """
            INSERT INTO documents VALUES (
                ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
            )
            """,
            rows,
        )
        conn.execute("CREATE INDEX idx_category ON documents(case_category);")
        conn.execute("CREATE INDEX idx_case_type ON documents(case_type);")
        conn.execute("CREATE INDEX idx_year ON documents(judgment_year);")
        conn.execute("CREATE INDEX idx_outcome ON documents(historical_outcome);")
        conn.execute("CREATE INDEX idx_court_verified ON documents(court_verified);")
        conn.execute("CREATE INDEX idx_court_provenance ON documents(court_provenance);")
        conn.commit()
    finally:
        conn.close()


def _build_bm25_csr(
    tf_csr: sparse.csr_matrix,
    k1: float = BM25_K1,
    b: float = BM25_B,
) -> tuple[sparse.csr_matrix, float]:
    """Compute vectorized Okapi BM25 term-document CSR matrix cleanly."""
    tf = tf_csr.tocsr().astype(np.float32, copy=True)
    n_docs, n_terms = tf.shape
    doc_lens = np.asarray(tf.sum(axis=1)).ravel().astype(np.float32)
    avgdl = float(doc_lens.mean()) if n_docs > 0 else 1.0
    avgdl = avgdl if avgdl > 0 else 1.0
    dl_norm = doc_lens / avgdl

    df_counts = np.bincount(tf.indices, minlength=n_terms).astype(np.float32)
    idf = np.log((n_docs - df_counts + 0.5) / (df_counts + 0.5) + 1.0).astype(np.float32)

    row_idx = np.repeat(np.arange(n_docs, dtype=np.int32), np.diff(tf.indptr))
    tf_vals = tf.data
    denom = tf_vals + k1 * (1.0 - b + b * dl_norm[row_idx])
    tf.data = ((tf_vals * (k1 + 1.0)) / np.maximum(denom, 1e-6)) * idf[tf.indices]
    return tf, avgdl


def build_retrieval_index(
    dataset_path: Path | str = DEFAULT_DATASET_PATH,
    artifacts_dir: Path | str = ARTIFACTS_DIR,
    limit: int | None = None,
    compute_checksum: bool = True,
    compact: bool = True,
) -> dict[str, Any]:
    """Construct compact SQLite + sparse retrieval indexes cleanly."""
    out_dir = Path(artifacts_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    path = Path(dataset_path)

    t_total = time.perf_counter()
    print(f"[Phase 3E] Loading & deduplicating corpus from {path}...", flush=True)
    t0 = time.perf_counter()
    docs, stats = load_deduplicated_corpus(dataset_path=path, limit=limit)
    load_secs = round(time.perf_counter() - t0, 2)
    print(
        f"[Phase 3E] Deduplicated {stats.raw_rows} -> {stats.final_indexed_docs} unique judgments ({load_secs}s)",
        flush=True,
    )

    texts = [d.full_text for d in docs]
    prov_docs = [" ".join(d.provisions["canonical_tokens"]) for d in docs]

    print("[Phase 3E] Writing compressed SQLite corpus + provenance store...", flush=True)
    t0 = time.perf_counter()
    sqlite_path = out_dir / SQLITE_DB_PATH.name
    _write_sqlite_corpus(sqlite_path, docs)
    sqlite_secs = round(time.perf_counter() - t0, 2)
    print(f"  -> {sqlite_path.name}: {sqlite_path.stat().st_size:,} bytes ({sqlite_secs}s)", flush=True)

    print("[Phase 3E] Fitting Word(1,2) vocabulary & CountVectorizer...", flush=True)
    t0 = time.perf_counter()
    min_df_val = MIN_DF if len(docs) >= 200 else 1
    vocab_vec = CountVectorizer(
        ngram_range=(1, 2),
        min_df=min_df_val,
        max_df=MAX_DF,
        max_features=WORD_TFIDF_MAX_FEATURES,
        dtype=np.float32,
    )
    tf_csr = vocab_vec.fit_transform(texts).tocsr()
    vocab_secs = round(time.perf_counter() - t0, 2)
    print(f"  -> tf_csr shape={tf_csr.shape} nnz={tf_csr.nnz:,} ({vocab_secs}s)", flush=True)

    print("[Phase 3E] Building Okapi BM25 sparse matrix...", flush=True)
    t0 = time.perf_counter()
    bm25_mat, avgdl = _build_bm25_csr(tf_csr)
    bm25_secs = round(time.perf_counter() - t0, 2)

    if compact:
        bm25_f16 = bm25_mat.copy()
        bm25_f16.data = bm25_f16.data.astype(np.float16)
        sparse.save_npz(out_dir / BM25_F16_MATRIX_PATH.name, bm25_f16)
        bm25_dtype = "float16"
        bm25_shape = list(bm25_f16.shape)
        bm25_nnz = int(bm25_f16.nnz)
    else:
        sparse.save_npz(out_dir / BM25_MATRIX_PATH.name, bm25_mat)
        tfidf_vec = TfidfVectorizer(
            vocabulary=vocab_vec.vocabulary_,
            ngram_range=(1, 2),
            sublinear_tf=True,
            dtype=np.float32,
        )
        tfidf_mat = tfidf_vec.fit_transform(texts).tocsr()
        sparse.save_npz(out_dir / TFIDF_MATRIX_PATH.name, tfidf_mat)
        n_comp = min(LSA_COMPONENTS, max(2, tfidf_mat.shape[0] - 1), max(2, tfidf_mat.shape[1] - 1))
        svd = TruncatedSVD(n_components=n_comp, random_state=RANDOM_STATE)
        lsa_norm = normalize(svd.fit_transform(tfidf_mat), norm="l2", axis=1).astype(np.float16)
        joblib.dump(svd, out_dir / LSA_SVD_PATH.name, compress=3)
        np.save(out_dir / LSA_EMBEDDINGS_PATH.name, lsa_norm)
        bm25_dtype = "float32"
        bm25_shape = list(bm25_mat.shape)
        bm25_nnz = int(bm25_mat.nnz)

    print("[Phase 3E] Building canonical legal-provision matrix...", flush=True)
    t0 = time.perf_counter()
    prov_vec = CountVectorizer(
        token_pattern=r"[^\s]+",
        binary=True,
        min_df=2 if len(docs) >= 200 else 1,
        dtype=np.float32,
    )
    prov_mat = prov_vec.fit_transform(prov_docs).tocsr()
    prov_secs = round(time.perf_counter() - t0, 2)

    joblib.dump(vocab_vec, out_dir / TFIDF_VECTORIZER_PATH.name, compress=3)
    (out_dir / BM25_META_PATH.name).write_text(
        json.dumps({"k1": BM25_K1, "b": BM25_B, "avgdl": avgdl, "dtype": bm25_dtype, "compact": compact}, indent=2),
        encoding="utf-8",
    )
    joblib.dump(prov_vec, out_dir / PROV_VECTORIZER_PATH.name, compress=3)
    sparse.save_npz(out_dir / PROV_MATRIX_PATH.name, prov_mat)

    artifact_sizes = {
        f.name: int(f.stat().st_size)
        for f in out_dir.iterdir()
        if f.is_file() and f.name != INDEX_METADATA_PATH.name
    }
    total_bytes = sum(artifact_sizes.values())
    total_secs = round(time.perf_counter() - t_total, 2)

    metadata: dict[str, Any] = {
        "schema_version": RETRIEVAL_SCHEMA_VERSION,
        "index_profile": "compact_bm25_f16_provision" if compact else "full_hybrid",
        "built_at_utc": datetime.now(timezone.utc).isoformat(),
        "dataset_sha256": compute_file_sha256(path) if compute_checksum else "skipped",
        "corpus_stats": {
            "dataset_path": stats.dataset_path,
            "file_size_bytes": stats.file_size_bytes,
            "raw_rows": stats.raw_rows,
            "missing_name_rows_removed": stats.missing_name_rows_removed,
            "duplicate_name_rows_removed": stats.duplicate_name_rows_removed,
            "empty_text_rows_removed": stats.empty_text_rows_removed,
            "duplicate_fulltext_rows_removed": stats.duplicate_fulltext_rows_removed,
            "final_indexed_docs": stats.final_indexed_docs,
            "docs_with_explicit_title": stats.docs_with_explicit_title,
            "docs_with_verified_court": stats.docs_with_verified_court,
            "court_provenance_counts": stats.court_provenance_counts,
            "docs_with_explicit_date": stats.docs_with_explicit_date,
            "docs_with_citations": stats.docs_with_citations,
            "docs_with_verified_url": stats.docs_with_verified_url,
        },
        "index_specs": {
            "bm25_shape": bm25_shape,
            "bm25_nnz": bm25_nnz,
            "bm25_dtype": bm25_dtype,
            "provision_vocab_size": int(prov_mat.shape[1]),
        },
        "build_timings_seconds": {
            "load_and_dedup": load_secs,
            "sqlite_write": sqlite_secs,
            "vocab_tf_transform": vocab_secs,
            "bm25_build": bm25_secs,
            "provision_build": prov_secs,
            "total_seconds": total_secs,
        },
        "artifact_sizes_bytes": artifact_sizes,
        "total_index_bytes": total_bytes,
    }
    (out_dir / INDEX_METADATA_PATH.name).write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    # Record per-file SHA-256 manifest so container startup can validate completeness & integrity.
    runtime_files = [
        f for f in sorted(out_dir.iterdir(), key=lambda p: p.name)
        if f.is_file() and f.name not in ("artifact_checksums.json", "benchmark_v2_report.json", "retrieval_benchmark.json")
    ]
    checksums_manifest = {
        "schema_version": RETRIEVAL_SCHEMA_VERSION,
        "generated_at_utc": metadata["built_at_utc"],
        "files": {
            f.name: {
                "size_bytes": int(f.stat().st_size),
                "sha256": compute_file_sha256(f),
            }
            for f in runtime_files
        },
    }
    (out_dir / "artifact_checksums.json").write_text(json.dumps(checksums_manifest, indent=2), encoding="utf-8")

    print(
        f"[Phase 3E] Rebuilt {'compact v2' if compact else 'full'} index in {total_secs}s | "
        f"Total size: {total_bytes / (1024*1024):.2f} MiB",
        flush=True,
    )
    return metadata


def main() -> None:
    parser = argparse.ArgumentParser(description="Build NyaySathi compact historical retrieval index.")
    parser.add_argument("--dataset", type=str, default=str(DEFAULT_DATASET_PATH), help="Path to case_files_total.csv")
    parser.add_argument("--artifacts-dir", type=str, default=str(ARTIFACTS_DIR), help="Retrieval artifact directory")
    parser.add_argument("--limit", type=int, default=None, help="Optional row limit for test builds")
    parser.add_argument("--full", action="store_true", help="Build full redundant matrices (default is compact BM25+Prov)")
    args = parser.parse_args()
    build_retrieval_index(
        dataset_path=args.dataset,
        artifacts_dir=args.artifacts_dir,
        limit=args.limit,
        compact=not args.full,
    )


if __name__ == "__main__":
    main()
