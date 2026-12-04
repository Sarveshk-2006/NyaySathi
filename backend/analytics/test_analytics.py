"""Verification tests for the NyaySathi Judicial Analytics pipeline."""

import json
import unittest
from pathlib import Path
import pandas as pd

from .config import DatasetPaths
from .pipeline import build_analytics_payload, write_analytics_outputs
from .profiler import parse_inr_amount, normalize_duration_label, validate_and_clean_sentences


class TestJudicialAnalyticsPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.paths = DatasetPaths()
        cls.payload = write_analytics_outputs(cls.paths)

    def test_outputs_exist_and_are_compact(self) -> None:
        self.assertTrue(self.paths.public_output_json.exists())
        self.assertTrue(self.paths.api_output_json.exists())
        size_kb = self.paths.public_output_json.stat().st_size / 1024
        self.assertLess(size_kb, 100, "Analytics JSON should stay compact (<100 KB)")
        self.assertEqual(
            self.paths.public_output_json.read_text(encoding="utf-8"),
            self.paths.api_output_json.read_text(encoding="utf-8"),
        )

    def test_cross_check_sentencing_counts_against_raw_csv(self) -> None:
        df_raw = pd.read_csv(self.paths.sentences_csv)
        overview = self.payload["overview"]
        self.assertEqual(overview["sentencingDatasetRecords"], len(df_raw))
        self.assertEqual(overview["sentencingOffenseCategories"], df_raw["case_type"].nunique())

        # Sum of offense counts == 500
        offenses = self.payload["caseTypes"]["sentencingOffenses"]
        self.assertEqual(sum(o["count"] for o in offenses), len(df_raw))

        # Sum of sentence types == 500
        s_types = self.payload["outcomes"]["sentencingBreakdown"]["sentenceTypes"]
        self.assertEqual(sum(s["count"] for s in s_types), len(df_raw))

        # Fine counts match non-null fines in raw CSV
        fine_summary = self.payload["outcomes"]["sentencingBreakdown"]["fineSummary"]
        self.assertEqual(fine_summary["recordsWithFine"], int(df_raw["fine"].notna().sum()))
        self.assertEqual(fine_summary["recordsWithoutFine"], int(df_raw["fine"].isna().sum()))

        # Duration missingness matches raw CSV (23 missing)
        dur_summary = self.payload["outcomes"]["sentencingBreakdown"]["durationSummary"]
        self.assertEqual(dur_summary["missingCount"], int(df_raw["year"].isna().sum()))
        self.assertEqual(dur_summary["validCount"], int(df_raw["year"].notna().sum()))

    def test_cross_check_landmark_and_fir_ipc_counts(self) -> None:
        with self.paths.cases_json.open("r", encoding="utf-8") as fh:
            raw_cases = json.load(fh)
        self.assertEqual(self.payload["overview"]["landmarkCasesCount"], len(raw_cases))

        df_fir = pd.read_csv(self.paths.fir_ipc_csv)
        self.assertEqual(self.payload["overview"]["ipcStatutorySectionsCount"], int(df_fir["Section"].nunique()))

    def test_invalid_records_filtered_and_helpers(self) -> None:
        self.assertEqual(parse_inr_amount("₹1 Lakh"), 100000)
        self.assertEqual(parse_inr_amount("₹50,000"), 50000)
        self.assertIsNone(parse_inr_amount(float("nan")))
        self.assertEqual(normalize_duration_label("Up to 3 years"), "Up to 3 Years")
        self.assertIsNone(normalize_duration_label(None))

        df_dirty = pd.DataFrame([
            {"case_id": "C1", "case_type": "Fraud", "court": "420 IPC", "status": "Fine", "year": None, "fine": "₹500"},
            {"case_id": "", "case_type": "Fraud", "court": "420 IPC", "status": "Fine", "year": None, "fine": "₹500"},
            {"case_id": "C1", "case_type": "Fraud", "court": "420 IPC", "status": "Fine", "year": None, "fine": "₹500"},
        ])
        df_clean, prof = validate_and_clean_sentences(df_dirty)
        self.assertEqual(len(df_clean), 1)
        self.assertEqual(prof["invalidRecords"], 1)
        self.assertEqual(prof["duplicateCaseIds"], 1)

    def test_unavailable_trends_not_fabricated(self) -> None:
        trends = self.payload["trends"]
        self.assertFalse(trends["sentencingTimeSeries"]["available"])
        self.assertFalse(trends["disposalAndPendencyTrends"]["available"])
        self.assertFalse(self.payload["overview"]["hasLifecycleData"])

    def test_phase4a_corpus_njdg_and_datascience_telemetry(self) -> None:
        overview = self.payload["overview"]
        corpus = overview["historicalCorpus"]
        self.assertTrue(corpus["available"])
        self.assertEqual(corpus["totalIndexedDocs"], 43744)
        self.assertEqual(corpus["explicitDateDocs"] + corpus["undatedDocs"], 43744)

        njdg = overview["njdgStatus"]
        self.assertFalse(njdg["importedDataAvailable"])
        self.assertEqual(njdg["officialPortalUrl"], "https://njdg.ecourts.gov.in/njdg_v3/")

        ds = self.payload["dataQuality"]["dataScience"]
        self.assertEqual(
            round(ds["statisticalAnalysis"]["fineDurationCorrelation"]["spearmanRho"], 4),
            0.6747,
        )
        self.assertTrue(ds["nlpInsights"]["available"])
        self.assertTrue(ds["retrievalBenchmark"]["available"])
        self.assertEqual(ds["retrievalBenchmark"]["bm25WithProvision"]["precisionAt5Pct"], 98.33)
        self.assertTrue(ds["mlOutcomeEvaluation"]["available"])
        self.assertFalse(ds["mlOutcomeEvaluation"]["isProductionReady"])
        self.assertEqual(ds["mlOutcomeEvaluation"]["testMetrics"]["accuracyPct"], 45.65)
        self.assertEqual(ds["mlOutcomeEvaluation"]["testMetrics"]["majorityBaselinePct"], 45.71)
        self.assertEqual(ds["mlOutcomeEvaluation"]["testMetrics"]["macroF1Pct"], 26.47)
        self.assertEqual(ds["mlOutcomeEvaluation"]["testMetrics"]["rocAucOvrMacro"], 0.5927)


if __name__ == "__main__":
    unittest.main()

