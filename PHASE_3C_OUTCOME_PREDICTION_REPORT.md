# PHASE 3C: LEAKAGE-FREE JUDICIAL OUTCOME PREDICTION REPORT

**Status:** COMPLETE (Offline Pipeline, Validated Artifacts & Tests Ready — Not Wired to Production API/Frontend Yet)  
**Target Environment Runtime Verified:** Python `3.14.0`, `scikit-learn==1.8.0`, `joblib==1.5.2`, `pandas==2.3.3`, `numpy==2.4.2`, `scipy==1.16.3`  
**Generated Model Artifact:** `backend/ml/outcome_prediction/artifacts/outcome_pipeline.joblib` (`2,345,387` bytes / ~2.24 MiB)  
**Model Version:** `phase3c-rich_logreg_c05-20261203` (`schema_version`: `3c.1.0`)

---

## 1. Dataset Verification Summary

- **Dataset Path:** `D:\Nyay-Sathi\case_files_total.csv`
- **File Size:** `879,162,942` bytes (~838.44 MiB), UTF-8 comma-delimited CSV
- **SHA-256 Checksum:** `ae55529155856f2f5ba78f9f0041eddbdc8d1a489b12052f4f8c80a21501d1ec`
- **Raw Shape:** `53,446` rows x `10` columns (`Unnamed: 0`, `name`, `case_category`, `case_type`, `case_info`, `judgement`, `tokens`, `sentences`, `label`, `proof_sentence`)
- **Deduplication & Filtering Audit:**
  - Dropped missing target labels (`2` rows): `53,444` rows remaining
  - Removed exact duplicate `name` identifiers: `8,768` duplicate rows removed -> `44,676` unique cases
  - Dropped records whose sanitized pre-judgment `case_info` text was empty: `1,168` rows -> **`43,508` modeled rows** across **`42,320` distinct similarity/text groups**
- **Class Distribution (`43,508` modeled rows):**
  - `Rejected`: `19,436` (`44.67%`)
  - `Accepted`: `17,433` (`40.07%`)
  - `Other`: `6,639` (`15.26%`)

---

## 2. Leakage Audit Findings

1. **Direct Post-Judgment Column Exclusion (`LEAKAGE_COLUMNS`):**
   - `judgement` and `proof_sentence` directly contain the judicial decision and supporting verdict sentences (`3,302` null `judgement`, rest full texts). Strictly excluded from CSV load (`usecols`) and blocked by schema guards.
   - `tokens` and `sentences` were verified on sampled cases (`n=3,000`) to correlate with `judgement` word length (`r = 0.5671`, mean `4,057.91` tokens vs mean `2,685.66` `judgement` words) rather than `case_info` word length (`r = 0.0176`, mean `245.96` words). Strictly excluded.
   - `Unnamed: 0` (row index) and `name` (file ID) excluded from features.
2. **In-Text Post-Judgment Metadata Sanitization (`sanitize_case_info`):**
   - Inspection of unique `case_info` texts (`44,676` rows) revealed embedded archival judgment headers: `date of judgment` (`38.96%`), `citation` reporter references (`16.18%`, e.g. `1987 air 94 1986 scc 4 524`), `citator info` (`6.45%`, e.g. `rf 1976 sc2237`), and `headnote` markers (`11.26%`).
   - `sanitize_case_info()` strips `date of judgment` stamps, `citation` blocks, `citator info` blocks, bare `headnote` labels, and trailing `judgment 1.` / `order 1.` stubs before feature extraction and at inference time.
   - *Scientific caveat:* Because the source Jud-IPL `case_info` field was originally parsed from Indian Kanoon judgment preambles rather than raw pre-filing plaints, some sanitized entries still retain judgment header phrasing (e.g., `"bench ..."`, `"leave granted"`), while `1,168` header-only records became empty after stripping citations/dates and were excluded rather than filled with mock text.
3. **Cross-Split Duplicate Text Isolation:**
   - Normalized `case_info` audit detected identical text strings shared across multiple distinct `name` IDs (both short generic stubs like `"order 1."` [691 rows] and longer duplicated petition headers).
   - Every non-trivial text (`len >= 40` chars) is hashed into a shared `group_id` before two-stage `StratifiedGroupKFold`, guaranteeing zero ID overlap and zero non-trivial text overlap across `train`, `val`, and `test`.

