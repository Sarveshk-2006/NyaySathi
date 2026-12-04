"""Multi-signal sparse & semantic ranking functions (strictly similarity, never outcome probability)."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Mapping

import numpy as np
from scipy import sparse
from sklearn.preprocessing import normalize

from .cleaning import ParsedQuery
from .config import COMPACT_BM25_PROV_WEIGHTS, HYBRID_WEIGHTS

VALID_RANKING_MODES = ("bm25_prov", "hybrid", "bm25", "tfidf", "semantic_lsa")


@dataclass(frozen=True)
class RankedCandidate:
    doc_id: int
    score: float
    bm25_score: float
    tfidf_score: float
    provision_score: float
    semantic_score: float


@dataclass(frozen=True)
class RankingPage:
    candidates: list[RankedCandidate]
    total_matches: int


def _safe_minmax(arr: np.ndarray) -> np.ndarray:
    if arr.size == 0:
        return arr
    hi = float(np.max(arr))
    if hi <= 1e-12:
        return np.zeros_like(arr, dtype=np.float32)
    return np.clip(arr / hi, 0.0, 1.0).astype(np.float32)


def score_candidates(
    parsed_query: ParsedQuery,
    tfidf_vec,
    bm25_mat: sparse.csr_matrix,
    prov_vec,
    prov_mat: sparse.csr_matrix,
    tfidf_mat: sparse.csr_matrix | None = None,
    svd=None,
    lsa_norm: np.ndarray | None = None,
    allowed_doc_ids: set[int] | None = None,
    mode: str = "bm25_prov",
    top_k: int = 10,
    offset: int = 0,
    weights: Mapping[str, float] = HYBRID_WEIGHTS,
) -> RankingPage:
    """Score corpus documents for query relevance and return paginated deterministic candidates."""
    if mode not in VALID_RANKING_MODES:
        raise ValueError(f"Unknown ranking mode '{mode}'; choose from {VALID_RANKING_MODES}")

    n_docs = bm25_mat.shape[0]
    if n_docs == 0 or (allowed_doc_ids is not None and len(allowed_doc_ids) == 0):
        return RankingPage(candidates=[], total_matches=0)

    q_text = parsed_query.normalized_query
    q_tfidf = tfidf_vec.transform([q_text])
    q_bin = (q_tfidf > 0).astype(np.float32)

    if sparse.isspmatrix_csc(bm25_mat):
        bm25_raw = np.zeros(n_docs, dtype=np.float32)
        for col in q_bin.indices:
            start = int(bm25_mat.indptr[col])
            end = int(bm25_mat.indptr[col + 1])
            if end > start:
                np.add.at(
                    bm25_raw,
                    bm25_mat.indices[start:end],
                    bm25_mat.data[start:end].astype(np.float32),
                )
    else:
        bm25_raw = (bm25_mat @ q_bin.T).toarray().ravel().astype(np.float32)

    if tfidf_mat is not None and mode in ("tfidf", "hybrid", "semantic_lsa"):
        tfidf_raw = (tfidf_mat @ q_tfidf.T).toarray().ravel().astype(np.float32)
    else:
        tfidf_raw = np.zeros(n_docs, dtype=np.float32)

    q_provs = parsed_query.provisions["canonical_tokens"]
    if q_provs:
        q_prov_vec = prov_vec.transform([" ".join(q_provs)])
        prov_hits = (prov_mat @ q_prov_vec.T).toarray().ravel().astype(np.float32)
        prov_norm = np.clip(prov_hits / max(1, len(q_provs)), 0.0, 1.0)
    else:
        prov_norm = np.zeros(n_docs, dtype=np.float32)

    if svd is not None and lsa_norm is not None and mode in ("hybrid", "semantic_lsa"):
        q_lsa_raw = svd.transform(q_tfidf)
        q_lsa = normalize(q_lsa_raw, norm="l2", axis=1).astype(np.float32).ravel()
        semantic_raw = np.clip((lsa_norm @ q_lsa).astype(np.float32), 0.0, 1.0)
    else:
        semantic_raw = np.zeros(n_docs, dtype=np.float32)

    if allowed_doc_ids is not None:
        mask = np.zeros(n_docs, dtype=bool)
        mask[list(allowed_doc_ids)] = True
        eligible_indices = np.flatnonzero(mask)
    else:
        eligible_indices = np.arange(n_docs, dtype=np.int32)

    if eligible_indices.size == 0:
        return RankingPage(candidates=[], total_matches=0)

    tf_sub = tfidf_raw[eligible_indices]
    bm_sub = bm25_raw[eligible_indices]
    pr_sub = prov_norm[eligible_indices]
    sm_sub = semantic_raw[eligible_indices]

    tf_cal = _safe_minmax(tf_sub)
    bm_cal = _safe_minmax(bm_sub)
    sm_cal = _safe_minmax(sm_sub)

    if mode == "tfidf":
        if tfidf_mat is None:
            raise ValueError("`tfidf` mode requires full TF-IDF matrix artifacts.")
        final_sub = tf_sub
    elif mode == "bm25":
        final_sub = bm_sub
    elif mode == "semantic_lsa":
        if svd is None or lsa_norm is None:
            raise ValueError("`semantic_lsa` mode requires LSA embeddings artifacts.")
        final_sub = sm_sub
    elif mode == "bm25_prov":
        w_bm = float(COMPACT_BM25_PROV_WEIGHTS["bm25"])
        w_pr = float(COMPACT_BM25_PROV_WEIGHTS["provision"]) if q_provs else 0.0
        final_sub = (w_bm * bm_cal + w_pr * pr_sub) / max(w_bm + w_pr, 1e-6)
    else:
        if tfidf_mat is None or svd is None or lsa_norm is None:
            # Degrade explicitly to compact BM25+Provision weighting if optional v1 matrices absent.
            w_bm = float(COMPACT_BM25_PROV_WEIGHTS["bm25"])
            w_pr = float(COMPACT_BM25_PROV_WEIGHTS["provision"]) if q_provs else 0.0
            final_sub = (w_bm * bm_cal + w_pr * pr_sub) / max(w_bm + w_pr, 1e-6)
        else:
            w_bm = float(weights["bm25"])
            w_tf = float(weights["tfidf"])
            w_pr = float(weights["provision"]) if q_provs else 0.0
            w_sm = float(weights["semantic"])
            final_sub = (w_bm * bm_cal + w_tf * tf_cal + w_pr * pr_sub + w_sm * sm_cal) / max(
                w_bm + w_tf + w_pr + w_sm, 1e-6
            )

    positive_pos = np.flatnonzero(final_sub > 1e-6)
    total_matches = int(positive_pos.size)
    if total_matches == 0 or offset >= total_matches:
        return RankingPage(candidates=[], total_matches=total_matches)

    pos_scores = final_sub[positive_pos]
    pos_doc_ids = eligible_indices[positive_pos]
    order = np.lexsort((pos_doc_ids, -pos_scores))[offset : offset + top_k]
    page_local = positive_pos[order]

    results = [
        RankedCandidate(
            doc_id=int(eligible_indices[loc]),
            score=round(float(final_sub[loc]), 6),
            bm25_score=round(float(bm_cal[loc]), 6),
            tfidf_score=round(float(tf_cal[loc]), 6),
            provision_score=round(float(pr_sub[loc]), 6),
            semantic_score=round(float(sm_cal[loc]), 6),
        )
        for loc in page_local
    ]
    return RankingPage(candidates=results, total_matches=total_matches)
