# PHASE 3C.1: FINAL MODEL INTEGRITY AUDIT REPORT

**Audit Target:** Phase 3C Leakage-Free Judicial Outcome Prediction Pipeline (`backend/ml/outcome_prediction/`)  
**Audited Artifact:** `backend/ml/outcome_prediction/artifacts/outcome_pipeline.joblib` (`2,345,387` bytes, `phase3c-rich_logreg_c05-20261203`)  
**Dataset Audited:** `D:\Nyay-Sathi\case_files_total.csv` (`879,162,942` bytes, `53,446` raw rows → `43,508` modeled rows)  
**Audit Method:** Read-only code inspection, mathematical feature-weight X-ray (`clf.coef_`), regex + phrase forensic scan over sanitized corpus, split overlap verification, independent fresh-process test metric reproduction, and inference edge-case checks. No model weights or source files were modified or retrained during this audit.

---

## Executive Summary & Overall Audit Verdict

> **OVERALL DECISION: `NEEDS CORRECTION` (Before Production Phase 3D API/Frontend Integration)**

While Phase 3C successfully eliminated the severe column-level leakage present in prior experiments (`judgement`, `proof_sentence`, `tokens`, `sentences`), isolated train/val/test groups (`0` ID or `>=40`-char text overlaps), achieved exact fresh-process reproducibility (`0.5706` test Accuracy, `0.5665` Macro F1, `0.0138` ECE), and prevented test-set peeking, deep forensic auditing of `case_info_clean` and the trained `LogisticRegression` weights uncovered **two genuine leakage / target-artifact defects** that must be corrected before deploying the predictor to citizens:

| Audit Area | Classification | Core Finding |
|---|---|---|
| **1. Pre-Judgment Text Integrity** | **NEEDS CORRECTION** | `sanitize_case_info()` strips header citations/dates, but short judgments (`<5,000` chars) inside `case_info` still contain operative Supreme Court disposition & verdict phrases (`"the appeal is allowed"`, `"disposed of accordingly"`, `"we dismiss"`, `"we allow"`) that rank among top model coefficients. |
| **2. Target & Feature Integrity** | **NEEDS CORRECTION** | `case_type == "unknown"` (`565 / 565` rows) is **100.0% labeled `Other`**, giving `cat_ohe__case_type_clean_unknown` the single highest positive logit (`+2.675`) in the entire model. Omitting `case_type` at inference biases predictions artificially toward `Other`. |
| **3. Split & Preprocessing Integrity** | **PASS WITH LIMITATIONS** | `0` `name` overlaps and `0` `>=40`-char text overlaps across train/val/test; TF-IDF/OHE/Scaler fit strictly on `train`; `test` evaluated strictly once. Minor limitation: `164` short stubs (`<40` chars, affecting `413 / 6,216` test rows) bypass text grouping. |
| **4. Evaluation & Calibration** | **PASS** | All reported test metrics (`0.5706` acc, `0.5665` macro F1, `0.8572` log loss, `0.1743` Brier, `0.0138` ECE) and raw confusion matrix reproduced identically (`0` diff) in a fresh Python process. Calibration is intrinsic to multinomial cross-entropy loss (`train`-fit only). |
| **5. Artifact & Inference Consistency** | **PASS WITH LIMITATIONS** | Fresh subprocess loads cleanly under `sklearn==1.8.0`, dynamically binds `classes_` (`Accepted`, `Other`, `Rejected`), handles unseen categories & validation errors safely. Minor inspectability gap: `PrejudgmentTextStatsExtractor` lacks `get_feature_names_out()`. |

---

## 1. Pre-Judgment Text Integrity Audit

### How `sanitize_case_info()` Works (`preprocessing.py`, lines 55–72)
`sanitize_case_info()` strips:
1. `date of judgment` stamps (`_DATE_OF_JUDGMENT_DDMMYYYY`, `_DATE_OF_JUDGMENT_BARE`)
2. `citator info` blocks (`_CITATOR_BLOCK`)
3. `citation` reporter blocks (`_CITATION_BLOCK`)
4. Trailing bare markers (`headnote`, `judgment 1.`, `order 1.`) and bare `headnote` headers.

