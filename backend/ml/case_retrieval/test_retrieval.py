"""Automated unit and integration tests for Phase 3D historical case retrieval."""

from __future__ import annotations

import subprocess
import sys
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

import pandas as pd

from backend.ml.case_retrieval.cleaning import (
    InvalidQueryError,
    classify_court_provenance,
    extract_legal_provisions,
    extract_verified_title,
    parse_query,
)
from backend.ml.case_retrieval.config import ARTIFACTS_DIR, SQLITE_DB_PATH
from backend.ml.case_retrieval.data_loader import load_deduplicated_corpus
from backend.ml.case_retrieval.filters import InvalidFilterError, RetrievalFilters
from backend.ml.case_retrieval.index_builder import build_retrieval_index
from backend.ml.case_retrieval.retriever import CaseRetriever, verify_index_artifacts


REPO_ROOT = Path(__file__).resolve().parents[3]


class SyntheticCorpusRetrievalTests(unittest.TestCase):
    def test_query_validation_rejects_empty_and_stopwords_only(self) -> None:
        for bad in ("", "   ", None, "a", "the and of in"):
            with self.assertRaises(InvalidQueryError):
                parse_query(bad)  # type: ignore[arg-type]

    def test_legal_provision_extraction_ipc_crpc_article_act(self) -> None:
        txt = (
            "Appeal against conviction under Section 302 and 34 of IPC and Section 438 Cr.P.C. "
            "Also invoking Article 21 and Industrial Disputes Act, 1947."
        )
        provs = extract_legal_provisions(txt)
        self.assertIn("IPC Section 302", provs["ipc_sections"])
        self.assertIn("IPC Section 34", provs["ipc_sections"])
        self.assertIn("CrPC Section 438", provs["crpc_sections"])
        self.assertIn("Article 21", provs["articles"])
        self.assertIn("ipc_302", provs["canonical_tokens"])
        self.assertIn("crpc_438", provs["canonical_tokens"])
        self.assertIn("art_21", provs["canonical_tokens"])

    def test_duplicate_exclusion_filters_ranking_and_traceability_on_temp_index(self) -> None:
        dup_text = "x " * 140 + "Specific Performance Agreement sale deed breach of contract Section 16."
        rows = [
            {
                "name": "c1.txt",
                "case_category": "civil",
                "case_type": "appeal",
                "case_info": "IN THE SUPREME COURT OF INDIA Petitioner Ramesh Kumar vs Respondent State of Maharashtra date of judgment 12/05/2004",
                "judgement": dup_text,
                "label": "Accepted",
            },
            {
                "name": "c1_dup_text.txt",
                "case_category": "civil",
                "case_type": "appeal",
                "case_info": "IN THE SUPREME COURT OF INDIA Petitioner Ramesh Kumar vs Respondent State of Maharashtra date of judgment 12/05/2004",
                "judgement": dup_text,
                "label": "Accepted",
            },
            {
                "name": "c2.txt",
                "case_category": "criminal",
                "case_type": "appeal",
                "case_info": "judgment X. j. 1.",
                "judgement": "Appeal against conviction under Section 302 IPC for murder based on dying declaration.",
                "label": "Rejected",
            },
            {
                "name": "c3.txt",
                "case_category": "criminal",
                "case_type": "special leave petition",
                "case_info": "Bail application involving financial fraud under Section 420 IPC and cheating.",
                "judgement": "Accused sought regular bail in bank loan fraud offence punishable u/s 420 IPC.",
                "label": "Rejected",
            },
        ]
        with tempfile.TemporaryDirectory() as tmp:
            tmp_dir = Path(tmp)
            csv_path = tmp_dir / "sample.csv"
            idx_dir = tmp_dir / "idx"
            pd.DataFrame(rows).to_csv(csv_path, index=False)

            docs, stats = load_deduplicated_corpus(csv_path)
            self.assertEqual(stats.raw_rows, 4)
            self.assertEqual(stats.duplicate_fulltext_rows_removed, 1)
            self.assertEqual(len(docs), 3)

            build_retrieval_index(dataset_path=csv_path, artifacts_dir=idx_dir, compute_checksum=False)
            retriever = CaseRetriever(artifacts_dir=idx_dir)

            # Empty query rejected
            with self.assertRaises(InvalidQueryError):
                retriever.search("   ")

            # IPC Section 302 query ranks c2 top-1 with verified attributes & zero URL fabrication
            res_ipc = retriever.search("Appeal against conviction under IPC Section 302.", top_k=5)
            self.assertGreaterEqual(res_ipc["returned_count"], 1)
            top = res_ipc["results"][0]
            self.assertEqual(top["case_id"], "c2.txt")
            self.assertIsNone(top["source_url"])
            self.assertIsNone(top["judgment_date"])
            self.assertEqual(top["title_source"], "case_id_fallback")
            self.assertIn("ipc_302", top["explanation"]["shared_provisions"])
            self.assertIn("historical disposition", top["historical_outcome_note"].lower())

            # Filter correctness
            res_filtered = retriever.search(
                "contract breach OR murder conviction",
                filters=RetrievalFilters(case_category="civil", year_from=2000, year_to=2006),
            )
            self.assertEqual([r["case_id"] for r in res_filtered["results"]], ["c1.txt"])
            self.assertEqual(res_filtered["results"][0]["title_source"], "extracted_from_header")
            self.assertEqual(res_filtered["results"][0]["court_provenance"], "Verified Supreme Court")

            # Pagination & offset correctness
            page1 = retriever.search("conviction OR contract OR bail", top_k=1, offset=0)
            page2 = retriever.search("conviction OR contract OR bail", top_k=1, offset=1)
            self.assertEqual(page1["offset"], 0)
            self.assertEqual(page2["offset"], 1)
            self.assertEqual(page1["total_matches"], page2["total_matches"])
            self.assertTrue(page1["has_more"])
            self.assertNotEqual(page1["results"][0]["doc_id"], page2["results"][0]["doc_id"])

            # Provenance classification guard
            self.assertEqual(
                classify_court_provenance("judgment a. j. 1. leave granted")[1],
                "Insufficient source evidence",
            )
            self.assertEqual(
                classify_court_provenance("in the high court of delhi at new delhi")[1],
                "Verified other court",
            )

            # Startup checksum verification succeeds on intact synthetic bundle and rejects corruption
            manifest = verify_index_artifacts(idx_dir, verify_checksums=True)
            self.assertIn("corpus.sqlite", manifest["files"])
            (idx_dir / "bm25_meta.json").write_text("{\"corrupted\": true}", encoding="utf-8")
            with self.assertRaises(ValueError):
                CaseRetriever(artifacts_dir=idx_dir, verify_checksums=True)


class BuiltIndexIntegrationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        if not SQLITE_DB_PATH.exists():
            raise unittest.SkipTest(f"Built SQLite index not found at {SQLITE_DB_PATH}")
        cls.retriever = CaseRetriever(ARTIFACTS_DIR)

    def test_four_canonical_queries_and_deterministic_ranking(self) -> None:
        queries = [
            "Property dispute involving inheritance rights.",
            "Appeal against conviction under IPC Section 302.",
            "Bail application involving financial fraud.",
            "Dispute involving breach of contract.",
        ]
        for q in queries:
            r1 = self.retriever.search(q, top_k=5, mode="hybrid")
            r2 = self.retriever.search(q, top_k=5, mode="hybrid")
            self.assertEqual(r1["returned_count"], 5, msg=f"Expected 5 hits for {q!r}")
            self.assertEqual(
                [x["case_id"] for x in r1["results"]],
                [x["case_id"] for x in r2["results"]],
            )
            self.assertEqual(
                [x["relevance_score"] for x in r1["results"]],
                [x["relevance_score"] for x in r2["results"]],
            )
            self.assertLess(r1["latency_ms"], 2000.0)
            for item in r1["results"]:
                self.assertIsNone(item["source_url"])
                self.assertTrue(len(item["matching_excerpts"]) >= 1)
                self.assertIn(item["matching_excerpts"][0]["source_field"], ("case_info", "judgement"))
                self.assertIn("verify the original judgment", r1["disclaimer"].lower())
                self.assertIn("likely outcome", r1["disclaimer"].lower())
                self.assertIn(
                    item["court_provenance"],
                    ("Verified Supreme Court", "Verified other court", "Court unclear", "Insufficient source evidence"),
                )

    def test_filters_category_ipc_and_year_range(self) -> None:
        resp = self.retriever.search(
            "murder conviction",
            top_k=5,
            filters=RetrievalFilters(
                case_category="criminal",
                ipc_section="302",
                year_from=1980,
                year_to=2005,
            ),
        )
        self.assertGreaterEqual(resp["returned_count"], 1)
        for item in resp["results"]:
            self.assertEqual(item["case_category"], "criminal")
            self.assertIsNotNone(item["judgment_year"])
            self.assertGreaterEqual(item["judgment_year"], 1980)
            self.assertLessEqual(item["judgment_year"], 2005)
            self.assertIn("IPC Section 302", item["legal_provisions"]["ipc_sections"])

    def test_fresh_subprocess_reload_without_csv(self) -> None:
        code = (
            "from backend.ml.case_retrieval import CaseRetriever; "
            "r = CaseRetriever(); "
            "out = r.search('Appeal against conviction under IPC Section 302.', top_k=3); "
            "assert out['returned_count'] == 3 and out['results'][0]['source_url'] is None; "
            "print(out['total_indexed_docs'], out['latency_ms'], out['results'][0]['case_id'])"
        )
        proc = subprocess.run(
            [sys.executable, "-c", code],
            cwd=str(REPO_ROOT),
            capture_output=True,
            text=True,
            check=True,
        )
        parts = proc.stdout.strip().split()
        self.assertGreater(int(parts[0]), 40000)

    def test_title_extraction_strips_docket_preamble(self) -> None:
        raw = (
            "reportable in the supreme court of india civil appellate jurisdiction "
            "civil appeal number 5802 of 2005 shabina abraham ors. appellants versus "
            "collector of central excise customs respondent j u d g m e n t"
        )
        title, src = extract_verified_title(raw, "74634371.txt", "appeal")
        self.assertEqual(src, "extracted_from_header")
        self.assertFalse(title.lower().startswith("jurisdiction"))
        self.assertIn("Shabina Abraham", title)

    def test_security_and_filter_validation_guards(self) -> None:
        # Boolean top_k must fail type validation
        with self.assertRaises(ValueError):
            self.retriever.search("contract breach", top_k=True)  # type: ignore[arg-type]

        # SQLite LIKE wildcard-only filter must be rejected
        with self.assertRaises(InvalidFilterError):
            self.retriever.search("contract breach", filters=RetrievalFilters(act_name="%%%%"))

        # Malformed year string / bool / inverted range must be rejected
        with self.assertRaises(InvalidFilterError):
            self.retriever.search("contract breach", filters=RetrievalFilters(year_from="2000 OR 1=1"))  # type: ignore[arg-type]
        with self.assertRaises(InvalidFilterError):
            self.retriever.search("contract breach", filters=RetrievalFilters(year_from=2010, year_to=2000))

        # Missing index error must not disclose full host directory paths
        with self.assertRaises(FileNotFoundError) as ctx:
            CaseRetriever(ARTIFACTS_DIR / "missing_sub_dir")
        self.assertNotIn("D:\\", str(ctx.exception))

        # Built v2 artifact bundle must pass full SHA-256 verification cleanly
        manifest_v2 = verify_index_artifacts(ARTIFACTS_DIR, verify_checksums=True)
        self.assertIn("bm25_f16_matrix.npz", manifest_v2["files"])

    def test_concurrent_sqlite_searches(self) -> None:
        queries = [
            "Property dispute involving inheritance rights.",
            "Appeal against conviction under IPC Section 302.",
            "Bail application involving financial fraud.",
            "Dispute involving breach of contract.",
        ]
        with ThreadPoolExecutor(max_workers=4) as pool:
            futs = [pool.submit(self.retriever.search, q, 3) for q in queries * 2]
            results = [f.result() for f in futs]
        self.assertEqual(len(results), 8)
        for out in results:
            self.assertEqual(out["returned_count"], 3)


if __name__ == "__main__":
    unittest.main()

