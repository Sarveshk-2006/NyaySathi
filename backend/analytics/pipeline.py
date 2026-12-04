"""End-to-end Judicial Analytics pipeline runner."""

from datetime import datetime, timezone
import json
from typing import Any

from .config import DatasetPaths, PIPELINE_VERSION
from .loader import load_all_sources
from .profiler import (
    profile_and_deduplicate_fir_ipc,
    profile_cleaned_sentences_redundancy,
    profile_landmark_cases,
    validate_and_clean_sentences,
)
from .statistics import (
    compute_data_science_summary,
    compute_fir_ipc_statistics,
    compute_historical_corpus_statistics,
    compute_landmark_statistics,
    compute_sentencing_statistics,
)


def build_analytics_payload(paths: DatasetPaths | None = None) -> dict[str, Any]:
    paths = paths or DatasetPaths()
    sources = load_all_sources(paths)

    df_sentences_clean, sentences_profile = validate_and_clean_sentences(sources["sentences"])
    cleaned_redundancy = profile_cleaned_sentences_redundancy(
        sources["sentences"], sources["cleaned_sentences"]
    )
    df_fir_clean, fir_profile = profile_and_deduplicate_fir_ipc(sources["fir_ipc_csv"])
    df_landmark_clean, landmark_profile = profile_landmark_cases(sources["cases_json"])

    sentencing_stats = compute_sentencing_statistics(df_sentences_clean)
    landmark_stats = compute_landmark_statistics(df_landmark_clean)
    fir_stats = compute_fir_ipc_statistics(df_fir_clean)
    corpus_stats = compute_historical_corpus_statistics(sources.get("v2_corpus", {}))
    data_science = compute_data_science_summary(
        corpus_bundle=sources.get("v2_corpus", {}),
        nlp_bundle=sources.get("v2_nlp", {}),
        outcome_metadata=sources.get("v2_outcome_metadata"),
        sentences_profile=sentences_profile,
        cleaned_redundancy=cleaned_redundancy,
        fir_profile=fir_profile,
        fir_stats=fir_stats,
        sentencing_stats=sentencing_stats,
    )
    jud_ipl = sources["jud_ipl_recorded"]

    njdg_status = {
        "importedDataAvailable": False,
        "integrationMode": "official_external_reference_only",
        "officialPortalUrl": "https://njdg.ecourts.gov.in/njdg_v3/",
        "statusLabel": "Not Connected (No Imported NJDG Records in Repository)",
        "explanation": (
            "NyaySathi currently contains zero imported NJDG datasets or live e-Courts NJDG API connections. "
            "Jud-IPL (43,744 historical appellate judgments) and Indian_Court_Sentences_500.csv are strictly "
            "distinguished from official NJDG national pendency and disposal figures."
        ),
        "njdgScopeDimensions": [
            {
                "dimension": "Pending & Disposed Caseloads",
                "description": "Real-time civil and criminal pendency, institution, and disposal volumes across Taluka, District, and High Courts.",
            },
            {
                "dimension": "Court-Wise Judicial Statistics",
                "description": "State-, district-, and establishment-level judge strength vs caseload ratios across India.",
            },
            {
                "dimension": "Age-Wise Pendency & Delay Analysis",
                "description": "Case backlog stratification (0–1 yr, 1–3 yrs, 3–5 yrs, 5–10 yrs, 10+ yrs) and delay bottlenecks.",
            },
            {
                "dimension": "Proceeding Stages & Categories",
                "description": "Case stage distribution (appearance, pleadings, evidence, arguments, judgment) by statutory act.",
            },
        ],
    }

    payload: dict[str, Any] = {
        "schemaVersion": PIPELINE_VERSION,
        "generatedAt": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "provenance": {
            "pipeline": "backend/analytics",
            "datasetsEvaluated": [
                {
                    "id": "jud_ipl_v2_corpus",
                    "name": "Jud-IPL Historical Appellate Corpus (Deduplicated)",
                    "file": "D:\\Nyay-Sathi\\case_files_total.csv -> backend/ml/case_retrieval/artifacts/v2/corpus.sqlite",
                    "sourceStatus": "computed_from_v2_corpus" if corpus_stats.get("available") else "unavailable",
                    "recordCount": corpus_stats.get("totalIndexedDocs"),
                    "scopeLimitation": (
                        "43,744 unique historical appellate judgments (53,446 raw rows -> 9,702 duplicates/empty removed); "
                        "22,252 carry explicit judgment dates (1950-2010), 21,492 are undated; 0 verified non-SC court headers."
                    ),
                },
                {
                    "id": "indian_court_sentences_500",
                    "name": "Indian Court Sentences (500 Records)",
                    "file": "Indian_Court_Sentences_500.csv",
                    "sourceStatus": "computed_from_raw_file",
                    "recordCount": sentences_profile["validRecords"],
                    "scopeLimitation": (
                        "Synthetic/template IPC penalty mapping across 20 offense types (18-33 rows each); "
                        "cleaned_sentences.csv (100% overlapping CASE1000-CASE1499) is excluded from totals."
                    ),
                },
                {
                    "id": "fir_ipc_dataset",
                    "name": "FIR-IPC Statutory Sections Reference",
                    "file": "fir-ipc_dataset.csv",
                    "sourceStatus": "computed_from_raw_file",
                    "recordCount": fir_profile["validUniqueRecords"],
                    "scopeLimitation": "Statutory IPC section reference (560 unique sections after deduplicating 2 repeated keys).",
                },
                {
                    "id": "landmark_cases_json",
                    "name": "Curated Landmark Supreme Court Cases",
                    "file": "src/data/cases.json",
                    "sourceStatus": "computed_from_raw_file",
                    "recordCount": landmark_profile["validRecords"],
                    "scopeLimitation": (
                        "Curated educational collection of 20 Supreme Court judgments (1973-2024); "
                        "not a complete court docket."
                    ),
                },
            ],
        },
        "overview": {
            "sentencingDatasetRecords": sentences_profile["validRecords"],
            "sentencingOffenseCategories": sentencing_stats["uniqueOffenseTypes"],
            "landmarkCasesCount": landmark_stats["totalRecords"],
            "ipcStatutorySectionsCount": fir_profile["validUniqueRecords"],
            "penaltiesReferenceCount": len(sources["penalties_json"]),
            "judIplRecordedUniqueCases": jud_ipl.get("cleanedUniqueRecords"),
            "judIplRetrievalEligibleCases": jud_ipl.get("retrievalEligibleRecords"),
            "hasLifecycleData": False,
            "historicalCorpus": {
                "available": corpus_stats.get("available", False),
                "totalIndexedDocs": corpus_stats.get("totalIndexedDocs"),
                "explicitDateDocs": corpus_stats.get("explicitDateDocs"),
                "undatedDocs": corpus_stats.get("undatedDocs"),
                "yearRange": corpus_stats.get("yearRange"),
                "courtProvenanceDistribution": corpus_stats.get("courtProvenanceDistribution", []),
                "titleSourceDistribution": corpus_stats.get("titleSourceDistribution", []),
            },
            "njdgStatus": njdg_status,
            "coverageNote": (
                "Each source dataset is reported separately with explicit provenance without cross-dataset merging. "
                "NJDG district/high-court pendency & disposal lifecycle trends are unavailable because neither NJDG imports "
                "nor filing-to-disposal docket timestamps exist in local datasets."
            ),
        },
        "caseTypes": {
            "sentencingOffenses": sentencing_stats["caseTypeDistribution"],
            "landmarkCategories": landmark_stats["categoryDistribution"],
            "landmarkCourts": landmark_stats["courtDistribution"],
            "judIplCategories": jud_ipl.get("categories", []),
            "judIplCaseTypes": jud_ipl.get("caseTypes", []),
            "corpusCategories": corpus_stats.get("categoryDistribution", []),
            "corpusCaseTypes": corpus_stats.get("caseTypeDistribution", []),
            "corpusProvenance": corpus_stats.get("courtProvenanceDistribution", []),
            "ipcChapters": fir_stats["chapterDistribution"],
        },
        "outcomes": {
            "sentencingBreakdown": {
                "available": True,
                "sourceId": "indian_court_sentences_500",
                "sourceStatus": "computed_from_raw_file",
                "totalRecords": sentencing_stats["totalRecords"],
                "sentenceTypes": sentencing_stats["sentenceDistribution"],
                "durationSummary": sentencing_stats["durationSummary"],
                "fineSummary": sentencing_stats["fineSummary"],
                "fineDurationCorrelation": sentencing_stats["fineDurationCorrelation"],
                "comparativeInsights": sentencing_stats["comparativeInsights"],
            },
            "appellateCaseOutcomes": {
                "available": bool(jud_ipl.get("available")),
                "sourceId": "jud_ipl_recorded",
                "sourceStatus": jud_ipl.get("sourceStatus"),
                "liveRecomputedFromCsv": False,
                "totalRecords": jud_ipl.get("cleanedUniqueRecords"),
                "outcomes": jud_ipl.get("outcomes", []),
                "categoryOutcomeRates": jud_ipl.get("categories", []),
                "provenanceNote": jud_ipl.get("provenanceNote"),
            },
            "corpusOutcomes": {
                "available": corpus_stats.get("available", False),
                "sourceId": "jud_ipl_v2_corpus",
                "totalRecords": corpus_stats.get("totalIndexedDocs"),
                "outcomes": corpus_stats.get("outcomeDistribution", []),
                "provenanceOutcomeMatrix": corpus_stats.get("provenanceOutcomeMatrix", []),
            },
        },
        "trends": {
            "landmarkJudgmentsTimeline": {
                "available": True,
                "sourceId": "landmark_cases_json",
                "sourceStatus": "computed_from_raw_file",
                "totalRecords": landmark_stats["totalRecords"],
                "yearRange": landmark_stats["yearRange"],
                "byDecade": landmark_stats["landmarkDecadeTrend"],
                "byYear": landmark_stats["landmarkYearTrend"],
                "limitation": "Reflects publication years of 20 curated landmark judgments, not national filing/disposal volume.",
            },
            "corpusTimeline": {
                "available": corpus_stats.get("available", False),
                "sourceId": "jud_ipl_v2_corpus",
                "totalIndexedDocs": corpus_stats.get("totalIndexedDocs"),
                "explicitDateDocs": corpus_stats.get("explicitDateDocs"),
                "undatedDocs": corpus_stats.get("undatedDocs"),
                "yearRange": corpus_stats.get("yearRange"),
                "yearCategoryOutcomeCube": corpus_stats.get("yearCategoryOutcomeCube", []),
                "limitation": (
                    "Only 22,252 of 43,744 deduplicated historical judgments include an explicit 'Date of Judgment' "
                    "marker (1950-2010); 21,492 undated judgments are tracked separately and never interpolated."
                ),
            },
            "sentencingTimeSeries": {
                "available": False,
                "sourceId": "indian_court_sentences_500",
                "reason": "The 'year' column in Indian_Court_Sentences_500.csv stores statutory punishment durations (e.g. 'Up to 7 Years'), not calendar years.",
            },
            "disposalAndPendencyTrends": {
                "available": False,
                "reason": "No NJDG imports or case filing/hearing/disposal lifecycle dates exist in available datasets.",
            },
        },
        "dataQuality": {
            "profiles": [
                sentences_profile,
                cleaned_redundancy,
                fir_profile,
                landmark_profile,
            ],
            "firJsonRowCount": len(sources["fir_ipc_json"]),
            "firCsvVsJsonDiscrepancyNote": (
                f"fir-ipc_dataset.csv has {fir_profile['totalRecords']} rows ({fir_profile['validUniqueRecords']} unique sections) "
                f"whereas src/data/fir-ipc.json contains {len(sources['fir_ipc_json'])} entries."
            ),
            "globalWarnings": [
                "Indian_Court_Sentences_500.csv and cleaned_sentences.csv contain the same 500 case IDs (CASE1000-CASE1499); cleaned_sentences.csv is excluded from totals to prevent double-counting.",
                "Indian_Court_Sentences_500.csv columns 'court', 'status', and 'year' are semantically misnamed (containing IPC section, sentence type, and punishment duration respectively).",
                "Jud-IPL historical retrieval corpus contains 43,744 deduplicated judgments; 21,492 lack explicit 'Date of Judgment' markers and 0 carry verified non-Supreme-Court headers.",
                "NJDG is not connected or imported; delay-risk prediction and national court pendency metrics are disabled until official e-Courts data is integrated.",
            ],
            "dataScience": data_science,
        },
    }
    return payload


def write_analytics_outputs(paths: DatasetPaths | None = None) -> dict[str, Any]:
    paths = paths or DatasetPaths()
    payload = build_analytics_payload(paths)
    serialized = json.dumps(payload, separators=(",", ":"), ensure_ascii=False)

    for target in (paths.public_output_json, paths.api_output_json):
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(serialized + "\n", encoding="utf-8")

    return payload


if __name__ == "__main__":
    result = write_analytics_outputs()
    print(
        f"Generated judicial-analytics.json (v{result['schemaVersion']}) -> "
        f"corpus={result['overview']['historicalCorpus'].get('totalIndexedDocs')}, "
        f"sentences={result['overview']['sentencingDatasetRecords']}, "
        f"landmark={result['overview']['landmarkCasesCount']}, "
        f"ipc={result['overview']['ipcStatutorySectionsCount']}"
    )