### Residual Target-Leaking Content Found Empirically (`n = 43,508` modeled corpus)

Regex sanitization over header blocks is **not sufficient** because `case_info` in Jud-IPL was truncated at `5,000` characters from Indian Kanoon judgment documents rather than extracted solely from pre-hearing pleadings. Whenever a judgment is shorter than `5,000` characters—or contains early procedural disposal orders—the **actual Supreme Court verdict sentence and judge sign-off remain inside `case_info_clean`**:

| Residual Pattern in `case_info_clean` | Rows Matched (%) | Empirical Label Split | Audit Assessment |
|---|---:|---|---|
| `appeal (is\|was\|stands\|hereby) allowed` | 754 (`1.73%`) | **Accepted 84.6%** / Rejected 10.6% / Other 4.8% | **DIRECT LEAKAGE** (operative Supreme Court holdings) |
| `is allowed` | 861 (`1.98%`) | **Accepted 75.5%** / Rejected 15.4% / Other 9.1% | **DIRECT LEAKAGE** (`"6. the appeal is allowed. no costs."`) |
| `of accordingly` (`disposed of accordingly`) | 300 (`0.69%`) | **Rejected 85.3%** / Other 11.3% / Accepted 3.3% | **DIRECT LEAKAGE** (`"7. the appeal is disposed of accordingly."`) |
| `we allow` | 180 (`0.41%`) | **Accepted 66.7%** / Rejected 18.9% / Other 14.4% | **DIRECT LEAKAGE** (`"accordingly, we allow the appeals..."`) |
| `we dismiss` | 33 (`0.08%`) | **Rejected 63.6%** / Other 24.2% / Accepted 12.1% | **DIRECT LEAKAGE** (`"we dismiss the appeal..."`) |
| `disposed of` | 2,097 (`4.82%`) | Rejected 59.6% / Accepted 29.3% / Other 11.1% | Mixed: final disposal orders + prior connected case histories |
| `appeal (is\|was\|stands\|hereby) dismissed` | 319 (`0.73%`) | Rejected 58.9% / Accepted 37.0% / Other 4.1% | Mixed: lower-court dismissals vs SC dismissals |
| `dismissing the` | 1,452 (`3.34%`) | Rejected 59.5% / Accepted 33.1% / Other 7.4% | Mostly pre-judgment High Court/Tribunal appeal posture |
| `set aside` | 3,129 (`7.19%`) | Accepted 57.4% / Rejected 35.0% / Other 7.6% | Mixed: lower-court history + operative SC relief |
| `leave granted` | 7,170 (`16.48%`) | Accepted 52.2% / Rejected 41.0% / Other 6.8% | Post-admission marker (SLP converted to appeal, ~52% Accepted) |
| `sentence / imprisonment` | 1,440 (`3.31%`) | Rejected 48.1% / Accepted 45.8% / Other 6.1% | Mostly trial/HC sentence being challenged (`Section 302`/`304`), occasional sentence modification |
| `bench` / `judgment` headers | 53.51% / 57.69% | Near corpus baseline | Judgment preamble header (`"bench ..."`, `"j u d g m e n t"`) — unavailable before hearing |

#### Top Model Weights (`clf.coef_`) Confirming Leakage Exploitation
Inspecting the saved `LogisticRegression` weights directly shows the model heavily weighting these leaked operative clauses:
- **`Accepted` Top `+` weights:** `word_tfidf__petitioner state` (`+1.663`), **`word_tfidf__is allowed` (`+1.576`)**, `word_tfidf__petitioner union` (`+1.572`), `word_tfidf__allowing the` (`+1.393`), `char_tfidf__allo` (`+1.206`), `word_tfidf__allowed` (`+1.043`), `word_tfidf__leave granted` (`+0.872`), `word_tfidf__judgment pathak` (`+0.765`), `word_tfidf__bench` (`+0.724`), `word_tfidf__set aside` (`+0.716`).
- **`Rejected` Top `+` weights:** **`word_tfidf__disposed` (`+1.709`)**, **`word_tfidf__disposed of` (`+1.675`)**, **`word_tfidf__is disposed` (`+1.499`)**, **`word_tfidf__of accordingly` (`+1.155`)**, `word_tfidf__dismissing` (`+1.004`), `word_tfidf__dismissing the` (`+0.992`), `char_tfidf__ispo` (`+0.901`).

