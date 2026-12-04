"""Honest evaluation, calibration, and slice-error analysis for outcome prediction."""

from __future__ import annotations

from typing import Any, Sequence

import numpy as np
import pandas as pd
from sklearn.metrics import (
    accuracy_score,
    brier_score_loss,
    classification_report,
    confusion_matrix,
    f1_score,
    log_loss,
    precision_score,
    recall_score,
    roc_auc_score,
)


def compute_multiclass_brier(y_true: Sequence[str], proba: np.ndarray, classes: Sequence[str]) -> float:
    """Compute mean One-vs-Rest Brier score across all classes (lower is better)."""
    y_arr = np.asarray(y_true)
    scores = []
    for idx, cls_name in enumerate(classes):
        y_bin = (y_arr == cls_name).astype(np.float64)
        scores.append(float(brier_score_loss(y_bin, proba[:, idx])))
    return float(np.mean(scores))


def compute_ece(
    y_true: Sequence[str],
    proba: np.ndarray,
    classes: Sequence[str],
    n_bins: int = 10,
) -> tuple[float, list[dict[str, float | int]]]:
    """Compute Expected Calibration Error (max-prob confidence vs empirical accuracy)."""
    y_arr = np.asarray(y_true)
    cls_arr = np.asarray(classes)
    pred_idx = np.argmax(proba, axis=1)
    pred_labels = cls_arr[pred_idx]
    confidences = proba[np.arange(len(proba)), pred_idx]
    correct = (pred_labels == y_arr).astype(np.float64)

    edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    bins_report: list[dict[str, float | int]] = []
    total = len(y_arr)
    for b in range(n_bins):
        lo, hi = float(edges[b]), float(edges[b + 1])
        mask = (confidences >= lo) & (confidences <= hi if b == n_bins - 1 else confidences < hi)
        count = int(np.sum(mask))
        if count == 0:
            bins_report.append(
                {"bin_low": round(lo, 2), "bin_high": round(hi, 2), "count": 0, "avg_conf": 0.0, "accuracy": 0.0}
            )
            continue
        avg_conf = float(np.mean(confidences[mask]))
        acc = float(np.mean(correct[mask]))
        ece += (count / total) * abs(acc - avg_conf)
        bins_report.append(
            {
                "bin_low": round(lo, 2),
                "bin_high": round(hi, 2),
                "count": count,
                "avg_conf": round(avg_conf, 4),
                "accuracy": round(acc, 4),
            }
        )
    return float(ece), bins_report


