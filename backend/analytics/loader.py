"""Read-only dataset loaders for the NyaySathi Judicial Analytics pipeline."""

from contextlib import closing
import json
import re
import sqlite3
from pathlib import Path
from typing import Any
import pandas as pd

from .config import DatasetPaths


def load_csv_readonly(path: Path) -> pd.DataFrame:
    if not path.exists():
        raise FileNotFoundError(f"Required dataset not found: {path}")
    return pd.read_csv(path, keep_default_na=True)


def load_json_readonly(path: Path) -> Any:
    if not path.exists():
        raise FileNotFoundError(f"Required JSON dataset not found: {path}")
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def load_optional_json_readonly(path: Path) -> Any | None:
    if not path.exists():
        return None
    with path.open("r", encoding="utf-8") as fh:
        return json.load(fh)


def load_v2_corpus_aggregates(v2_retrieval_dir: Path) -> dict[str, Any]:
    """Read verified historical corpus metadata & aggregate SQLite distributions without copying raw texts."""
    db_path = v2_retrieval_dir / "corpus.sqlite"
    meta_path = v2_retrieval_dir / "index_metadata.json"
    bench_path = v2_retrieval_dir / "benchmark_v2_report.json"

    index_meta = load_optional_json_readonly(meta_path)
    benchmark_report = load_optional_json_readonly(bench_path)

    if not db_path.exists():
        return {
            "available": False,
            "indexMetadata": index_meta,
            "benchmarkReport": benchmark_report,
        }

    uri = f"file:{db_path.as_posix()}?mode=ro"
    with closing(sqlite3.connect(uri, uri=True)) as conn:
        cur = conn.cursor()
        cur.execute(
            """
            SELECT
                COUNT(*),
                MIN(judgment_year),
                MAX(judgment_year),
                SUM(CASE WHEN judgment_year IS NOT NULL THEN 1 ELSE 0 END),
                ROUND(AVG(char_count), 1),
                MIN(char_count),
                MAX(char_count)
            FROM documents
            """
        )
        total_docs, min_yr, max_yr, dated_docs, avg_chars, min_chars, max_chars = cur.fetchone()

        cur.execute(
            "SELECT court_provenance, COUNT(*) FROM documents GROUP BY court_provenance ORDER BY COUNT(*) DESC"
        )
        provenance_rows = cur.fetchall()

        cur.execute(
            "SELECT title_source, COUNT(*) FROM documents GROUP BY title_source ORDER BY COUNT(*) DESC"
        )
        title_source_rows = cur.fetchall()

        cur.execute(
            "SELECT case_category, COUNT(*) FROM documents GROUP BY case_category ORDER BY COUNT(*) DESC"
        )
        category_rows = cur.fetchall()

        cur.execute(
            "SELECT case_type, COUNT(*) FROM documents GROUP BY case_type ORDER BY COUNT(*) DESC"
        )
        case_type_rows = cur.fetchall()

        cur.execute(
            "SELECT historical_outcome, COUNT(*) FROM documents GROUP BY historical_outcome ORDER BY COUNT(*) DESC"
        )
        outcome_rows = cur.fetchall()

        cur.execute(
            """
            SELECT judgment_year, case_category, historical_outcome, COUNT(*)
            FROM documents
            GROUP BY judgment_year, case_category, historical_outcome
            ORDER BY COALESCE(judgment_year, 0), case_category, historical_outcome
            """
        )
        cube_rows = cur.fetchall()

        cur.execute(
            """
            SELECT court_provenance, case_category, historical_outcome, COUNT(*)
            FROM documents
            GROUP BY court_provenance, case_category, historical_outcome
            ORDER BY COUNT(*) DESC
            """
        )
        prov_outcome_rows = cur.fetchall()

    return {
        "available": True,
        "indexMetadata": index_meta,
        "benchmarkReport": benchmark_report,
        "summary": {
            "totalDocs": int(total_docs or 0),
            "minYear": int(min_yr) if min_yr is not None else None,
            "maxYear": int(max_yr) if max_yr is not None else None,
            "datedDocs": int(dated_docs or 0),
            "undatedDocs": int((total_docs or 0) - (dated_docs or 0)),
            "avgCharCount": float(avg_chars or 0.0),
            "minCharCount": int(min_chars or 0),
            "maxCharCount": int(max_chars or 0),
        },
        "provenanceRows": provenance_rows,
        "titleSourceRows": title_source_rows,
        "categoryRows": category_rows,
        "caseTypeRows": case_type_rows,
        "outcomeRows": outcome_rows,
        "cubeRows": cube_rows,
        "provenanceOutcomeRows": prov_outcome_rows,
    }