### Sample Original vs. Sanitized Records (Identifying Details Redacted)

1. **`Accepted` — Short (`orig_len=29`, `clean_len=28`, `cat=unknown`, `type=appeal`):**
   - **Original:** `judgment [JUDGE_NAME]. j. 1.`
   - **Sanitized:** `judgment [JUDGE_NAME]. j. 1.` *(Contains only post-assignment judge opening; carries zero legal facts.)*
2. **`Accepted` — Long (`orig_len=4999`, `clean_len=4971`, `cat=civil`, `type=writ petition`):**
   - **Original:** `reportable in the supreme court of india civil appellate jurisdiction civil appeal numbers [CASE_NO] arising out of slp civil numbers [SLP_NO] [APPELLANT_1] ors. appellants versus government of [STATE] ors. respondents with civil appeal ...`
   - **Sanitized:** Identical after whitespace normalization *(preamble parties/appeals only; no operative verdict).*
3. **`Rejected` — Short (`orig_len=34`, `clean_len=33`, `cat=criminal`, `type=special leave petition`):**
   - **Original:** `judgment [JUDGE_NAME], j. 1.`
   - **Sanitized:** `judgment [JUDGE_NAME], j. 1.` *(Judge opening stub only.)*
4. **`Rejected` — Long (`orig_len=5000`, `clean_len=4966`, `cat=criminal`, `type=appeal`):**
   - **Original:** `reportable in the supreme court of india criminal appellate jurisdiction criminal appeal number [CASE_NO] arising out of slp crl. number [SLP_NO] [APPELLANT] appellant versus state of [STATE] respondent judgment [JUDGE_NAME], j. 1. leave granted. 2. challenge in this appeal is to the judgment of a division bench of the [STATE] high court ... upholding the conviction of the appellant ...`
   - **Sanitized:** Identical *(retains `"leave granted"` and judge header, then genuine pre-hearing facts about HC conviction challenge).*
5. **`Other` — Short (`orig_len=34`, `clean_len=33`, `cat=unknown`, `type=appeal`):**
   - **Original:** `judgment [JUDGE_NAME], j. 1.`
   - **Sanitized:** `judgment [JUDGE_NAME], j. 1.`
6. **`Other` — Long (`orig_len=5000`, `clean_len=4961`, `cat=civil`, `type=writ petition`):**
   - **Original:** `case number writ petition civil [CASE_NO] petitioner [PETITIONER] respondent union of india ors date of judgment 02/05/2007 bench [JUDGE_1] [JUDGE_2] judgment j u d g m e n t [JUDGE_2], j. in this writ petition, a prayer has been made that the respondent - union of india be called upon to pay compensation and to provide a job on compassionate grounds for the custodial death ...`
   - **Sanitized:** `case number writ petition civil [CASE_NO] petitioner [PETITIONER] respondent union of india ors bench [JUDGE_1] [JUDGE_2] judgment j u d g m e n t [JUDGE_2], j. in this writ petition, a prayer has been made ...` *(`date of judgment` stripped; `"bench"` & facts preserved.)*
7. **Representative Leaking Operative Snippets Surviving Sanitization:**
   - **(`Accepted`, `orig_len=1460`):** `... paid, then the balance amount shall be paid within four months from today. 6. the appeal is allowed. no costs.`
   - **(`Rejected`, `orig_len=1966`):** `... 7 the appeal is disposed of accordingly. j. [JUDGE_1] j. [JUDGE_2] new delhi, november 11, 2011.`

---

## 2. Target & Feature Integrity Audit

