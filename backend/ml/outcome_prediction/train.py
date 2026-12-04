"""Phase 3C.2 leakage-corrected training, evaluation, and v2 artifact packaging."""

from __future__ import annotations

import argparse
import json
import platform
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any

import joblib
import numpy as np
import pandas as pd
import scipy
import sklearn
from sklearn.base import clone
from sklearn.calibration import CalibratedClassifierCV
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.svm import LinearSVC

from .config import (
    ALLOWED_CASE_CATEGORIES,
    ALLOWED_FEATURE_COLUMNS,
    ARTIFACTS_DIR,
    DEFAULT_DATASET_PATH,
    DEFAULT_EVAL_REPORT_PATH,
    DEFAULT_FEATURE_SCHEMA_PATH,
    DEFAULT_METADATA_PATH,
    DEFAULT_MODEL_PATH,
    LEAKAGE_COLUMNS,
    MIN_CASE_TYPE_SUPPORT,
    PREPROCESSED_FEATURE_COLUMNS,
    RANDOM_STATE,
    SCHEMA_VERSION,
    TARGET_COLUMN,
    TEMPORAL_CUTOFF_YEAR,
    UNSEEN_CATEGORY_TOKEN,
    V1_EVAL_REPORT_PATH,
    VALID_LABELS,
)
from .data_loader import extract_temporal_audit_splits, load_and_split_dataset
from .evaluate import compute_slice_metrics, evaluate_predictions
from .feature_engineering import build_v2_structured_preprocessor
from .preprocessing import build_feature_frame


def _candidate_estimators() -> list[tuple[str, str, Any]]:
    """Ordered model comparison list: baselines, linear, balanced, calibrated SVM, and tree ensembles."""
    return [
        (
            "v2_dummy_majority",
            "Majority-class baseline (DummyClassifier most_frequent)",
            DummyClassifier(strategy="most_frequent"),
        ),
        (
            "v2_dummy_prior",
            "Class-prior baseline (DummyClassifier prior)",
            DummyClassifier(strategy="prior"),
        ),
        (
            "v2_logreg_c01",
            "Structured OHE(cat, type) + LogisticRegression(C=0.1)",
            LogisticRegression(C=0.1, max_iter=500, solver="lbfgs", random_state=RANDOM_STATE),
        ),
        (
            "v2_logreg_c10",
            "Structured OHE(cat, type) + LogisticRegression(C=1.0)",
            LogisticRegression(C=1.0, max_iter=500, solver="lbfgs", random_state=RANDOM_STATE),
        ),
        (
            "v2_logreg_balanced",
            "Structured OHE(cat, type) + LogisticRegression(C=1.0, class_weight='balanced')",
            LogisticRegression(
                C=1.0,
                max_iter=500,
                solver="lbfgs",
                class_weight="balanced",
                random_state=RANDOM_STATE,
            ),
        ),
        (
            "v2_linearsvc_cal_c05",
            "Structured OHE(cat, type) + Calibrated LinearSVC(C=0.5, cv=5)",
            CalibratedClassifierCV(
                estimator=LinearSVC(C=0.5, random_state=RANDOM_STATE),
                cv=5,
                method="sigmoid",
            ),
        ),
        (
            "v2_hist_gbdt",
            "Structured OHE(cat, type) + HistGradientBoostingClassifier",
            HistGradientBoostingClassifier(
                max_iter=150,
                learning_rate=0.08,
                max_depth=6,
                min_samples_leaf=30,
                random_state=RANDOM_STATE,
            ),
        ),
        (
            "v2_random_forest",
            "Structured OHE(cat, type) + RandomForestClassifier(n_estimators=200, max_depth=8)",
            RandomForestClassifier(
                n_estimators=200,
                max_depth=8,
                min_samples_leaf=20,
                random_state=RANDOM_STATE,
                n_jobs=-1,
            ),
        ),
    ]


