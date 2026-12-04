"""Thread-safe compact historical case retriever (zero runtime CSV loading)."""

from __future__ import annotations

import gc
import json
import sqlite3
import time
import zlib
from functools import lru_cache
from pathlib import Path
from typing import Any

import joblib
import numpy as np
from scipy import sparse

from .cleaning import parse_query
from .data_loader import compute_file_sha256
from .config import (
    ARTIFACTS_DIR,
    BM25_F16_MATRIX_PATH,
    BM25_MATRIX_PATH,
    BM25_META_PATH,
    DEFAULT_TOP_K,
    HISTORICAL_RETRIEVAL_DISCLAIMER,
    INDEX_METADATA_PATH,
    LSA_EMBEDDINGS_PATH,
    LSA_SVD_PATH,
    MAX_TOP_K,
    PROV_MATRIX_PATH,
    PROV_VECTORIZER_PATH,
    SQLITE_DB_PATH,
    TFIDF_MATRIX_PATH,
    TFIDF_VECTORIZER_PATH,
)
from .explainability import build_match_explanation, extract_matching_excerpts
from .filters import RetrievalFilters, filter_candidate_doc_ids
from .ranking import VALID_RANKING_MODES, score_candidates

MAX_PAGINATION_OFFSET = 200
CHECKSUMS_FILENAME = "artifact_checksums.json"


def verify_index_artifacts(artifacts_dir: Path, verify_checksums: bool = True) -> dict[str, Any]:
    """Verify all required retrieval artifacts exist cleanly and match recorded SHA-256 digests."""
    if not artifacts_dir.exists() or not artifacts_dir.is_dir():
        raise FileNotFoundError(
            "Configured retrieval index directory is missing. Verify RETRIEVAL_ARTIFACTS_DIR and packaged index files."
        )

    required_common = (
        SQLITE_DB_PATH.name,
        BM25_META_PATH.name,
        PROV_MATRIX_PATH.name,
        PROV_VECTORIZER_PATH.name,
        TFIDF_VECTORIZER_PATH.name,
        INDEX_METADATA_PATH.name,
    )
    missing: list[str] = []
    for fname in required_common:
        fpath = artifacts_dir / fname
        if not fpath.exists() or fpath.stat().st_size <= 0:
            missing.append(fname)

    has_f16 = (artifacts_dir / BM25_F16_MATRIX_PATH.name).exists() and (artifacts_dir / BM25_F16_MATRIX_PATH.name).stat().st_size > 0
    has_f32 = (artifacts_dir / BM25_MATRIX_PATH.name).exists() and (artifacts_dir / BM25_MATRIX_PATH.name).stat().st_size > 0
    if not has_f16 and not has_f32:
        missing.append(BM25_F16_MATRIX_PATH.name)

    if missing:
        raise FileNotFoundError(
            f"Retrieval index incomplete in configured directory (missing or empty: {', '.join(missing)})."
        )

    checksum_path = artifacts_dir / CHECKSUMS_FILENAME
    manifest: dict[str, Any] = {}
    if verify_checksums and checksum_path.exists():
        manifest = json.loads(checksum_path.read_text(encoding="utf-8"))
        files_map = manifest.get("files", {})
        if not isinstance(files_map, dict) or not files_map:
            raise ValueError("Retrieval index checksum manifest is malformed.")
        for fname, entry in files_map.items():
            target = artifacts_dir / fname
            if not target.exists():
                raise FileNotFoundError(f"Retrieval index file missing during checksum audit: {fname}.")
            expected_size = int(entry.get("size_bytes", -1))
            if expected_size >= 0 and int(target.stat().st_size) != expected_size:
                raise ValueError(f"Retrieval index size check failed for artifact: {fname}.")
            expected_hash = str(entry.get("sha256", "")).strip().lower()
            if expected_hash and compute_file_sha256(target) != expected_hash:
                raise ValueError(f"Retrieval index SHA-256 verification failed for artifact: {fname}.")

    return manifest