---

## 3. Target Variable & Problem Definition

- **Task:** 3-class multi-class classification of Supreme Court disposition outcome (`Accepted`, `Rejected`, `Other`) given pre-judgment `case_info`, `case_category`, and `case_type`.
- **Canonical Class Ordering:** Stored inside `outcome_pipeline.classes_` and `model_metadata.json` (`["Accepted", "Other", "Rejected"]`). Inference code reads `pipeline.classes_` dynamically and never hardcodes class index order.

---

## 4. Cleaning, Preprocessing & Split Strategy

- **Primary Evaluation Split (`71.4% / 14.3% / 14.3%` grouped stratified):**
  - `train`: `31,076` rows (`Rejected: 13,884`, `Accepted: 12,451`, `Other: 4,741`)
  - `val`: `6,216` rows (`Rejected: 2,776`, `Accepted: 2,491`, `Other: 949`)
  - `test`: `6,216` rows (`Rejected: 2,776`, `Accepted: 2,491`, `Other: 949`)
  - Verified split integrity (`overlap_verification`): `0` ID overlaps and `0` non-trivial (`>=40` chars) text overlaps across all three split pairs.
- **Temporal Out-of-Time Audit (`extract_temporal_audit_splits`):**
  - On the subset containing parseable `date of judgment` years (`1950–2010`, `~38.9%` of cases), created a separate chronological experiment training on pre-`2005` records (`13,873` rows) and evaluating on non-overlapping `2005–2010` records (`3,505` rows).

---

## 5. Feature Engineering

Implemented strictly inside `sklearn` transformers (`backend/ml/outcome_prediction/feature_engineering.py`) fitted exclusively on `train`:
- **Word n-grams TF-IDF:** `ngram_range=(1, 2)`, `min_df=3`, `max_df=0.90`, `sublinear_tf=True`, `max_features=45,000`
- **Character boundary n-grams (`char_wb`) TF-IDF:** `ngram_range=(3, 4)`, `min_df=15`, `max_df=0.90`, `sublinear_tf=True`, `max_features=25,000` (captures Indian statutory citations like `u/s`, `art.`, `cr.p.c.`, proper names, and legal morphology)
- **Categorical One-Hot Encoding:** `OneHotEncoder(handle_unknown="ignore")` over normalized `case_category_clean` and `case_type_clean`
- **Pre-judgment Structural Statistics (`PrejudgmentTextStatsExtractor` + `StandardScaler`):** 12 features computed strictly from `case_info_clean` (NEVER from dataset `tokens`/`sentences`): `log1p(char_len)`, `log1p(word_count)`, digit ratio, and regex indicators for statutory sections, constitutional articles, Acts, versus clauses, High Court references, appeals, writs, SLPs, and State/Union parties.

---

## 6. Model Selection & Validation Comparison

All 7 candidates were fitted on `train` (`31,076` rows) and compared on `val` (`6,216` rows) before ever touching `test`:

| Candidate | Fit (s) | Train Acc | Train Macro F1 | Val Acc | Val Macro F1 | Val Log Loss | Val Brier | Val ECE | Val ROC-AUC (OvR Macro) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `dummy_majority` | 18.54 | 0.4468 | 0.2059 | 0.4466 | 0.2058 | 19.9469 | 0.3689 | 0.5534 | 0.5000 |
| `baseline_logreg_word` | 29.01 | 0.7138 | 0.6974 | 0.5536 | 0.5523 | 0.8729 | 0.1788 | 0.0311 | 0.7108 |
| **`rich_logreg_c05` (Selected)** | **149.42** | **0.7403** | **0.7211** | **0.5589** | **0.5588** | **0.8700** | **0.1778** | **0.0259** | **0.7124** |
| `rich_logreg_c10` | 172.11 | 0.7847 | 0.7662 | 0.5545 | 0.5561 | 0.8829 | 0.1809 | 0.0588 | 0.7082 |
| `rich_linearsvc_cal_c025` | 432.27 | 0.7580 | 0.7301 | 0.5565 | 0.5527 | 0.8805 | 0.1799 | 0.0229 | 0.7062 |
| `rich_linearsvc_cal_c050` | 598.02 | 0.7913 | 0.7597 | 0.5481 | 0.5406 | 0.8883 | 0.1817 | 0.0218 | 0.7001 |
| `svd_hist_gbdt` | 41.29 | 0.7517 | 0.7400 | 0.5328 | 0.5386 | 0.8849 | 0.1821 | 0.0256 | 0.6867 |