### Target Definition & Label Semantics
- **Source Column:** `label` directly from `D:\Nyay-Sathi\case_files_total.csv` (`2` NaN rows removed; valid set `{"Accepted", "Rejected", "Other"}`).
- **Observed Semantic Meaning (verified on raw `judgement` tails):**
  - `Accepted` (`40.07%` of modeled rows): Appellant/petitioner obtained relief (`"appeal is allowed"`, `"we allow the writ petition and quash..."`).
  - `Rejected` (`44.67%` of modeled rows): Relief denied (`"appeal fails and is dismissed"`, `"deserves dismissal"`, OR many `"disposed of accordingly"` orders mapped into `Rejected` in Jud-IPL).
  - `Other` (`15.26%` of modeled rows): Heterogeneous residual bucket combining procedural orders (`order [JUDGE]`), transfer/special reference petitions, cases lacking parseable `case_type`, and mixed dispositions (`"review petition is accordingly dismissed"`, `"petition... is disposed of accordingly"`, or short/null-judgment records).

### Pre-Judgment Feature & Missingness Audit (`n = 43,508`)
- **`case_category`:** `civil` (`28,681`), `criminal` (`7,432`), `unknown`/NaN (`7,395`). **Pre-judgment validity:** Genuinely known before filing, except missingness (`unknown`) shifts `Other` rate from `12.4%–14.1%` up to `22.61%`.
- **`case_type`:** Known before filing (`appeal`, `writ petition`, `special leave petition`, etc.), **EXCEPT `case_type_clean == "unknown"` (`565` rows)**:
  - **Empirical finding:** **`565 / 565` (`100.00%`) of `case_type == "unknown"` rows have `label == "Other"` (`0` Accepted, `0` Rejected)!**
  - **Consequence:** `cat_ohe__case_type_clean_unknown` has weight **`+2.675` for `Other`** (`-1.238` for `Accepted`, `-1.437` for `Rejected`) and caused `1.0000` Accuracy on the `n=84` `unknown` test slice. When a production user omits `case_type`, `OutcomePredictor` coerces `None -> "unknown"`, triggering a severe spurious `Other` bias (`~0.36–0.41` probability floor on `Other` even for normal writ/civil prompts).
- **Approved Feature List (Subject to Remediation Below):**
  1. `case_info_clean` (ONLY after stripping operative verdict/order/sign-off blocks and bench/judge assignment headers)
  2. `case_category` (known pre-filing: `civil`, `criminal`, mapped missing/unspecified safely without target-correlated fallback token)
  3. `case_type` (known pre-filing: `appeal`, `writ petition`, `special leave petition`, etc., with `unknown` imputed/excluded from `Other`-encoded training rows or imputed to mode/dropped during OHE)
  4. `PrejudgmentTextStatsExtractor` 12 features (`log1p(char_len)`, `log1p(word_count)`, `digit_ratio`, statutory/party indicator flags) — verified non-leaking relative to forbidden `tokens`/`sentences` columns, except `char_len`/`word_count` indirectly reflect truncation vs complete-order short judgments unless minimum/fact-window cropping is applied.

---

## 3. Split Integrity Audit

- **Implementation (`data_loader.py`, lines 112–125):**
  - `group_id = "txt_" + sha1(normalized_case_info_clean)[:16]` when `len >= 40`, else `"id_" + name`.
  - Two-stage `StratifiedGroupKFold` (`n_splits=7` then `n_splits=6`, `random_state=42`) producing `31,076` train (`71.43%`), `6,216` val (`14.29%`), `6,216` test (`14.29%`).
- **Verification Results:**
  - `name` overlap across train/val, train/test, val/test: **`0` / `0` / `0`**.
  - `group_id` / `>=40`-char `case_info_clean` overlap: **`0` / `0` / `0`**.
  - All vectorizers (`word_tfidf`, `char_tfidf`), `OneHotEncoder`, and `StandardScaler` fit strictly on `train` (`train.py`, lines 130–149); `val` used solely for selecting `rich_logreg_c05`; `test` touched once.