def _predict_pipe(pipe: Pipeline, X_df: pd.DataFrame) -> tuple[np.ndarray, np.ndarray | None, list[str]]:
    y_pred = pipe.predict(X_df)
    proba = pipe.predict_proba(X_df) if hasattr(pipe, "predict_proba") else None
    classes = [str(c) for c in pipe.classes_]
    return y_pred, proba, classes


def _load_v1_comparison() -> dict[str, Any] | None:
    if not V1_EVAL_REPORT_PATH.exists():
        return None
    rep = json.loads(V1_EVAL_REPORT_PATH.read_text(encoding="utf-8"))
    meta = rep.get("metadata", {})
    test_m = meta.get("test_metrics_winner", {})
    return {
        "model_version": meta.get("model_version"),
        "selected_model": meta.get("selected_model"),
        "modeled_rows": meta.get("dataset_provenance", {}).get("final_modeled_rows"),
        "features_used": meta.get("preprocessed_feature_columns"),
        "test_accuracy": test_m.get("accuracy"),
        "test_macro_f1": test_m.get("macro_f1"),
        "test_log_loss": test_m.get("log_loss"),
        "test_roc_auc_ovr_macro": test_m.get("roc_auc_ovr_macro"),
        "test_ece_10_bins": test_m.get("ece_10_bins"),
        "why_deprecated": (
            "Phase 3C v1 used truncated judgment text `case_info` (which leaked operative verdict "
            "clauses such as 'is allowed' and 'disposed of accordingly' in shorter judgments) and encoded "
            "missing `case_type == unknown` (565/565 labeled Other) as an artificial +2.675 target shortcut."
        ),
    }


def _build_feature_schema_doc(bundle_summary: dict[str, object]) -> dict[str, Any]:
    return {
        "schema_version": SCHEMA_VERSION,
        "approved_input_columns": list(ALLOWED_FEATURE_COLUMNS),
        "preprocessed_feature_columns": list(PREPROCESSED_FEATURE_COLUMNS),
        "allowed_case_categories": list(ALLOWED_CASE_CATEGORIES),
        "allowed_case_types": bundle_summary["allowed_case_types"],
        "min_case_type_support": MIN_CASE_TYPE_SUPPORT,
        "missing_or_unseen_handling": {
            "sentinel_token": UNSEEN_CATEGORY_TOKEN,
            "encoding_strategy": "OneHotEncoder(handle_unknown='ignore') -> all-zero vector",
            "shortcut_prevention": (
                "No 'unknown' category token is fitted; training rows with missing `case_type` "
                "(100% Other artifact) or missing `case_category` are excluded from supervised fitting."
            ),
        },
        "excluded_columns": {
            "Unnamed: 0": "Row index",
            "name": "Document filename identifier (used only for deduplication)",
            "judgement": "Direct post-judgment court decision text",
            "proof_sentence": "Post-judgment supporting verdict sentence",
            "tokens": "Post-judgment token count",
            "sentences": "Post-judgment sentence count",
            "case_info": (
                "Excluded in v2 because it is a 5000-char truncated judgment document lacking separable "
                "pre-judgment fact/pleading sections and leaking operative dispositions in shorter orders."
            ),
        },
        "feature_audit_matrix": [
            {
                "column": "case_category",
                "meaning": "Civil vs Criminal jurisdiction",
                "available_pre_judgment": True,
                "missingness_strategy": "Excluded during supervised training; mapped neutrally to all-zeros at inference",
                "leakage_risk": "Low after isolating parser-missing rows",
                "decision": "INCLUDE",
            },
            {
                "column": "case_type",
                "meaning": "Procedural filing petition/appeal category",
                "available_pre_judgment": True,
                "missingness_strategy": "Excluded 622 NaN rows (100% Other artifact); >=15 support filter; all-zero fallback",
                "leakage_risk": "Low after removing `unknown` shortcut; reflects filing-stage posture",
                "decision": "INCLUDE",
            },
            {
                "column": "case_info",
                "meaning": "First <=5000 chars of Indian Kanoon judgment document",
                "available_pre_judgment": False,
                "missingness_strategy": "N/A",
                "leakage_risk": "HIGH (direct operative verdict phrases & judge sign-offs in <5000-char orders)",
                "decision": "EXCLUDE",
            },
            {
                "column": "judgement / proof_sentence / tokens / sentences",
                "meaning": "Post-judgment text and lengths",
                "available_pre_judgment": False,
                "missingness_strategy": "N/A",
                "leakage_risk": "CRITICAL (direct target & outcome length leakage)",
                "decision": "EXCLUDE",
            },
        ],
    }