def load_v2_nlp_distributions(v2_retrieval_dir: Path) -> dict[str, Any]:
    """Compute document-frequency stats directly from sparse provision and BM25 term matrices if installed."""
    prov_mat_path = v2_retrieval_dir / "provision_matrix.npz"
    prov_vec_path = v2_retrieval_dir / "provision_vectorizer.joblib"
    bm25_mat_path = v2_retrieval_dir / "bm25_f16_matrix.npz"
    tfidf_vec_path = v2_retrieval_dir / "tfidf_vectorizer.joblib"

    if not all(p.exists() for p in (prov_mat_path, prov_vec_path, bm25_mat_path, tfidf_vec_path)):
        return {"available": False}

    try:
        import joblib
        import numpy as np
        import scipy.sparse as sp
    except ImportError:
        return {"available": False}

    prov_vec = joblib.load(prov_vec_path)
    prov_mat = sp.load_npz(prov_mat_path)
    prov_df = np.bincount(prov_mat.indices, minlength=prov_mat.shape[1])
    prov_names = prov_vec.get_feature_names_out()

    tfidf_vec = joblib.load(tfidf_vec_path)
    bm25_mat = sp.load_npz(bm25_mat_path)
    term_df = np.bincount(bm25_mat.indices, minlength=bm25_mat.shape[1])
    term_names = tfidf_vec.get_feature_names_out()

    return {
        "available": True,
        "numDocs": int(bm25_mat.shape[0]),
        "bm25VocabSize": int(bm25_mat.shape[1]),
        "bm25Nnz": int(bm25_mat.nnz),
        "provisionVocabSize": int(prov_mat.shape[1]),
        "provisionNnz": int(prov_mat.nnz),
        "provNames": prov_names,
        "provDf": prov_df,
        "termNames": term_names,
        "termDf": term_df,
    }