**Selection Findings:**
1. Enriched features (word + char_wb + stats) with stronger L2 regularization (`C=0.5`) outperformed word-only TF-IDF (`+0.0065` Val Macro F1) and outperformed looser regularization (`C=1.0`, which overfit train `0.7662` while degrading validation Log Loss `0.8700 -> 0.8829`).
2. Direct `LogisticRegression(C=0.5)` beat both post-hoc calibrated `LinearSVC` variants (note `C=0.50` LinearSVC also emitted Liblinear convergence warnings) and outperformed non-linear `TruncatedSVD(96) + HistGradientBoostingClassifier` (`0.5386` Macro F1), confirming that high-dimensional sparse lexical features carry fine-grained statutory and procedural signal lost in 96-dimensional SVD projection.

---

## 7. Final Held-Out Test Evaluation (`rich_logreg_c05`, `n=6,216`)

Evaluated strictly once on the group-isolated test split:
- **Accuracy:** `0.5706` (`57.06%` vs `44.66%` majority floor)
- **Macro F1:** `0.5665` | **Weighted F1:** `0.5688`
- **Multi-class Log Loss:** `0.8572` | **Mean OvR Brier Score:** `0.1743`
- **ROC-AUC (OvR Macro / Weighted):** `0.7264` / `0.7015`
- **Expected Calibration Error (10 bins):** `0.0138` (`1.38%` mean absolute confidence-accuracy gap)

### Per-Class Held-Out Test Metrics

| Class | Precision | Recall | F1-Score | Support |
|---|---:|---:|---:|---:|
| `Accepted` | 0.5501 | 0.5203 | 0.5348 | 2,491 |
| `Other` | 0.7397 | 0.4552 | 0.5636 | 949 |
| `Rejected` | 0.5553 | 0.6553 | 0.6011 | 2,776 |

### Held-Out Test Confusion Matrix (Rows = True, Cols = Predicted: `Accepted`, `Other`, `Rejected`)

| True \ Pred | `Accepted` | `Other` | `Rejected` |
|---|---:|---:|---:|
| **`Accepted`** | **1,296** (52.03%) | 66 (2.65%) | 1,129 (45.32%) |
| **`Other`** | 189 (19.92%) | **432** (45.52%) | 328 (34.56%) |
| **`Rejected`** | 871 (31.38%) | 86 (3.10%) | **1,819** (65.53%) |

---

## 8. Calibration, Error Patterns & Temporal Robustness

- **Probability Calibration Reliability (Test Set `ECE = 0.0138`):**
  - `[0.4, 0.5)`: `n=1,357`, avg conf `0.4642` vs empirical acc `0.4488`
  - `[0.5, 0.6)`: `n=2,362`, avg conf `0.5467` vs empirical acc `0.5334`
  - `[0.6, 0.7)`: `n=1,446`, avg conf `0.6437` vs empirical acc `0.6279`
  - `[0.7, 0.8)`: `n=564`, avg conf `0.7418` vs empirical acc `0.7447`
  - `[0.8, 0.9)`: `n=167`, avg conf `0.8390` vs empirical acc `0.8623`
  - `[0.9, 1.0]`: `n=154`, avg conf `0.9638` vs empirical acc `0.9610`
- **Test Slice Analysis:**
  - **By Case Category:** `criminal` (`n=1,047`, Acc `0.5922`, F1 `0.5854`), `unknown` (`n=1,083`, Acc `0.5863`, F1 `0.5934`), `civil` (`n=4,086`, Acc `0.5609`, F1 `0.5493`).
  - **By Case Text Richness (`case_info_clean` length):**
    - `long (>=500 chars)` (`n=2,017`): **Acc `0.6386`, Macro F1 `0.6239`**
    - `medium (100-499 chars)` (`n=2,984`): Acc `0.5426`, Macro F1 `0.5497`
    - `short (<100 chars)` (`n=1,215`): Acc `0.5267`, Macro F1 `0.4907`
  - **Primary Error Pattern:** Confusion between `Accepted` and `Rejected` (~45% of true `Accepted` cases predicted as `Rejected`; ~31% vice versa), especially on brief case stubs under 500 characters where merits/evidence are unobserved in the header text.