- **Limitations Documented:**
  1. **Short-stub sharing (`<40` chars):** `164` unique boilerplate strings (e.g., `"order 1."`, `"judgment [JUDGE] 1."`) bypass text grouping and appear across splits (`413 / 6,216` test rows = `6.64%`). However, these carry different `name` IDs across different historical cases, and `48 / 4,829` long test texts share standard 120-char Supreme Court jurisdiction preambles (`"reportable in the supreme court of india..."`).
  2. **Temporal Audit Limitations (`extract_temporal_audit_splits`):**
     - Only `17,378` (`39.9%` of modeled rows with parseable `date of judgment`) appear in the temporal subset (`13,873` pre-2005 train, `3,505` non-overlapping 2005–2010 test).
     - Stripping older `"date of judgment"` records shifts the sample frame, and the `2005+` subset exhibits both **class-prior shift** (`Accepted` rises from `39.21%` pre-2005 to `44.68%` in `2005+`; `Other` drops from `14.95%` to `11.36%`; `Rejected` drops `45.84% -> 43.97%`) and **case-type mix shift** (`appeal` drops `53.78% -> 43.74%` while `writ petition` increases `35.19% -> 41.28%` and `special leave petition` increases `5.23% -> 8.10%`). Plus modern 2005–2010 cases use `"reportable ... j u d g m e n t"` headers less represented in pre-2005 archival cases. Together, these shifts explain why temporal accuracy drops to `0.5255` (`-4.51 pp` vs `0.5706` grouped random test).

---

## 4. Evaluation & Calibration Verification

Independent fresh-process execution against `outcome_pipeline.joblib` and reconstructed `test_df` (`n = 6,216`) **reproduced all metrics in `evaluation_report.json` with zero discrepancy (`diff = 0`)**:

- **Reproduced Test Headline Metrics:** Accuracy `0.5706`, Macro F1 `0.5665`, Weighted F1 `0.5688`, Log Loss `0.8572`, Mean OvR Brier `0.1743`, 10-bin ECE `0.0138`, OvR ROC-AUC Macro `0.7264` / Weighted `0.7015`.
- **Reproduced Confusion Matrix (`[Accepted, Other, Rejected]`, `diff = [[0,0,0],[0,0,0],[0,0,0]]`):**
  - `Accepted` (`n=2,491`, `40.07%`): TP `1,296` (Rec `0.5203`, Prec `0.5501`, F1 `0.5348`), `1,129` (`45.32%`) misclassified as `Rejected`, `66` as `Other`.
  - `Other` (`n=949`, `15.27%`): TP `432` (Rec `0.4552`, Prec `0.7397`, F1 `0.5636`), `189` as `Accepted`, `328` as `Rejected`. *(Note: Inflated by `84 / 84` deterministic `case_type == "unknown"` matches.)*
  - `Rejected` (`n=2,776`, `44.66%`): TP `1,819` (Rec `0.6553`, Prec `0.5553`, F1 `0.6011`), `871` (`31.38%`) misclassified as `Accepted`, `86` as `Other`.
- **Calibration Method & Fitting Split:** `rich_logreg_c05` optimizes multinomial log loss directly inside `LogisticRegression(C=0.5)` fitted strictly on `train` (`31,076` rows) — **no post-hoc calibrator was fitted on `val` or `test`**. Reliability across test bins aligns closely (`ECE = 0.0138`, monotonic from `[0.3, 0.4): 0.3494` to `[0.9, 1.0]: 0.9610`). However, high-confidence bins (`>=0.8`, `n=321`) partly benefit from the residual leakage and `case_type == "unknown"` signals identified in Sections 1–2.
- **Length Slice Gap:** `long (>=500 chars)` (`n=2,017`) achieves `0.6386` Accuracy / `0.6239` Macro F1 vs `0.5426` / `0.5497` (`100–499` chars) and `0.5267` / `0.4907` (`<100` chars). Note: `1,000–5,000`-char complete short orders contribute to both `"long"` accuracy and the operative-verdict leakage described in Section 1.

---

## 5. Artifact & Inference Consistency Verification