class CaseRetriever:
    """High-speed hybrid/BM25 historical judgment retriever reading pre-built compact indexes."""

    def __init__(self, artifacts_dir: Path | str = ARTIFACTS_DIR, verify_checksums: bool = True) -> None:
        self.artifacts_dir = Path(artifacts_dir)
        verify_index_artifacts(self.artifacts_dir, verify_checksums=verify_checksums)
        self.sqlite_path = self.artifacts_dir / SQLITE_DB_PATH.name

        self.tfidf_vec = joblib.load(self.artifacts_dir / TFIDF_VECTORIZER_PATH.name)
        f16_path = self.artifacts_dir / BM25_F16_MATRIX_PATH.name
        f32_path = self.artifacts_dir / BM25_MATRIX_PATH.name
        if f16_path.exists():
            # Convert compact float16 matrix to CSC once at startup and free CSR immediately
            # so per-query scoring avoids dense upcasting and minimizes peak RAM on Cloud Run.
            raw_bm25 = sparse.load_npz(f16_path)
            self.bm25_mat = raw_bm25.tocsc()
            del raw_bm25
            gc.collect()
            self.compact_mode = True
        elif f32_path.exists():
            self.bm25_mat = sparse.load_npz(f32_path).tocsr()
            self.compact_mode = False
        else:
            raise FileNotFoundError("BM25 sparse matrix artifact not found in configured directory.")

        self.prov_vec = joblib.load(self.artifacts_dir / PROV_VECTORIZER_PATH.name)
        self.prov_mat = sparse.load_npz(self.artifacts_dir / PROV_MATRIX_PATH.name).tocsr()

        tfidf_mat_path = self.artifacts_dir / TFIDF_MATRIX_PATH.name
        svd_path = self.artifacts_dir / LSA_SVD_PATH.name
        lsa_path = self.artifacts_dir / LSA_EMBEDDINGS_PATH.name

        self.tfidf_mat = sparse.load_npz(tfidf_mat_path).tocsr() if tfidf_mat_path.exists() else None
        self.svd = joblib.load(svd_path) if svd_path.exists() else None
        self.lsa_norm = np.load(lsa_path).astype(np.float32) if lsa_path.exists() else None

        self.default_mode = "bm25_prov" if self.compact_mode else "hybrid"

        meta_path = self.artifacts_dir / INDEX_METADATA_PATH.name
        self.metadata: dict[str, Any] = (
            json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
        )

    def _open_db(self) -> sqlite3.Connection:
        conn = sqlite3.connect(f"file:{self.sqlite_path}?mode=ro", uri=True)
        conn.row_factory = sqlite3.Row
        return conn

    def search(
        self,
        query: str,
        top_k: int = DEFAULT_TOP_K,
        filters: RetrievalFilters | None = None,
        mode: str | None = None,
        offset: int = 0,
    ) -> dict[str, Any]:
        """Execute ranked historical case retrieval with verified metadata, pagination & explainability."""
        if isinstance(top_k, bool) or not isinstance(top_k, int) or top_k < 1 or top_k > MAX_TOP_K:
            raise ValueError(f"`top_k` must be an integer between 1 and {MAX_TOP_K}.")
        if isinstance(offset, bool) or not isinstance(offset, int) or offset < 0 or offset > MAX_PAGINATION_OFFSET:
            raise ValueError(f"`offset` must be an integer between 0 and {MAX_PAGINATION_OFFSET}.")

        effective_mode = mode if mode is not None else self.default_mode
        if effective_mode not in VALID_RANKING_MODES:
            raise ValueError(f"`mode` must be one of {VALID_RANKING_MODES}")

        t0 = time.perf_counter()
        parsed = parse_query(query)

        conn = self._open_db()
        try:
            allowed_ids = filter_candidate_doc_ids(conn, filters)
            page = score_candidates(
                parsed_query=parsed,
                tfidf_vec=self.tfidf_vec,
                tfidf_mat=self.tfidf_mat,
                bm25_mat=self.bm25_mat,
                prov_vec=self.prov_vec,
                prov_mat=self.prov_mat,
                svd=self.svd,
                lsa_norm=self.lsa_norm,
                allowed_doc_ids=allowed_ids,
                mode=effective_mode,
                top_k=top_k,
                offset=offset,
            )

            results: list[dict[str, Any]] = []
            if page.candidates:
                doc_id_list = [cand.doc_id for cand in page.candidates]
                placeholders = ",".join("?" for _ in doc_id_list)
                rows = conn.execute(
                    f"SELECT * FROM documents WHERE doc_id IN ({placeholders})",
                    doc_id_list,
                ).fetchall()
                by_id = {int(r["doc_id"]): dict(r) for r in rows}

                for rank_idx, cand in enumerate(page.candidates, start=offset + 1):
                    row = by_id[cand.doc_id]
                    ci_text = zlib.decompress(row["case_info_zlib"]).decode("utf-8", errors="replace")
                    jd_text = zlib.decompress(row["judgement_zlib"]).decode("utf-8", errors="replace")
                    full_lower = (ci_text + " " + jd_text).lower()

                    provisions = json.loads(row["provisions_json"])
                    citations = json.loads(row["citations_json"])
                    excerpts = extract_matching_excerpts(
                        case_info_text=ci_text,
                        judgement_text=jd_text,
                        query_terms=parsed.content_terms,
                    )
                    explanation = build_match_explanation(
                        parsed_query=parsed,
                        doc_row=row,
                        bm25_score=cand.bm25_score,
                        tfidf_score=cand.tfidf_score,
                        provision_score=cand.provision_score,
                        semantic_score=cand.semantic_score,
                        ranking_mode=effective_mode,
                        full_text_lower=full_lower,
                    )
                    provenance_cat = row.get("court_provenance") or (
                        "Verified Supreme Court" if bool(row["court_verified"]) else "Court unclear"
                    )

                    results.append(
                        {
                            "rank": rank_idx,
                            "doc_id": cand.doc_id,
                            "case_id": row["case_id"],
                            "title": row["title"],
                            "title_source": row["title_source"],
                            "court": row["court"],
                            "court_verified": bool(row["court_verified"]),
                            "court_provenance": provenance_cat,
                            "judgment_date": row["judgment_date"],
                            "judgment_year": row["judgment_year"],
                            "case_category": row["case_category"],
                            "case_type": row["case_type"],
                            "legal_provisions": provisions,
                            "citations": citations,
                            "historical_outcome": row["historical_outcome"],
                            "historical_outcome_note": (
                                f"Decided historical disposition: {row['historical_outcome']} (record outcome, not a prediction)"
                            ),
                            "relevance_score": cand.score,
                            "score_type": f"{effective_mode}_relevance_score",
                            "matching_excerpts": excerpts,
                            "explanation": explanation,
                            "source_url": row["source_url"],
                            "source_attribution": {
                                "dataset": "Jud-IPL (case_files_total.csv)",
                                "case_identifier": row["case_id"],
                                "source_url_status": "Unavailable in source dataset (no external URL provided)",
                            },
                        }
                    )
        finally:
            conn.close()

        latency_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        return {
            "query": parsed.normalized_query,
            "parsed_terms": list(parsed.content_terms),
            "detected_provisions": parsed.provisions,
            "ranking_mode": effective_mode,
            "total_indexed_docs": int(self.bm25_mat.shape[0]),
            "filtered_candidate_count": len(allowed_ids) if allowed_ids is not None else int(self.bm25_mat.shape[0]),
            "total_matches": page.total_matches,
            "offset": offset,
            "top_k": top_k,
            "has_more": (offset + len(results)) < page.total_matches,
            "returned_count": len(results),
            "latency_ms": latency_ms,
            "disclaimer": HISTORICAL_RETRIEVAL_DISCLAIMER,
            "results": results,
        }


@lru_cache(maxsize=1)
def get_default_retriever() -> CaseRetriever:
    """Cached thread-safe singleton pointing to active v2 compact artifacts."""
    return CaseRetriever()


def search_historical_cases(
    query: str,
    top_k: int = DEFAULT_TOP_K,
    filters: RetrievalFilters | None = None,
    mode: str | None = None,
    offset: int = 0,
) -> dict[str, Any]:
    """Convenience search entrypoint."""
    return get_default_retriever().search(
        query=query,
        top_k=top_k,
        filters=filters,
        mode=mode,
        offset=offset,
    )