- **Temporal Out-of-Time Audit (`pre-2005 -> 2005+`, `n=3,505`):**
  - Accuracy `0.5255`, Macro F1 `0.5336`, Log Loss `0.8788`, ECE `0.0528` (ROC-AUC `0.6679`). Shows realistic `~4.5 pp` accuracy decay under decade-level precedent shift.

---

## 9. Saved Artifacts & Version Compatibility

- **New Artifacts (all inside `backend/ml/outcome_prediction/artifacts/`):**
  - `outcome_pipeline.joblib` (`2,345,387` bytes, compressed `joblib==1.5.2`)
  - `model_metadata.json` (classes, schema, SHA-256 dataset provenance, runtime pins, val/test/temporal metrics)
  - `evaluation_report.json` (full 7-model validation table + test calibration bins + slice breakdown)
- **Dependency Pinning:** `backend/ml/requirements-ml.txt` pins `scikit-learn==1.8.0`, `joblib==1.5.2`, `pandas==2.3.3`, `numpy==2.4.2`, `scipy==1.16.3`.
- **Preservation:** Untouched legacy artifacts `D:\Nyay-Sathi\outcome_model.joblib`, `D:\Nyay-Sathi\retrieval_vectorizer.joblib`, and `D:\Nyay-Sathi\case_files_total.csv` were never overwritten or deleted.

---

## 10. Internal Prediction Interface & Automated Tests

- **Prediction Interface (`backend/ml/outcome_prediction/predict.py`):**
  - Exposes `OutcomePredictor`, `predict_outcome(case_info, case_category=None, case_type=None)`, and `predict_batch(records)` (NOT wired to live APIs/UI in Phase 3C).
  - Returns `predicted_outcome`, `confidence`, `margin`, `confidence_tier` (`high` / `moderate` / `low`), `probabilities` dynamically keyed by `pipeline.classes_`, `warnings` (short-input & stripped-metadata notices), `model_version`, and `schema_version`.
- **Verification Results:**
  - `python -m unittest backend.ml.outcome_prediction.test_model -v`: **9 tests passed** (`5.541s`), verifying leakage column rejection, sanitization, split disjointness, metadata/class alignment, deterministic inference, invalid-input rejection, and fresh subprocess artifact deserialization.
  - `python -m unittest backend.analytics.test_analytics -v`: **5 tests passed** (`0.119s`).
  - `npx tsc --noEmit` & `npm run build`: **0 errors** (`built in 14.04s`).

---

## 11. Honest Limitations & Safe Integration Guidance (Phase 3D+)

1. **Moderate Predictive Ceiling (~57% overall, ~64% on rich facts):** Historical Indian Supreme Court judgments often hinge on evidentiary credibility, oral advocacy, and discretionary relief uncaptured in case headers alone. UI integration MUST display calibrated probabilities (`high`/`moderate`/`low` tier) and disclaimers rather than deterministic win/loss claims.
2. **Legacy Artifact Divergence:** Existing `D:\Nyay-Sathi\outcome_model.joblib` (`sklearn 1.6.1`) fails to unpickle under `sklearn 1.8.0`; Phase 3D backend integration should migrate to `backend/ml/outcome_prediction/artifacts/outcome_pipeline.joblib` or run in a matching pinned service container (note Vercel's Node/lightweight Python bundle constraints mean large `scikit-learn`/`scipy` runtimes may require a dedicated Python backend host such as Render/Railway/Cloud Run rather than bare Vercel Serverless Functions).
3. **Training-Serving Domain Shift:** Citizens entering plain-language disputes may write differently from appellate court preambles; combining Gemini structured fact extraction (Phase 3D/3E) + similarity retrieval (`retrieval_vectorizer.joblib` rebuild in `sklearn 1.8.0`) with this calibrated classifier is recommended before production rollout.

