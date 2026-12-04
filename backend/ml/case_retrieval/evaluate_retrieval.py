"""Reproducible retrieval evaluation comparing Word TF-IDF, Okapi BM25, LSA Semantic & Hybrid."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from pathlib import Path
from typing import Any

from .config import ARTIFACTS_DIR, BENCHMARK_REPORT_PATH
from .filters import RetrievalFilters
from .ranking import VALID_RANKING_MODES
from .retriever import CaseRetriever


@dataclass(frozen=True)
class BenchmarkQuerySpec:
    """Objective verifiable domain-relevance test query."""

    query_id: str
    query: str
    required_terms_any: tuple[str, ...]
    preferred_provisions_any: tuple[str, ...] = ()
    expected_category: str | None = None
    filters: RetrievalFilters | None = None


BENCHMARK_QUERIES: tuple[BenchmarkQuerySpec, ...] = (
    BenchmarkQuerySpec(
        query_id="q01_inheritance_property",
        query="Property dispute involving inheritance rights.",
        required_terms_any=("inheritance", "succession", "ancestral", "coparcenary", "partition", "heir"),
        preferred_provisions_any=("act_hindu_succession",),
        expected_category="civil",
    ),
    BenchmarkQuerySpec(
        query_id="q02_ipc_302_conviction",
        query="Appeal against conviction under IPC Section 302.",
        required_terms_any=("302", "murder", "conviction"),
        preferred_provisions_any=("ipc_302",),
        expected_category="criminal",
    ),
    BenchmarkQuerySpec(
        query_id="q03_bail_financial_fraud",
        query="Bail application involving financial fraud.",
        required_terms_any=("bail", "420", "cheating", "fraud", "406", "409"),
        expected_category="criminal",
    ),
    BenchmarkQuerySpec(
        query_id="q04_breach_of_contract",
        query="Dispute involving breach of contract.",
        required_terms_any=("contract", "breach", "agreement", "specific performance", "damages"),
        expected_category="civil",
    ),
    BenchmarkQuerySpec(
        query_id="q05_section_138_cheque",
        query="Dishonour of cheque under Section 138 Negotiable Instruments Act.",
        required_terms_any=("138", "cheque", "negotiable instruments"),
        preferred_provisions_any=("sec_138",),
    ),
    BenchmarkQuerySpec(
        query_id="q06_article_311_dismissal",
        query="Dismissal from government service without departmental enquiry Article 311.",
        required_terms_any=("311", "enquiry", "dismissal", "service"),
        preferred_provisions_any=("art_311",),
        expected_category="civil",
    ),
    BenchmarkQuerySpec(
        query_id="q07_land_acquisition_comp",
        query="Enhancement of compensation in Land Acquisition Act reference.",
        required_terms_any=("land acquisition", "compensation", "solatium", "market value"),
        expected_category="civil",
    ),
    BenchmarkQuerySpec(
        query_id="q08_anticipatory_bail_438",
        query="Anticipatory bail under Section 438 CrPC in dowry harassment case.",
        required_terms_any=("438", "anticipatory bail", "498a", "dowry"),
        preferred_provisions_any=("crpc_438", "ipc_498a"),
        expected_category="criminal",
    ),
    BenchmarkQuerySpec(
        query_id="q09_arbitration_award",
        query="Setting aside arbitral award under Arbitration and Conciliation Act 1996.",
        required_terms_any=("arbitration", "arbitral", "award"),
        expected_category="civil",
    ),
    BenchmarkQuerySpec(
        query_id="q10_motor_accident_claim",
        query="Motor accident compensation claim insurer liability under Motor Vehicles Act.",
        required_terms_any=("motor vehicles", "compensation", "tribunal", "accident", "insurer"),
        expected_category="civil",
    ),
    BenchmarkQuerySpec(
        query_id="q11_ipc_302_filtered",
        query="Criminal appeal murder dying declaration eye witness.",
        required_terms_any=("302", "murder", "dying declaration", "conviction"),
        preferred_provisions_any=("ipc_302",),
        expected_category="criminal",
        filters=RetrievalFilters(case_category="criminal", ipc_section="302"),
    ),
    BenchmarkQuerySpec(
        query_id="q12_ndps_conscious_possession",
        query="Conscious possession and mandatory compliance under NDPS Act.",
        required_terms_any=("ndps", "narcotic", "psychotropic", "possession", "section 50", "section 42"),
        expected_category="criminal",
    ),
)


def _is_doc_relevant(result: dict[str, Any], spec: BenchmarkQuerySpec) -> tuple[bool, bool, bool]:
    """Objectively verify whether a returned case matches required statutory/topic evidence."""
    blob_parts = [
        result.get("title", ""),
        " ".join(e.get("excerpt", "") for e in result.get("matching_excerpts", [])),
        " ".join(result.get("explanation", {}).get("shared_terms", [])),
        " ".join(result.get("explanation", {}).get("shared_provisions", [])),
    ]
    provs = result.get("legal_provisions", {})
    for key in ("ipc_sections", "crpc_sections", "articles", "sections", "acts"):
        blob_parts.extend(provs.get(key, []))
    blob = " ".join(blob_parts).lower()

    term_match = any(re.search(r"\b" + re.escape(t.lower()) + r"\b", blob) for t in spec.required_terms_any)

    doc_tokens = set(result.get("explanation", {}).get("shared_provisions", []))
    prov_blob = " ".join(doc_tokens) + " " + blob
    prov_match = (
        any(p.lower() in prov_blob for p in spec.preferred_provisions_any)
        if spec.preferred_provisions_any
        else True
    )
    cat_match = (
        result.get("case_category") == spec.expected_category
        if spec.expected_category is not None
        else True
    )
    return term_match, prov_match, cat_match


def run_benchmark(
    artifacts_dir: Path | str = ARTIFACTS_DIR,
    top_k: int = 10,
) -> dict[str, Any]:
    """Evaluate all 4 ranking modes across `BENCHMARK_QUERIES` and save reproducible JSON."""
    out_dir = Path(artifacts_dir)
    retriever = CaseRetriever(artifacts_dir=out_dir)

    mode_summaries: dict[str, Any] = {}
    for mode in VALID_RANKING_MODES:
        p5_scores: list[float] = []
        p10_scores: list[float] = []
        mrr_scores: list[float] = []
        prov_at5: list[float] = []
        cat_at5: list[float] = []
        latencies: list[float] = []
        per_query: list[dict[str, Any]] = []

        for spec in BENCHMARK_QUERIES:
            resp = retriever.search(spec.query, top_k=top_k, filters=spec.filters, mode=mode)
            results = resp["results"]
            latencies.append(resp["latency_ms"])

            rels: list[bool] = []
            provs: list[bool] = []
            cats: list[bool] = []
            for res in results:
                t_ok, p_ok, c_ok = _is_doc_relevant(res, spec)
                rels.append(t_ok)
                provs.append(p_ok)
                cats.append(c_ok)

            p5 = sum(rels[:5]) / 5.0
            p10 = sum(rels[:10]) / 10.0
            first_rel = next((idx + 1 for idx, flag in enumerate(rels) if flag), None)
            mrr = (1.0 / first_rel) if first_rel is not None else 0.0
            pr5 = sum(provs[:5]) / 5.0
            ct5 = sum(cats[:5]) / 5.0

            p5_scores.append(p5)
            p10_scores.append(p10)
            mrr_scores.append(mrr)
            prov_at5.append(pr5)
            cat_at5.append(ct5)

            per_query.append(
                {
                    "query_id": spec.query_id,
                    "returned": len(results),
                    "latency_ms": resp["latency_ms"],
                    "precision_at_5": round(p5, 4),
                    "precision_at_10": round(p10, 4),
                    "mrr": round(mrr, 4),
                    "top1_title": results[0]["title"] if results else None,
                    "top1_score": results[0]["relevance_score"] if results else None,
                }
            )

        mode_summaries[mode] = {
            "mean_precision_at_5": round(sum(p5_scores) / len(p5_scores), 4),
            "mean_precision_at_10": round(sum(p10_scores) / len(p10_scores), 4),
            "mrr_at_10": round(sum(mrr_scores) / len(mrr_scores), 4),
            "mean_provision_match_at_5": round(sum(prov_at5) / len(prov_at5), 4),
            "mean_category_match_at_5": round(sum(cat_at5) / len(cat_at5), 4),
            "mean_latency_ms": round(sum(latencies) / len(latencies), 2),
            "p95_latency_ms": round(sorted(latencies)[int(0.95 * (len(latencies) - 1))], 2),
            "per_query": per_query,
        }
        print(
            f"[Benchmark] {mode:13s} | P@5={mode_summaries[mode]['mean_precision_at_5']:.4f} "
            f"| P@10={mode_summaries[mode]['mean_precision_at_10']:.4f} "
            f"| MRR={mode_summaries[mode]['mrr_at_10']:.4f} "
            f"| Prov@5={mode_summaries[mode]['mean_provision_match_at_5']:.4f} "
            f"| AvgLatency={mode_summaries[mode]['mean_latency_ms']:.1f}ms",
            flush=True,
        )

    report = {
        "num_queries": len(BENCHMARK_QUERIES),
        "top_k": top_k,
        "indexed_docs": int(retriever.tfidf_mat.shape[0]),
        "mode_comparison": mode_summaries,
    }
    (out_dir / BENCHMARK_REPORT_PATH.name).write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    run_benchmark()