Verified cleanly in a fresh Python `3.14.0` subprocess (`OutcomePredictor` & `predict_outcome`):
- **Dependency Alignment:** Installed versions (`scikit-learn==1.8.0`, `joblib==1.5.2`, `pandas==2.3.3`, `numpy==2.4.2`, `scipy==1.16.3`) match `model_metadata.json` and `backend/ml/requirements-ml.txt` identically.
- **Class Order & Schema Alignment:** `pipeline.classes_ == ['Accepted', 'Other', 'Rejected'] == metadata['classes']`; probabilities normalized cleanly and dynamically keyed by `classes_`. Feature schema (`case_info_clean`, `case_category_clean`, `case_type_clean`) enforced cleanly.
- **Edge Cases Verified:**
  - Empty, blank, `None`, or metadata-only (`"date of judgment 12/01/2001"`) inputs raise `InputValidationError`.
  - Short stub (`25` chars) triggers `tier="low"` and appends reliability + tie-closeness warnings.
  - Unseen `case_type="unseen_custom_type"` does not crash (`OneHotEncoder(handle_unknown="ignore")`).
  - However, passing `case_type=None` converts to `"unknown"` (`validation.py` line 142), triggering the `Other` weight bias (`+2.675`).
- **Confidence Tier Semantics (`predict.py`, lines 38–43):** Uses heuristic `high` (`conf >= 0.65, margin >= 0.20`), `moderate` (`>= 0.48, >= 0.08`), `low` otherwise; emits explicit cautionary disclaimer on `low` confidence, though **UI integration must explicitly attach a statistical-estimate disclaimer across ALL tiers** (`high` tier only indicates model certainty relative to training distribution, NOT legal certainty).
- **Minor Code Limitation:** `PrejudgmentTextStatsExtractor` lacks `get_feature_names_out()`, causing `pipeline[:-1].get_feature_names_out()` to raise `AttributeError` during introspection (does not affect `predict()` or `predict_proba()`).

---

## 6. Affected Features & Recommended Corrected Training Strategy (Before Phase 3D)

### Affected Features Requiring Remediation
1. **`word_tfidf` & `char_tfidf` n-grams extracted from operative judgment sentences inside `case_info`:** Specifically `"is allowed"`, `"appeal is allowed"`, `"allowing the"`, `"disposed of"`, `"is disposed"`, `"of accordingly"`, `"we allow"`, `"we dismiss"`, `"set aside"`, judge signatures (`"j."`, judge names), `"bench"`, and `"leave granted"`.
2. **`cat_ohe__case_type_clean_unknown`:** Encodes dataset-parsing failure deterministically paired with `label == "Other"` (`565 / 565`).

### Recommended Corrected Training Strategy (Phase 3C.2)
1. **Truncate at Operative Judgment / Hearing Boundary & Filter Short Complete Orders:**
   - Truncate or strip everything after judge bench/judgment-delivery openings (`j u d g m e n t`, `o r d e r`, `new delhi ...`, `the appeal is allowed/dismissed/disposed`, `we allow/dismiss/hold`) OR keep strictly the pre-judgment header + facts/issues section preceding operative holding paragraphs (`"for the aforesaid reasons"`, `"in the result"`, numbered final disposal paragraphs).
   - Remove `"judgment <judge> 1."` / `"order 1."` zero-fact stubs (`len < 80` after stripping judge/header boilerplate) rather than letting the classifier learn judge priors or label noise.
2. **Eliminate Missingness-as-Target Leakage in `case_type` / `case_category`:**
   - Either drop `case_type == "unknown"` rows during supervised training (or re-extract `case_type` cleanly from `case_info` e.g. `transfer case`), OR pass an explicit `unrecognized`/`other_missing` neutral token excluded from synthetic `Other` correlation, AND ensure missing `case_type=None` at inference maps to neutral baseline/mode rather than a `+2.675` `Other` trigger.
3. **Recheck Calibration, Weights & Ablations:**
   - After cleaning, re-run the weight X-ray (`clf.coef_`) to verify top coefficients reflect **substantive pre-judgment legal signals** (e.g., statutory Acts/Sections, writ vs criminal appeal vs SLP, state vs private appellant posture, High Court reversal/affirmance posture under challenge) rather than SC verdict verbs (`is allowed`, `disposed of accordingly`).
   - Add `get_feature_names_out()` to `PrejudgmentTextStatsExtractor` for first-class inspectability.
   - Re-evaluate metrics honestly (expect overall accuracy to drop slightly toward the genuine ~53%–55% pre-judgment ceiling once easy short-order leaks and `case_type=unknown` shortcuts are removed).

---

*Audit completed in read-only mode. No artifacts or source files were altered. Waiting for review before executing Phase 3C.2 corrections or Phase 3D integration.*

