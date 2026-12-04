# PHASE 3C.2: LEAKAGE CORRECTION & MODEL RETRAINING REPORT

**Project:** NyaySathi — Judicial Data Intelligence System  
**Corrected Artifacts Location:** `backend/ml/outcome_prediction/artifacts/v2/`  
**Preserved v1 Artifacts Location:** `backend/ml/outcome_prediction/artifacts/` *(untouched)*  
**Model Version (`v2`):** `phase3c2-v2_linearsvc_cal_c05-20261203` (`schema_version`: `3c2.2.0`)  
**Dataset:** `D:\Nyay-Sathi\case_files_total.csv` (`879,162,942` bytes; SHA-256 `ae55529155856f2f5ba78f9f0041eddbdc8d1a489b12052f4f8c80a21501d1ec`)

---

## FINAL GATE CLASSIFICATION

> ### **`BLOCKER` — Not Ready for Individual-Case Production Outcome Prediction**
>
> **Core Conclusion:** Once post-judgment text leakage (`case_info`) and source-construction missingness shortcuts (`case_type == unknown`, `case_category == NaN`) are completely eliminated, the ONLY remaining verified pre-judgment features in `D:\Nyay-Sathi\case_files_total.csv` are two coarse filing categories (`case_category` and `case_type`). With these two fields alone (`9` binary indicators over `36,279` clean records), no model family outperforms a majority-class baseline on accuracy (`0.4565` vs `0.4571` majority baseline on held-out test, `0.5927` Macro OvR ROC-AUC).  
>
> **No defensible predictive model for individual litigant outcomes can be trained from the pre-judgment data currently available in this workspace.** While the `v2` engineering pipeline passes all leakage, split-isolation, calibration, and serialization checks cleanly, deploying `v2` (or leaky `v1`) as an "AI Case Win/Loss Predictor" would mislead citizens. Instead, `v2` should only be used—if at all—for **descriptive historical disposition base-rate context** alongside real precedent retrieval and statutory guidance, until genuine pre-judgment plaint/petition text is acquired.

---

## 1. Root Cause of Each Leakage Issue Identified in Phase 3C.1

1. **Unstructured Post-Judgment Text Leakage (`case_info`):**
   - Structural audit across `44,676` deduplicated cases established that `case_info` is NOT pre-filing plaint or petition text—it is `full_judgment_document[:5000]` truncated from Indian Kanoon court rulings.
   - Separable pre-judgment section headings essentially do not exist (`'facts of the case'`: `1.48%`, `'brief facts'`: `1.29%`, `'background'`: `1.39%`, `'question of law'`: `1.07%`, `'heard learned counsel'`: `2.57%`).
   - `34.01%` of rows have zero preamble before `"judgment"` / `"order"` (including `4,131` rows beginning directly with `"judgment ..."`), and even pre-marker preambles (`median = 95` chars) frequently contain `"reportable"` or `"criminal appeal ... arising out of slp"` (post-leave-grant / post-judgment statuses) with zero substantive case facts.
   - Consequently, concise Supreme Court judgments (`<5,000` chars) embedded operative holding sentences directly inside `case_info` (`"the appeal is allowed"`, `"disposed of accordingly"`, `"we allow"`, `"we dismiss"`), which Phase 3C `v1` exploited (`word_tfidf__is allowed` `+1.576`, `word_tfidf__disposed of` `+1.675`).
2. **Missingness-as-Target Artifact (`case_type == NaN` & `case_category == NaN`):**
   - Across all `44,676` unique cases, **`622 / 622` (`100.00%`) of missing `case_type` rows carry `label == "Other"`** (`0` Accepted, `0` Rejected). Inspection of `case_info` / `proof_sentence` confirmed Jud-IPL regex parsing failed on non-standard orders/miscellaneous filings and defaulted `label` to `Other`.
   - Even after dropping `case_type == NaN`, the remaining `7,775` missing `case_category` rows exhibited an elevated `18.57%` `Other` rate (vs `13.83% civil` and `11.55% criminal`), confirming parser-failure correlation rather than a safe citizen-facing category.