def run_training(
    dataset_path: Path | str = DEFAULT_DATASET_PATH,
    artifacts_dir: Path | str = ARTIFACTS_DIR,
) -> dict[str, Any]:
    """Execute Phase 3C.2 leakage-free training, validation selection, test eval, and v2 save."""
    out_dir = Path(artifacts_dir)
    out_dir.mkdir(parents=True, exist_ok=True)

    t_start = time.perf_counter()
    print(f"[Phase 3C.2] Loading & filtering dataset from: {dataset_path}", flush=True)
    bundle = load_and_split_dataset(dataset_path=dataset_path, compute_checksum=True)
    print(
        f"[Phase 3C.2] Loaded clean splits in {time.perf_counter() - t_start:.1f}s -> "
        f"train={len(bundle.train_df)}, val={len(bundle.val_df)}, test={len(bundle.test_df)}",
        flush=True,
    )

    X_train_df = build_feature_frame(bundle.train_df)
    y_train = bundle.train_df[TARGET_COLUMN].astype(str)

    X_val_df = build_feature_frame(bundle.val_df)
    y_val = bundle.val_df[TARGET_COLUMN].astype(str)

    X_test_df = build_feature_frame(bundle.test_df)
    y_test = bundle.test_df[TARGET_COLUMN].astype(str)

    base_pre = build_v2_structured_preprocessor(
        allowed_categories=bundle.allowed_categories,
        allowed_case_types=bundle.allowed_case_types,
        sparse_output=False,
    )
    # Inspect transformed matrix dimensionality strictly on train.
    X_tr_sample = base_pre.fit_transform(X_train_df)
    print(
        f"[Phase 3C.2] Structured feature space shape={X_tr_sample.shape} "
        f"(categories={len(bundle.allowed_categories)}, case_types={len(bundle.allowed_case_types)})",
        flush=True,
    )

    val_results: list[dict[str, Any]] = []
    trained_pipes: dict[str, Pipeline] = {}

    print("[Phase 3C.2] Evaluating candidates on validation split...", flush=True)
    for name, desc, clf in _candidate_estimators():
        t0 = time.perf_counter()
        pipe = Pipeline(
            steps=[
                ("preprocessor", clone(base_pre)),
                ("classifier", clf),
            ]
        )
        pipe.fit(X_train_df, y_train)
        fit_secs = round(time.perf_counter() - t0, 2)

        y_pred_val, proba_val, classes = _predict_pipe(pipe, X_val_df)
        metrics_val = evaluate_predictions(y_val, y_pred_val, proba_val, classes)

        y_pred_tr, proba_tr, _ = _predict_pipe(pipe, X_train_df)
        metrics_tr = evaluate_predictions(y_train, y_pred_tr, proba_tr, classes)

        val_results.append(
            {
                "name": name,
                "description": desc,
                "fit_seconds": fit_secs,
                "train_accuracy": metrics_tr["accuracy"],
                "train_macro_f1": metrics_tr["macro_f1"],
                "val": metrics_val,
            }
        )
        trained_pipes[name] = pipe
        print(
            f"  - {name:22s} | fit={fit_secs:5.2f}s | "
            f"val_acc={metrics_val['accuracy']:.4f} | "
            f"val_macro_f1={metrics_val['macro_f1']:.4f} | "
            f"val_logloss={metrics_val['log_loss']} | "
            f"val_auc={metrics_val['roc_auc_ovr_macro']}",
            flush=True,
        )

    prior_entry = next(r for r in val_results if r["name"] == "v2_dummy_prior")
    prior_ll = float(prior_entry["val"]["log_loss"])

    # Prefer models that preserve calibrated probability quality (better Log Loss than marginal prior)
    # and achieve highest Macro F1 (with lower Log Loss as tiebreaker).
    non_dummy = [r for r in val_results if not r["name"].startswith("v2_dummy_")]
    calibrated_candidates = [
        r for r in non_dummy if r["val"]["log_loss"] is not None and r["val"]["log_loss"] < prior_ll
    ]
    pool = calibrated_candidates if calibrated_candidates else non_dummy
    winner_entry = max(
        pool,
        key=lambda r: (
            r["val"]["macro_f1"],
            -(r["val"]["log_loss"] if r["val"]["log_loss"] is not None else 999.0),
        ),
    )
    winner_name = winner_entry["name"]
    winner_pipeline = trained_pipes[winner_name]
    print(f"\n[Phase 3C.2] Selected calibrated v2 winner: {winner_name}", flush=True)

    # Strictly ONCE: evaluate held-out test split on winning v2 pipeline & majority baseline.
    y_pred_test, proba_test, classes_test = _predict_pipe(winner_pipeline, X_test_df)
    test_metrics = evaluate_predictions(y_test, y_pred_test, proba_test, classes_test)
    slice_metrics = compute_slice_metrics(X_test_df, y_test, y_pred_test)

    majority_pipe = trained_pipes["v2_dummy_majority"]
    y_pred_maj_test, proba_maj_test, cls_maj = _predict_pipe(majority_pipe, X_test_df)
    test_majority_metrics = evaluate_predictions(y_test, y_pred_maj_test, proba_maj_test, cls_maj)

    print(
        f"[Phase 3C.2] Final Held-Out Test Metrics ({winner_name}): "
        f"acc={test_metrics['accuracy']:.4f} (majority={test_majority_metrics['accuracy']:.4f}), "
        f"macro_f1={test_metrics['macro_f1']:.4f}, logloss={test_metrics['log_loss']}, "
        f"brier={test_metrics['mean_ovr_brier']}, ece={test_metrics['ece_10_bins']}, "
        f"auc={test_metrics['roc_auc_ovr_macro']}",
        flush=True,
    )

    # Chronological / temporal robustness audit on dated subset (pre-2005 -> 2005+).
    temporal_report: dict[str, Any] | None = None
    temporal_splits = extract_temporal_audit_splits(bundle, cutoff_year=TEMPORAL_CUTOFF_YEAR)
    if temporal_splits is not None:
        pre_df, post_df = temporal_splits
        temporal_pipe = clone(winner_pipeline)
        temporal_pipe.fit(build_feature_frame(pre_df), pre_df[TARGET_COLUMN].astype(str))
        y_t_pred, proba_t, cls_t = _predict_pipe(temporal_pipe, build_feature_frame(post_df))
        t_metrics = evaluate_predictions(post_df[TARGET_COLUMN].astype(str), y_t_pred, proba_t, cls_t)
        temporal_report = {
            "cutoff_year": TEMPORAL_CUTOFF_YEAR,
            "train_pre_cutoff_rows": int(len(pre_df)),
            "eval_post_cutoff_rows": int(len(post_df)),
            "pre_cutoff_label_dist": pre_df[TARGET_COLUMN].value_counts(normalize=True).round(4).to_dict(),
            "post_cutoff_label_dist": post_df[TARGET_COLUMN].value_counts(normalize=True).round(4).to_dict(),
            "post_cutoff_metrics": t_metrics,
        }
        print(
            f"[Phase 3C.2] Temporal Audit (pre-{TEMPORAL_CUTOFF_YEAR} -> {TEMPORAL_CUTOFF_YEAR}+): "
            f"n={len(post_df)}, acc={t_metrics['accuracy']:.4f}, macro_f1={t_metrics['macro_f1']:.4f}, "
            f"auc={t_metrics['roc_auc_ovr_macro']}",
            flush=True,
        )

    model_path = out_dir / DEFAULT_MODEL_PATH.name
    metadata_path = out_dir / DEFAULT_METADATA_PATH.name
    eval_report_path = out_dir / DEFAULT_EVAL_REPORT_PATH.name
    schema_path = out_dir / DEFAULT_FEATURE_SCHEMA_PATH.name

    joblib.dump(winner_pipeline, model_path, compress=3)
    model_size_bytes = int(model_path.stat().st_size)

    feature_schema_doc = _build_feature_schema_doc(bundle.audit_summary)
    schema_path.write_text(json.dumps(feature_schema_doc, indent=2), encoding="utf-8")

    trained_at = datetime.now(timezone.utc).isoformat()
    v1_comp = _load_v1_comparison()
    metadata = {
        "schema_version": SCHEMA_VERSION,
        "model_version": f"phase3c2-{winner_name}-{datetime.now(timezone.utc).strftime('%Y%m%d')}",
        "selected_model": winner_name,
        "selected_model_description": winner_entry["description"],
        "trained_at_utc": trained_at,
        "classes": [str(c) for c in winner_pipeline.classes_],
        "target_label_semantics": {
            "Accepted": "Relief/appeal allowed or petition granted based on Jud-IPL outcome extraction",
            "Rejected": "Appeal/petition dismissed, rejected, or disposed against petitioner relief",
            "Other": "Mixed, procedural, partial, or non-binary orders from Jud-IPL labeler",
        },
        "allowed_input_columns": list(ALLOWED_FEATURE_COLUMNS),
        "preprocessed_feature_columns": list(PREPROCESSED_FEATURE_COLUMNS),
        "excluded_leakage_columns": list(LEAKAGE_COLUMNS),
        "training_configuration": {
            "random_state": RANDOM_STATE,
            "min_case_type_support": MIN_CASE_TYPE_SUPPORT,
            "missingness_policy": "Exclude NaN case_type/case_category in fit; all-zero fallback at inference",
            "text_policy": "Exclude `case_info` entirely due to unseparable post-judgment text leakage",
            "selection_criterion": "Highest validation Macro F1 among models beating marginal-prior Log Loss",
        },
        "artifact_size_bytes": model_size_bytes,
        "runtime_versions": {
            "python": platform.python_version(),
            "scikit_learn": sklearn.__version__,
            "joblib": joblib.__version__,
            "pandas": pd.__version__,
            "numpy": np.__version__,
            "scipy": scipy.__version__,
        },
        "dataset_provenance": bundle.audit_summary,
        "validation_metrics_winner": winner_entry["val"],
        "test_metrics_winner": test_metrics,
        "test_metrics_majority_baseline": test_majority_metrics,
        "temporal_audit": temporal_report,
        "phase3c_v1_comparison": v1_comp,
    }
    metadata_path.write_text(json.dumps(metadata, indent=2), encoding="utf-8")

    full_report = {
        "metadata": metadata,
        "feature_schema": feature_schema_doc,
        "validation_comparison": val_results,
        "test_slice_analysis": slice_metrics,
    }
    eval_report_path.write_text(json.dumps(full_report, indent=2), encoding="utf-8")
    print(f"[Phase 3C.2] Saved v2 artifacts cleanly to {out_dir} ({model_size_bytes:,} bytes)", flush=True)
    return full_report


def main() -> None:
    parser = argparse.ArgumentParser(description="Train & evaluate NyaySathi Phase 3C.2 v2 outcome predictor.")
    parser.add_argument("--dataset", type=str, default=str(DEFAULT_DATASET_PATH), help="Path to case_files_total.csv")
    parser.add_argument("--artifacts-dir", type=str, default=str(ARTIFACTS_DIR), help="Versioned v2 output directory")
    args = parser.parse_args()
    run_training(dataset_path=args.dataset, artifacts_dir=args.artifacts_dir)


if __name__ == "__main__":
    main()