def parse_recorded_judipl_transcript(transcript_path: Path, config_path: Path) -> dict[str, Any]:
    """
    Extracts the recorded Jud-IPL dataset statistics from the preserved Kaggle
    review transcript and deployment_config.json.
    Explicitly flags that the raw case_files_total.csv is not present locally.
    """
    if not transcript_path.exists():
        return {
            "available": False,
            "reason": "Jud-IPL raw CSV and transcript are not present on disk.",
        }

    text = transcript_path.read_text(encoding="utf-8")
    deploy_cfg = load_json_readonly(config_path) if config_path.exists() else {}

    def _extract_int(pattern: str) -> int | None:
        m = re.search(pattern, text)
        return int(m.group(1).replace(",", "")) if m else None

    raw_rows = _extract_int(r"Original rows:\s*([\d,]+)")
    cleaned_rows = _extract_int(r"Final master rows:\s*([\d,]+)")
    retrieval_rows = _extract_int(r"Retrieval eligible:\s*([\d,]+)")

    # Extract Cell 13 cleaned label counts
    labels = {}
    for label in ("Rejected", "Accepted", "Other"):
        m = re.search(rf"Labels:\s*[\s\S]*?{label}\s*:\s*([\d,]+)", text)
        if m:
            labels[label] = int(m.group(1).replace(",", ""))

    # Extract Cell 13 case categories
    categories = {}
    for cat in ("civil", "Unknown", "criminal"):
        m = re.search(rf"Case category:\s*[\s\S]*?{cat}\s*:\s*([\d,]+)", text)
        if m:
            categories[cat] = int(m.group(1).replace(",", ""))

    # Extract Cell 13 case types
    case_types = {}
    ct_block = re.search(r"Case type:\s*\n([\s\S]*?)\n\nText availability:", text)
    if ct_block:
        for line in ct_block.group(1).splitlines():
            m = re.match(r"^\s*([a-zA-Z ]+?)\s*:\s*([\d,]+)\s*$", line)
            if m:
                case_types[m.group(1).strip()] = int(m.group(2).replace(",", ""))

    # Extract Cell 14 category x outcome percentages
    cat_outcomes = {}
    for cat in ("civil", "criminal", "Unknown"):
        m = re.search(
            rf"{cat}:\s*\nAccepted\s+([\d.]+)%\s*\nOther\s+([\d.]+)%\s*\nRejected\s+([\d.]+)%",
            text,
        )
        if m:
            cat_outcomes[cat] = {
                "AcceptedPct": float(m.group(1)),
                "OtherPct": float(m.group(2)),
                "RejectedPct": float(m.group(3)),
            }

    return {
        "available": True,
        "sourceStatus": "recorded_notebook_transcript_raw_csv_pending",
        "liveRecomputedFromCsv": False,
        "datasetName": "Jud-IPL Indian Legal Judgement Prediction Dataset (bhavyabj/jud-ipl-indian-legal-judgement-prediction-dataset)",
        "provenanceNote": (
            "Extracted from NyaySathi_DS_Notebook_Review_Transcript.txt (Cells 12-14) and "
            "deployment_config.json. Raw case_files_total.csv is not stored locally."
        ),
        "rawRecords": raw_rows,
        "cleanedUniqueRecords": cleaned_rows,
        "retrievalEligibleRecords": retrieval_rows,
        "outcomes": [
            {
                "label": k,
                "count": v,
                "percentage": round((v / cleaned_rows) * 100, 2) if cleaned_rows else None,
            }
            for k, v in labels.items()
        ],
        "categories": [
            {
                "category": k,
                "count": v,
                "percentage": round((v / cleaned_rows) * 100, 2) if cleaned_rows else None,
                "outcomeRatesPct": cat_outcomes.get(k),
            }
            for k, v in categories.items()
        ],
        "caseTypes": [
            {
                "caseType": k,
                "count": v,
                "percentage": round((v / cleaned_rows) * 100, 2) if cleaned_rows else None,
            }
            for k, v in case_types.items()
        ],
        "modelMetadata": {
            "modelType": deploy_cfg.get("model_type"),
            "trainingRecords": deploy_cfg.get("training_records"),
            "testRecords": deploy_cfg.get("test_records"),
            "recordedAccuracyPct": deploy_cfg.get("model_accuracy"),
            "recordedMacroF1Pct": deploy_cfg.get("model_macro_f1"),
        },
    }


def load_all_sources(paths: DatasetPaths | None = None) -> dict[str, Any]:
    paths = paths or DatasetPaths()
    return {
        "sentences": load_csv_readonly(paths.sentences_csv),
        "cleaned_sentences": load_csv_readonly(paths.cleaned_sentences_csv),
        "fir_ipc_csv": load_csv_readonly(paths.fir_ipc_csv),
        "cases_json": load_json_readonly(paths.cases_json),
        "penalties_json": load_json_readonly(paths.penalties_json),
        "fir_ipc_json": load_json_readonly(paths.fir_ipc_json),
        "jud_ipl_recorded": parse_recorded_judipl_transcript(
            paths.ds_transcript_txt, paths.deployment_config_json
        ),
        "v2_corpus": load_v2_corpus_aggregates(paths.v2_retrieval_dir),
        "v2_nlp": load_v2_nlp_distributions(paths.v2_retrieval_dir),
        "v2_outcome_metadata": load_optional_json_readonly(paths.v2_outcome_dir / "model_metadata.json"),
    }