---

## 2. Original (`v1`) vs. Corrected (`v2`) Feature Schema

Saved formally in [`artifacts/v2/feature_schema.json`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/ml/outcome_prediction/artifacts/v2/feature_schema.json):

| Column | Phase 3C `v1` | Phase 3C.2 `v2` | Availability Before Judgment | Missingness & Correlation Audit | Final Decision |
|---|---|---|---|---|---|
| `Unnamed: 0`, `name` | Excluded | Excluded | N/A (ID/index) | `name` used solely for deduplication (`8,768` dups removed) | **EXCLUDE** |
| `judgement`, `proof_sentence`, `tokens`, `sentences` | Excluded | Excluded | No (post-judgment output & length) | Direct outcome & decision length leakage | **EXCLUDE** |
| `case_info` / `case_info_clean` | Included (TF-IDF + 12 stats) | **Excluded** | No (truncated judgment doc `[:5000]`) | Unseparable court reasoning, judge headers, & short-order verdicts (`84.6% Accepted` on `"appeal allowed"`) | **EXCLUDE** |
| `case_category` | Included (with `"unknown"`) | **Included (`civil`, `criminal`)** | Yes | `7,775` parser-NaN rows excluded in training; missing/unseen maps to all-zero vector (`UNSEEN_CATEGORY_TOKEN` ignored) | **INCLUDE (neutral missingness)** |
| `case_type` | Included (with `"unknown"`) | **Included (7 types, support `>=15`)** | Yes | `622` NaN rows (`100% Other`) excluded in training; `appeal`, `writ petition`, `special leave petition`, `contempt petition`, `election petition`, `review petition`, `transfer petition`; missing/unseen maps to all-zero vector | **INCLUDE (neutral missingness)** |

---

## 3. Text Exclusion Decision & Investigation of Alternative Pre-Judgment Sources