def evaluate_predictions(
    y_true: Sequence[str],
    y_pred: Sequence[str],
    proba: np.ndarray | None,
    classes: Sequence[str],
) -> dict[str, Any]:
    """Compute full classification, confusion-matrix, and calibration metrics."""
    y_true_list = list(y_true)
    y_pred_list = list(y_pred)
    cls_list = list(classes)

    acc = float(accuracy_score(y_true_list, y_pred_list))
    macro_precision = float(precision_score(y_true_list, y_pred_list, average="macro", zero_division=0))
    macro_recall = float(recall_score(y_true_list, y_pred_list, average="macro", zero_division=0))
    macro_f1 = float(f1_score(y_true_list, y_pred_list, average="macro", zero_division=0))
    weighted_f1 = float(f1_score(y_true_list, y_pred_list, average="weighted", zero_division=0))
    cls_report = classification_report(
        y_true_list,
        y_pred_list,
        labels=cls_list,
        output_dict=True,
        zero_division=0,
    )
    cm_raw = confusion_matrix(y_true_list, y_pred_list, labels=cls_list)
    row_sums = cm_raw.sum(axis=1, keepdims=True)
    cm_norm = np.divide(cm_raw, row_sums, out=np.zeros_like(cm_raw, dtype=float), where=row_sums != 0)

    metrics: dict[str, Any] = {
        "n_samples": len(y_true_list),
        "classes": cls_list,
        "accuracy": round(acc, 4),
        "macro_precision": round(macro_precision, 4),
        "macro_recall": round(macro_recall, 4),
        "macro_f1": round(macro_f1, 4),
        "weighted_f1": round(weighted_f1, 4),
        "per_class": {
            cls: {
                "precision": round(float(cls_report[cls]["precision"]), 4),
                "recall": round(float(cls_report[cls]["recall"]), 4),
                "f1": round(float(cls_report[cls]["f1-score"]), 4),
                "support": int(cls_report[cls]["support"]),
            }
            for cls in cls_list
        },
        "confusion_matrix_raw": cm_raw.tolist(),
        "confusion_matrix_normalized": [[round(float(x), 4) for x in row] for row in cm_norm],
    }

    if proba is not None:
        proba_arr = np.asarray(proba, dtype=np.float64)
        # Ensure columns sum cleanly to 1.0 within numerical precision.
        row_tot = proba_arr.sum(axis=1, keepdims=True)
        proba_safe = np.divide(proba_arr, row_tot, out=np.full_like(proba_arr, 1.0 / len(cls_list)), where=row_tot > 0)
        ll = float(log_loss(y_true_list, proba_safe, labels=cls_list))
        brier = compute_multiclass_brier(y_true_list, proba_safe, cls_list)
        ece, ece_bins = compute_ece(y_true_list, proba_safe, cls_list)
        try:
            roc_macro = float(
                roc_auc_score(y_true_list, proba_safe, multi_class="ovr", average="macro", labels=cls_list)
            )
            roc_weighted = float(
                roc_auc_score(y_true_list, proba_safe, multi_class="ovr", average="weighted", labels=cls_list)
            )
        except ValueError:
            roc_macro = None
            roc_weighted = None

        metrics["log_loss"] = round(ll, 4)
        metrics["mean_ovr_brier"] = round(brier, 4)
        metrics["ece_10_bins"] = round(ece, 4)
        metrics["calibration_bins"] = ece_bins
        metrics["roc_auc_ovr_macro"] = round(roc_macro, 4) if roc_macro is not None else None
        metrics["roc_auc_ovr_weighted"] = round(roc_weighted, 4) if roc_weighted is not None else None
    else:
        metrics["log_loss"] = None
        metrics["mean_ovr_brier"] = None
        metrics["ece_10_bins"] = None
        metrics["roc_auc_ovr_macro"] = None
        metrics["roc_auc_ovr_weighted"] = None

    return metrics


def _bucket_text_len(n: int) -> str:
    if n < 100:
        return "short (<100 chars)"
    if n < 500:
        return "medium (100-499 chars)"
    return "long (>=500 chars)"


def compute_slice_metrics(
    df_features: pd.DataFrame,
    y_true: Sequence[str],
    y_pred: Sequence[str],
) -> dict[str, list[dict[str, Any]]]:
    """Break down accuracy and Macro F1 across approved case_category and case_type slices."""
    work_cols: dict[str, list[Any]] = {
        "y_true": list(y_true),
        "y_pred": list(y_pred),
        "case_category": df_features["case_category_clean"].tolist(),
        "case_type": df_features["case_type_clean"].tolist(),
    }
    slice_specs: list[tuple[str, int]] = [("case_category", 10), ("case_type", 8)]
    if "case_info_clean" in df_features.columns:
        work_cols["len_bucket"] = [
            _bucket_text_len(len(str(t))) for t in df_features["case_info_clean"].tolist()
        ]
        slice_specs.append(("len_bucket", 5))

    work = pd.DataFrame(work_cols)

    slices: dict[str, list[dict[str, Any]]] = {}
    for col_name, top_k in slice_specs:
        rows: list[dict[str, Any]] = []
        top_vals = work[col_name].value_counts().head(top_k).index.tolist()
        for val in top_vals:
            sub = work[work[col_name] == val]
            rows.append(
                {
                    "slice": str(val),
                    "support": int(len(sub)),
                    "accuracy": round(float(accuracy_score(sub["y_true"], sub["y_pred"])), 4),
                    "macro_f1": round(
                        float(f1_score(sub["y_true"], sub["y_pred"], average="macro", zero_division=0)),
                        4,
                    ),
                }
            )
        slices[col_name] = rows
    return slices