- **Decision:** In accordance with Step 1 rules, **`case_info` is completely excluded** from `v2` modeling and prediction frames (`build_feature_frame()` emits solely `["case_category_clean", "case_type_clean"]`; `assert_no_leakage_columns()` rejects `case_info` and `case_info_clean`).
- **Workspace Data Source Investigation:** Inspected all structured files in `D:\Nyay-Sathi\`:
  - `fir-ipc_dataset.csv` (`119,654` bytes): Penal Code section definitions (`Section`, `Title`, `Description`) — no case outcomes.
  - `Indian_Court_Sentences_500.csv` (`34,689` bytes) & `cleaned_sentences.csv` (`33,033` bytes): Post-conviction sentence dataset (`case_id`, `case_type`, `court`, `status`, `year`, `fine`) — post-conviction sentencing data, not pre-judgment case outcomes.
  - **Finding:** No alternative corpus with genuine pre-judgment fact/pleading text and Supreme Court outcome labels exists locally.

---

## 4. Case-Type Missingness Remediation

- **Training Policy:** Removed `622` deduplicated rows where `case_type` was `NaN` (`100% Other` artifact) and `7,775` remaining rows where `case_category` was `NaN` (`18.57% Other` parser-failure skew), yielding **`36,279` clean complete-metadata records** across **`35,197` unique groups**.
- **Inference Policy:** Restricted `OneHotEncoder` categories to `[("civil", "criminal"), allowed_case_types]` with `handle_unknown="ignore"`. Both `None`, `""`, `"unknown"`, and unseen strings normalize to `UNSEEN_CATEGORY_TOKEN` (`__UNSEEN_OR_MISSING__`) and transform to an **all-zero vector**—eliminating any artificial `"unknown"` → `Other` weight shortcut without fabricating categories or adding synthetic rows.

---

## 5. Training & Split Methodology

- **Deduplication & Group Isolation (`data_loader.py`):**
  - `53,446` raw rows → `53,444` valid labels → `44,676` unique `name`s → `36,279` complete-metadata rows (`Rejected`: `16,577` [`45.69%`], `Accepted`: `14,855` [`40.95%`], `Other`: `4,847` [`13.36%`]).
  - `group_id` derived from sanitized `case_info` SHA-1 hash (`len >= 40`) before discarding `case_info`, isolating underlying duplicate/related documents across splits via two-stage `StratifiedGroupKFold` (`random_state=42`).
- **Disjoint Splits:**
  - `train`: `25,913` (`Rejected: 11,840`, `Accepted: 10,611`, `Other: 3,462`)
  - `val`: `5,183` (`Rejected: 2,368`, `Accepted: 2,122`, `Other: 693`)
  - `test`: `5,183` (`Rejected: 2,369`, `Accepted: 2,122`, `Other: 692`)
  - Verified **`0` ID overlaps**, **`0` `group_id` overlaps**, and **`0` `>=40`-char text overlaps** across all split pairs.
- **Model Selection Policy:** Fitted OHE strictly on `train`, compared 8 candidates on `val`, selected the highest Validation Macro F1 candidate that beats the marginal class-prior Log Loss (`0.9925`), then evaluated **once** on held-out `test`.

---

## 6. Model Comparisons (Validation Set, `n = 5,183`)

| Candidate | Fit (s) | Train Acc | Train Macro F1 | Val Acc | Macro Prec | Macro Rec | Val Macro F1 | Val Log Loss | Val Brier | Val ECE | Val OvR Macro AUC |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `v2_dummy_majority` | 0.02 | 0.4569 | 0.2091 | 0.4569 | 0.1523 | 0.3333 | 0.2091 | 19.5761 | 0.3621 | 0.5431 | 0.5000 |
| `v2_dummy_prior` | 0.02 | 0.4569 | 0.2091 | 0.4569 | 0.1523 | 0.3333 | 0.2091 | 0.9925 | 0.2019 | 0.0000 | 0.5000 |
| `v2_logreg_c01` | 0.09 | 0.4623 | 0.2451 | 0.4588 | 0.4798 | 0.3436 | 0.2383 | **0.9605** | **0.1978** | 0.0133 | **0.5937** |
| `v2_logreg_c10` | 0.11 | 0.4623 | 0.2451 | 0.4588 | 0.4798 | 0.3436 | 0.2383 | 0.9609 | 0.1979 | 0.0137 | **0.5937** |
| `v2_logreg_balanced` | 0.10 | 0.3387 | 0.3334 | 0.3299 | 0.3714 | 0.4363 | 0.3245 | 1.0534 | 0.2156 | 0.1074 | **0.5949** |
| **`v2_linearsvc_cal_c05` (Selected)** | **0.35** | **0.4619** | **0.2689** | **0.4598** | **0.4253** | **0.3573** | **0.2657** | **0.9609** | **0.1979** | **0.0039** | **0.5935** |
| `v2_hist_gbdt` | 1.83 | 0.4650 | 0.2782 | 0.4588 | 0.4139 | 0.3558 | 0.2627 | 0.9614 | 0.1979 | 0.0119 | 0.5924 |
| `v2_random_forest` | 0.44 | 0.4651 | 0.2792 | 0.4580 | 0.4054 | 0.3553 | 0.2630 | 0.9614 | 0.1979 | 0.0169 | 0.5915 |

*(Note: `v2_logreg_balanced` raised Macro F1 to `0.3245` solely by aggressive minority threshold weighting, cutting accuracy by `-12.9 pp` to `0.3299` and degrading Log Loss to `1.0534`—worse than unconditional `v2_dummy_prior` Log Loss `0.9925`—and was rightly rejected under calibration-aware selection.)*

---

## 7. Complete Held-Out Test Evaluation (`v2_linearsvc_cal_c05`, `n = 5,183`)

- **Overall Test Metrics:**
  - **Accuracy:** `0.4565` *(vs **Majority Baseline: `0.4571`**, difference `-0.06 pp`)*
  - **Macro Precision / Macro Recall:** `0.3881` / `0.3548`
  - **Macro F1 / Weighted F1:** `0.2647` / `0.3136` *(vs Majority Baseline: `0.2091` / `0.2868`)*
  - **Log Loss / Mean OvR Brier / 10-bin ECE:** `0.9594` / `0.1975` / `0.0083`
  - **OvR ROC-AUC (Macro / Weighted):** `0.5927` / `0.5633`

### Per-Class Held-Out Test Metrics & Confusion Matrix (`[Accepted, Other, Rejected]`)

| Class | Precision | Recall | F1-Score | Support | Predicted as `Accepted` | Predicted as `Other` | Predicted as `Rejected` |
|---|---:|---:|---:|---:|---:|---:|---:|
| **`Accepted`** | 0.2892 | 0.0113 | 0.0218 | 2,122 | **24** (1.13%) | 40 (1.89%) | 2,058 (96.98%) |
| **`Other`** | 0.4145 | 0.0910 | 0.1493 | 692 | 18 (2.60%) | **63** (9.10%) | 611 (88.29%) |
| **`Rejected`** | 0.4606 | 0.9620 | 0.6229 | 2,369 | 41 (1.73%) | 49 (2.07%) | **2,279** (96.20%) |

### Comparison Against Preserved Phase 3C `v1` & Explanation of Drop
- **Phase 3C `v1` (`rich_logreg_c05`, `43,508` rows, leaky text + `unknown` shortcut):** Test Accuracy `0.5706`, Macro F1 `0.5665`, Log Loss `0.8572`, Macro ROC-AUC `0.7264`.
- **Phase 3C.2 `v2` (`v2_linearsvc_cal_c05`, `36,279` clean rows, `(case_category, case_type)` only):** Test Accuracy `0.4565` (`-11.41 pp`), Macro F1 `0.2647` (`-30.18 pp`), Macro ROC-AUC `0.5927` (`-0.1337`).
- **Why scores dropped:** `v1`'s extra accuracy depended heavily on post-judgment leakage (short-order holdings & judge sign-offs inside `case_info`) plus the deterministic `case_type == unknown` → `Other` artifact. Stripping those leaves only category/petition-type prior distributions (`9` binary indicators), which have nearly identical civil (`0.4565` acc, `0.2636` F1) and criminal (`0.4564` acc, `0.2693` F1) rates and only modest `case_type` separation (`transfer petition`: `85.0%` acc [`n=40`, predominantly `Other`], `appeal`: `50.72%`, `writ petition`: `40.58%`, `special leave petition`: `41.27%`).

---

## 8. Temporal Generalization (`pre-2005` → `2005+`, Dated Complete-Metadata Subset)

- **Train (`<2005`):** `11,862` rows (`Rejected: 47.48%`, `Accepted: 39.73%`, `Other: 12.79%`)
- **Eval (`>=2005`, group-disjoint):** `3,390` rows (`Accepted: 44.78%`, `Rejected: 44.07%`, `Other: 11.15%`)
- **Post-2005 Metrics:** Accuracy `0.4448`, Macro Precision `0.2942`, Macro Recall `0.3733`, Macro F1 `0.2773`, Weighted F1 `0.2938`, Log Loss `0.9527`, Brier `0.1964`, ECE `0.0272`, Macro ROC-AUC `0.5775`. Because prior shifts flipped `Accepted` slightly ahead of `Rejected` post-2005 (`44.78%` vs `44.07%`), fixed `Rejected`-majority priors drop even slightly below random `44.8%`!

---

## 9. Calibration Findings

- `v2_linearsvc_cal_c05` applies 5-fold sigmoid calibration (`CalibratedClassifierCV(..., cv=5, method="sigmoid")`) strictly inside `train` (`25,913` rows).
- Held-out test ECE is **`0.0083`** (`0.83%`), concentrating `95.2%` of predictions (`4,934 / 5,183`) inside the `[0.4, 0.5)` confidence bin (avg conf `0.4601`, actual accuracy `0.4560`) and `40` transfer/special-type cases in `[0.7, 0.8)` (`avg_conf = 0.7677`, `acc = 0.8500`).
- *Crucial takeaway:* Low ECE proves the model is **honestly uncertain**—correctly predicting `~46%` confidence everywhere rather than hallucinating fake certainty!

---

## 10. Artifact Inventory & Preserved History

- **New Phase 3C.2 `v2` Artifacts (`backend/ml/outcome_prediction/artifacts/v2/`):**
  - `outcome_pipeline.joblib` (`3,278` bytes)
  - `model_metadata.json`
  - `evaluation_report.json`
  - `feature_schema.json`
- **Preserved Phase 3C `v1` Artifacts (`backend/ml/outcome_prediction/artifacts/`):** Untouched (`outcome_pipeline.joblib`, `model_metadata.json`, `evaluation_report.json`), alongside untouched `D:\Nyay-Sathi\outcome_model.joblib`, `retrieval_vectorizer.joblib`, and `case_files_total.csv`.
- **Pinned Dependencies (`backend/ml/requirements-ml.txt`):** `scikit-learn==1.8.0`, `joblib==1.5.2`, `pandas==2.3.3`, `numpy==2.4.2`, `scipy==1.16.3`.

---

## 11. Regression Test & Build Verification Results

- `python -m unittest backend.ml.outcome_prediction.test_model -v`: **9 tests passed** (`2.347s`)
  - Verified verdict phrase detection (`"appeal is allowed"`, `"we allow"`, `"we dismiss"`, `"disposed of accordingly"`) and total exclusion from features & predictions (`predict` gives identical probabilities regardless of verdict phrases in `case_info`).
  - Verified excluded columns (`case_info`, `case_info_clean`, `judgement`, `proof_sentence`, `tokens`, `sentences`, `label`, `name`, `group_id`, `judgment_year`) raise `SchemaValidationError`.
  - Verified `"unknown"` / `None` / `""` missing `case_type` cannot create a target shortcut (`categories_` contains no `unknown`; maps to all-zero vector; identical outputs for `case_type=None` vs `"unknown"`).
  - Verified missing optional fields, empty/short descriptions, unseen categories (`"custom_tribunal_motion"`), invalid inputs (`InputValidationError`), dynamic `classes_` mapping, preservation of `v1` artifacts, and **fresh subprocess artifact deserialization**.
- `python -m unittest backend.analytics.test_analytics -v`: **5 tests passed** (`0.060s`)
- `npx tsc --noEmit` & `npm run build`: **0 errors** (`built in 15.41s`).

---

## 12. Remaining Limitations

1. **No Case-Specific Legal Signal:** `v2` sees ONLY `(case_category, case_type)` and therefore outputs identical disposition base-rate probabilities for every civil appeal or every criminal writ petition regardless of facts, statutes, evidence, or legal merits.
2. **Coarse Silver Labels in Source Corpus:** Jud-IPL's `"Other"` label aggregates heterogeneous orders/dispositions rather than cleanly distinguishing partial relief, remand, or settlement.
3. **Class Imbalance Suppression:** Under calibrated loss minimization with only 2 categorical inputs, `Accepted` recall collapses to `1.13%` (nearly all appeals/writs predict `Rejected` at `~45–47%` probability).

---

## 13. Recommendation on Production Integration (Phase 3D+)

**Recommendation: DO NOT integrate `v2` (or `v1`) as a citizen-facing "Case Outcome Predictor" endpoint or UI widget (`BLOCKER`).**

Instead, for **Phase 3D / Next Steps**, choose one of two scientifically sound paths:
1. **Judicial Base-Rate Analytics (Immediate, Safe):** Surface the verified empirical conditional rates by `case_category` and `case_type` strictly as descriptive historical Supreme Court statistics inside Judicial Analytics (`Phase 3B`), explicitly labeled *"Historical Supreme Court Disposal Distribution (Not an Individual Case Prediction)"*.
2. **Acquire True Pre-Judgment Petition Data (Future ML Modeling):** To build a genuine predictive ML outcome model in NyaySathi, curate a dataset whose text is strictly pre-judgment (e.g., eCourts filing plaints, writ petitions prior to notice/order, or verified benchmark datasets cleanly segmented before court reasoning), never truncated court judgments.

---

*Phase 3C.2 complete. Waiting for user review before any Phase 3D integration.*

