# NyaySathi — Phase 3A: Complete Data Science Audit & Judicial Intelligence Architecture

**Audit Date:** 2026-12-03  
**Application Workspace:** `D:\Nyay-Sathi\citizen-legal-buddy-main`  
**Parent Artifacts Directory Inspected:** `D:\Nyay-Sathi\`  
**Live Deployment:** `https://nyaysathi-seven.vercel.app`  
**Scope:** Audit & Architecture Design Only (no model retraining, no artifact deletion, no code refactoring performed in Phase 3A)

---

## Executive Summary

NyaySathi's production web application (`src/` + `api/`) currently runs **zero machine-learning inference and zero historical case retrieval**. All live prediction endpoints (`/api/predict-case`, `/api/predict-outcome`) rely exclusively on Google Gemini LLM prompting, while Court Portal analytics (`HearingSuccessRate.tsx`) display hardcoded mock metrics (`mockMetrics`).

Meanwhile, genuine scikit-learn data-science artifacts **do exist one folder above the repository** (`D:\Nyay-Sathi\`): `outcome_model.joblib` (`3.13 MB`), `retrieval_vectorizer.joblib` (`4.02 MB`), `deployment_config.json`, and the Kaggle experiment transcript `NyaySathi_DS_Notebook_Review_Transcript.txt`. However, **four critical blockers** prevent immediate production integration:

1. **Missing Retrieval Matrix & Corpus:** `retrieval_matrix.joblib` (`66.19 MB`), `retrieval_corpus.joblib` (`578.83 MB`), and the raw Kaggle dataset `case_files_total.csv` are **not present on disk**.
2. **Scikit-Learn Pickle Version Breakage:** Both `.joblib` files were serialized with **`scikit-learn 1.6.1`**. Loading `outcome_model.joblib` in the local environment (`Python 3.14.0`, `scikit-learn 1.8.0`) **crashes** with `AttributeError: module 'sklearn.compose._column_transformer' has no attribute '_RemainderColsList'`.
3. **Post-Judgment Leakage & Schema Mismatches in `outcome_model.joblib`:** Inspection of the serialized pipeline revealed post-judgment `tokens`/`sentences` features, lowercase `'unknown'` categories vs. transcript `"Unknown"`, and a class-order mismatch between `clf.classes_` (`['Accepted', 'Other', 'Rejected']`) and `deployment_config.json` (`["Accepted", "Rejected", "Other"]`).
4. **Vercel Serverless Size/Memory Limits:** Even once restored, `578.83 MB` + `66.19 MB` retrieval artifacts cannot run in Vercel Serverless Functions; they require a dedicated Python inference service with a slimmed corpus store.

---

## 1. Existing Data-Science Files & Locations

| File / Path | Location Relative to Repo | Exact Size | Status & Role |
|---|---|---|---|
| `D:\Nyay-Sathi\outcome_model.joblib` | Parent dir (outside Git repo) | `3,282,933` bytes (`3.13 MB`) | Trained `Pipeline(ColumnTransformer + LogisticRegression)`, `sklearn 1.6.1` |
| `D:\Nyay-Sathi\retrieval_vectorizer.joblib` | Parent dir (outside Git repo) | `4,216,084` bytes (`4.02 MB`) | Trained `TfidfVectorizer` (100,000 vocab), `sklearn 1.6.1` |
| `D:\Nyay-Sathi\deployment_config.json` | Parent dir (outside Git repo) | `588` bytes | Hybrid configuration (`90% ML / 10% retrieval`, `top_k: 5`) |
| `D:\Nyay-Sathi\NyaySathi_DS_Notebook_Review_Transcript.txt` | Parent dir (outside Git repo) | `33,615` bytes (1,618 lines) | Recorded transcript of Kaggle notebook Cells 1–41 |
| `D:\Nyay-Sathi\cleaned_sentences.csv` | Parent dir (outside Git repo) | `33,033` bytes (500 rows) | Synthetic/sample IPC sentencing table (`CASE1000`–`CASE1499`) |
| `D:\Nyay-Sathi\Indian_Court_Sentences_500.csv` | Parent dir (outside Git repo) | `34,689` bytes (500 rows) | Same 500-row synthetic table with `"420 IPC"` court suffix |
| `D:\Nyay-Sathi\fir-ipc_dataset.csv` | Parent dir (outside Git repo) | `119,654` bytes (562 rows) | IPC sections CSV (`Section, Title, Description`) |
| `D:\Nyay-Sathi\convert-csv.js` | Parent dir (outside Git repo) | `1,517` bytes | Utility converting `fir-ipc_dataset.csv` -> `src/data/fir-ipc.json` |
| `D:\Nyay-Sathi\iea_1872.pdf` | Parent dir (outside Git repo) | `432,048` bytes | Indian Evidence Act 1872 reference PDF |
| `AI_CASE_PREDICTION_STRATEGY.md` | Inside repo root | `3,790` bytes | Unimplemented `InLegalBERT` architecture note |
| Original `.ipynb` notebook | Missing | — | Not present locally; only transcript `.txt` exists |
| `retrieval_matrix.joblib` | Missing | Expected `~66.19 MB` | Recorded in transcript Cell 39; **not on disk** |
| `retrieval_corpus.joblib` | Missing | Expected `~578.83 MB` | Recorded in transcript Cell 39; **not on disk** |
| `case_files_total.csv` (Jud-IPL raw) | Missing | Expected `~855 MB` RAM | Kaggle source (`bhavyabj/jud-ipl-indian-legal-judgement-prediction-dataset`); **not on disk** |

---

## 2. Dataset Inventory

| Dataset | Location | Records | Schema / Fields | Quality & Usability |
|---|---|---|---|---|
| **Jud-IPL (`case_files_total.csv`)** | Kaggle (not on disk locally) | `53,446` raw / `44,676` deduplicated / `35,693` retrieval-eligible | `name`, `case_category`, `case_type`, `case_info`, `judgement`, `tokens`, `sentences`, `label`, `proof_sentence` | Real appellate/SC judgments; **required to rebuild missing retrieval matrix & corpus** |
| **`src/data/cases.json`** | Inside repo (`11.1 KB`) | `20` cases | `id`, `title`, `year`, `court`, `relatedSections`, `category`, `summary`, `keyholding`, `impact`, `caseNumber` | Curated landmark SC cases for frontend Case Law browser |
| **`src/data/fir-ipc.json`** | Inside repo (`154.6 KB`) | `564` sections | `section`, `title`, `description` | Converted from `fir-ipc_dataset.csv`; IPC reference lookup |
| **`src/data/ipc.json`** | Inside repo (`18.3 KB`) | `41` sections | `section`, `title`, `short`, `description`, `keywords` | Used as RAG context snippet in `SmartLegalChat.tsx` |
| **`src/data/penalties.json`** | Inside repo (`11.6 KB`) | `19` entries | `section`, `title`, `imprisonmentMin/Max`, `fineMin/Max`, `description`, `factors`, `examples` | Used by `PenaltyCalculator.tsx` |
| **`src/data/constitutional-rights.json`** | Inside repo (`13.2 KB`) | `4` groups | `id`, `category`, `title`, `description`, `rights` | Used by `ConstitutionalRights.tsx` & `SmartLegalChat.tsx` |
| **`src/data/mockCases.ts`** | Inside repo (`8.4 KB`) | `5` mock cases | Court Portal `Case` schema | Used only for manual Firestore seeding |
| **`cleaned_sentences.csv` / `Indian_Court_Sentences_500.csv`** | Parent dir (`~33–35 KB`) | `500` rows | `case_id`, `case_type`, `court`, `status`, `year`, `fine` | Synthetic template data (`CASE1000`–`CASE1499`); **not suitable for ML training** |
| **Firestore `cases`, `hearings`, `notices`** | Firebase Cloud | Live user/court data | `Case`, `Hearing`, `Notice` (`src/types/court.ts`) | Real-time portal storage; valid for court operational analytics |

---

## 3. Model Inventory

### 3.1 `outcome_model.joblib` (Verified via Read-Only Pickle Inspection)
- **File:** `D:\Nyay-Sathi\outcome_model.joblib` (`3,282,933` bytes)
- **Serialized Version:** `scikit-learn 1.6.1` (uncompressed pickle protocol 4)
- **Pipeline Steps:** `['preprocessor', 'classifier']`
- **Preprocessor (`ColumnTransformer`, remainder=`'drop'`):**
  - `text`: `TfidfVectorizer(lowercase=True, strip_accents='unicode', stop_words='english', ngram_range=(1, 2), min_df=3, max_features=50000, sublinear_tf=True)` on `case_info` -> **50,000 features**
  - `categorical`: `OneHotEncoder(handle_unknown='ignore')` on `['case_category', 'case_type']` -> **16 features**:
    - `case_category`: `['civil', 'criminal', 'unknown']` (3)
    - `case_type`: `['appeal', 'arbitration appeal', 'contempt petition', 'curative petition', 'election petition', 'review petition', 'special leave petition', 'special reference case', 'tax reference case', 'transfer petition', 'transferred case', 'unknown', 'writ petition']` (13)
  - `numeric`: `StandardScaler()` on `['tokens', 'sentences', 'case_info_chars', 'case_info_words', 'case_info_unique_words', 'case_info_avg_word_length', 'has_case_info']` -> **7 features**
- **Classifier:** `LogisticRegression(max_iter=1000, class_weight='balanced', solver='liblinear', random_state=42)`
  - **Classes (`clf.classes_`):** `['Accepted', 'Other', 'Rejected']`
  - **Coefficient Matrix (`coef_.shape`):** `(3, 50023)`
- **Local Load Test (`Python 3.14.0`, `sklearn 1.8.0`):**
  - **FAILS** without version pin or shim: `AttributeError: module 'sklearn.compose._column_transformer' has no attribute '_RemainderColsList'`.
  - Loads with an in-memory `_RemainderColsList` compatibility shim (with `InconsistentVersionWarning`). **Production must run `scikit-learn==1.6.1` or re-export the pipeline cleanly.**

### 3.2 `retrieval_vectorizer.joblib` (Verified via Read-Only Load)
- **File:** `D:\Nyay-Sathi\retrieval_vectorizer.joblib` (`4,216,084` bytes)
- **Serialized Version:** `scikit-learn 1.6.1` (`TfidfVectorizer`, `100,000` vocabulary terms, `ngram_range=(1, 2)`, `min_df=2`, `sublinear_tf=True`)
- **Local Load Test (`sklearn 1.8.0`):** Loads with `InconsistentVersionWarning`; usable when paired with the missing retrieval matrix and corpus.

### 3.3 Delay-Risk Prediction Model & `InLegalBERT`
- **Status:** **NOT IMPLEMENTED.** Transcript explicitly notes Delay Risk requires a separate e-Courts lifecycle dataset (filing date, adjournments, hearing timestamps). `InLegalBERT` in `AI_CASE_PREDICTION_STRATEGY.md` is a design note only with no code or weights.

---

## 4. Verified Evaluation Results vs. Historical Transcript

> **Verification Rule:** Because `case_files_total.csv`, `X_test`/`y_test`, `retrieval_matrix.joblib`, and `retrieval_corpus.joblib` are absent from disk, independent metric re-evaluation on the 8,936 test rows could **not** be executed in Phase 3A. Below separates **recorded transcript metrics** from **directly verified artifact properties**.

### 4.1 Directly Verified in Phase 3A
- `outcome_model.joblib` contains a genuinely fitted 3-class `LogisticRegression` (`50,023` features, `n_iter = [43, 44, 77]`), `50,000`-term TF-IDF vocabulary, fitted `OneHotEncoder` across 3 categories + 13 case types, and fitted `StandardScaler`.
- `retrieval_vectorizer.joblib` contains a genuinely fitted `100,000`-term TF-IDF vocabulary.
- `deployment_config.json` contains `hybrid_weights: { ml: 0.9, retrieval: 0.1 }`, `top_k: 5`, `training_records: 35740`, `test_records: 8936`, `retrieval_records: 35693`.

### 4.2 Recorded Historical Experiment Metrics (From `NyaySathi_DS_Notebook_Review_Transcript.txt`, Unverified Locally)
- **Held-out Split:** `35,740` train / `8,936` test (stratified 80/20 on `44,676` deduplicated cases, `0` name overlap).
- **Model Comparison (8,936 test cases):**
  - `90% ML + 10% Retrieval`: **Accuracy `57.42%`**, **Macro F1 `57.51%`** *(selected configuration)*
  - `80% ML + 20% Retrieval`: Accuracy `57.43%`, Macro F1 `57.45%`
  - `ML Only (100/0)`: Accuracy `56.94%`, Macro F1 `57.02%`
  - `70% ML + 30% Retrieval`: Accuracy `57.05%`, Macro F1 `57.01%`
  - `50% ML + 50% Retrieval`: Accuracy `55.10%`, Macro F1 `54.66%`
  - `Retrieval Only (0/100)`: Accuracy `51.63%`, Macro F1 `49.78%`
- **Confidence Stratification (ML Baseline, 8,936 test cases):**
  - `<40%` (623 cases): `36.60%` acc | `40–50%` (3,110): `47.94%` | `50–60%` (3,125): `57.66%` | `60–70%` (1,371): `69.88%` | `70–80%` (403): `80.40%` | `80%+` (304): `94.08%`
  - High-confidence (`>=70%`, 707 cases): `86.28%` accuracy | Low-confidence (`<50%`, 3,733 cases): `46.05%` accuracy.
- **Probabilistic Metrics:** Mean Brier Score `0.1766` (Accepted `0.2120`, Other `0.0925`, Rejected `0.2254`), Multiclass Log Loss `0.8724`. (No reliability/calibration curve verified.)
- **Context-Aware Retrieval (100-query test, Top-5):** Same-category hits improved `3.68 -> 4.40` (`98%` >=1 match); same-case-type hits improved `2.45 -> 3.98` (`97%` >=1 match) using `+0.05` category and `+0.08` type bonuses.

---

## 5. Retrieval Pipeline Status

- **Status:** **BLOCKED (Artifacts Incomplete)**
- `retrieval_vectorizer.joblib` (`4.02 MB`, 100,000 terms) is present in `D:\Nyay-Sathi\`, **but** `retrieval_matrix.joblib` (`66.19 MB`, `35693 x 100000` CSR) and `retrieval_corpus.joblib` (`578.83 MB`) are missing on disk.
- No Python or Node endpoint currently loads `retrieval_vectorizer.joblib`.

---

## 6. Current API & Frontend Integration Status

| Component | Current Implementation | Data Source | Gap vs. Judicial Intelligence |
|---|---|---|---|
| `api/predict-outcome.js` | Gemini prompt + regex extraction of outcome/confidence | None (`similarCasesCount: 0`) | No ML model, no retrieval, no calibration, no explainability |
| `api/predict-case.js` | Gemini + Google Search grounding | Web search | No structured ML or Jud-IPL retrieval |
| `backend/index.js` | Express `/api/predict-outcome` queries MySQL `LIKE` + Gemini | Local MySQL (`500` synthetic rows) | Unavailable on Vercel; synthetic DB (`CASE1000`–`CASE1499`) |
| `backend/main.py` | FastAPI subset (4 routes, Gemini only) | SQLite `uploaded_docs.db` (unused) | No ML loading, no `predict-outcome`, no retrieval, no analytics |
| `CaseOutcomePredictor.tsx` | Form -> `/api/predict-outcome` -> text + `similarCases` list | Gemini | Needs structured ML probability bars, evidence agreement, retrieved precedents, explainability, uncertainty |
| `HearingSuccessRate.tsx` | Hardcoded `mockMetrics` (`145` hearings, `67.59%`, etc.) | Static mock object | Needs real Firestore court aggregations + historical Jud-IPL analytics |
| `JudgeDashboard.tsx` | Real-time Firestore `cases`/`hearings`/`notices` + `HearingSuccessRate` tab | Firestore + mock analytics | Analytics tab uses mock data instead of Firestore + historical stats |

---

## 7. Data Quality, Leakage & Legal Validity Audit

1. **`CRITICAL` — Post-Judgment Feature Leakage (`tokens`, `sentences`) in `outcome_model.joblib`:**
   - In the Kaggle transcript (Cell 14), `tokens` (mean `3,555–5,258`) and `sentences` (mean `109–160`) come from the **full judgment text (`judgement`, mean 14,757 chars)**—*not* `case_info` (mean `1,530` chars). Moreover, `Other` averages `5,258` tokens vs. `3,556` (`Accepted`) and `3,611` (`Rejected`).
   - At real inference time (before a judgment is delivered), `tokens` and `sentences` of the future judgment do **not exist**. Passing user-input `case_info` token counts into a `StandardScaler` trained on full-judgment `tokens`/`sentences` creates **train-serve skew**, and training on judgment length leaks post-outcome information.
2. **`CRITICAL` — Class-Order Mismatch (`deployment_config.json` vs. `clf.classes_`):**
   - Verified `clf.classes_` inside `outcome_model.joblib` is `['Accepted', 'Other', 'Rejected']`.
   - `deployment_config.json` specifies `"outcome_order": ["Accepted", "Rejected", "Other"]`.
   - Mapping `predict_proba()` blindly using `deployment_config.json` would swap `Rejected` and `Other` probabilities! Inference code **must** key by `model.named_steps['classifier'].classes_`.
3. **`HIGH` — Category Case-Sensitivity Mismatch:**
   - `OneHotEncoder.categories_` expects lowercase `'civil'`, `'criminal'`, `'unknown'`, `'writ petition'`, etc. Passing `'Unknown'` or `'Civil'` silently encodes to all-zeros via `handle_unknown='ignore'`.
4. **`HIGH` — Missing Temporal Validation:**
   - Jud-IPL `case_files_total.csv` has no explicit decision-date column, so the 80/20 random stratified split does not evaluate temporal drift (e.g., statutory amendments such as IPC -> BNS).
5. **`MEDIUM` — Class Imbalance, Label Granularity & Duplicate `case_info`:**
   - Labels: `Rejected` (`44.72%`), `Accepted` (`39.81%`), `Other` (`15.47%`). `Other` conflates heterogeneous procedural disposals.
   - `case_category` is missing (`unknown`) in `18.35%` (`8,200 / 44,676`) of cleaned rows; `955` cases in the `35,693` retrieval corpus share duplicate `case_info` strings.
6. **`HIGH` — Legal & Domain Validity Boundaries:**
   - Jud-IPL comprises Indian Supreme Court / appellate judgments (`appeal`, `writ petition`, `special leave petition`). It does **not** directly model District/Trial Court fact-finding, criminal bail, or consumer disputes.
   - Historical statistical patterns (`57.42%` overall accuracy) are **correlative decision-support signals**, not legal causation or legal advice.
   - Delay-risk modelling cannot be fabricated from Jud-IPL because no filing dates, adjournment counts, or disposal durations exist in Jud-IPL.

---

## 8. Model & Dataset Deployment Feasibility

### 8.1 Artifact Size & Runtime Analysis
| Artifact | Size | Vercel Serverless (`nodejs24.x` / Python) | Dedicated Python Container (Render / Railway / Cloud Run) |
|---|---|---|---|
| `outcome_model.joblib` | `3.13 MB` | Marginal (needs `sklearn==1.6.1` + `scipy` + `numpy` ~180 MB unpacked; cold-start risk) | **Feasible** (`<50 MB` RAM) |
| `retrieval_vectorizer.joblib` | `4.02 MB` | Same Python dependency overhead | **Feasible** (`<30 MB` RAM) |
| `retrieval_matrix.joblib` | `66.19 MB` (`float64` CSR) | **Infeasible** with corpus on Hobby 10s / 250 MB limits | **Feasible** (~66 MB RAM, or ~33 MB as `float32` `.npz`) |
| `retrieval_corpus.joblib` | `578.83 MB` (pickled DataFrame w/ full `judgement`) | **Impossible** on Vercel (exceeds 250 MB bundle & Hobby RAM/timeout) | **Expensive if pickled in RAM (~700+ MB)**; **Feasible if converted to SQLite** |

### 8.2 Recommended Low-Cost Optimization (Why & How)
- **Why `retrieval_corpus.joblib` is `578.83 MB`:** Storing full `judgement` text (`~14.7 KB` × `35,693` = `~526 MB`) in an in-memory DataFrame.
- **Storage Optimization:** Convert the retrieval corpus into an **indexed SQLite database (`retrieval_corpus.db`)** storing `(row_idx INTEGER PRIMARY KEY, name, case_category, case_type, label, case_info_excerpt, proof_sentence)` (`~30–50 MB` on disk; full `judgement` optional/compressed on demand). During inference, `cosine_similarity` runs against the sparse `retrieval_matrix` (`~33–66 MB` RAM) and fetches **only the Top-5 rows** by `row_idx` from SQLite (`<1 ms`).
- **Deployment Split:**
  - **Vercel (`nyaysathi`):** Hosts React SPA + lightweight Node `/api/*` BFF + precomputed static Judicial Analytics JSON (`<50 KB`).
  - **External Python FastAPI Service (`backend/main.py` container on Render/Railway/Cloud Run):** Hosts `outcome_model` + `retrieval_vectorizer` + `retrieval_matrix` + SQLite corpus (`~180–250 MB` total RAM, fitting free/starter `512 MB` container tiers). Large artifacts are stored in private object storage (R2/S3/HF Hub) and pulled at Docker build/startup with SHA-256 verification—never committed to GitHub.

---

## 9. Security, Privacy & Ethical Safeguards

1. **Pickle Security:** `joblib` uses `pickle`, which allows arbitrary code execution on untrusted files. Verify SHA-256 hashes of all `.joblib` artifacts before loading (or export model parameters/vocabulary to safe JSON/ONNX formats in Phase 3B).
2. **PII Scrubbing:** Case descriptions submitted by citizens may contain names, Aadhaar/PAN, phone numbers, and addresses. Strip/redact PII before logging or sending context to Gemini.
3. **Auth & Rate Limiting:** Gate heavy ML/Gemini endpoints behind Firebase ID token verification and per-user rate limits in production.
4. **No Fabricated Evidence:** Gemini synthesis must receive strictly the computed ML probabilities, top contributing features, and actual retrieved historical cases—and must explicitly refuse to invent case citations or override historical counts.

---

## 10. Proposed Modular Judicial Intelligence Architecture

```text
React Frontend (nyaysathi-seven.vercel.app)
   │  ├── CaseOutcomePredictor.tsx  ──► ML Probabilities + Retrieval Evidence + XAI + Gemini Brief
   │  ├── CaseLawDatabase.tsx       ──► Similar Precedent Search + Landmark Cases + Firestore Sync
   │  └── Court Analytics / Judicial Insights ──► Historical Jud-IPL EDA + Live Firestore Metrics
   ▼
Vercel Serverless BFF (/api/*)
   │  ├── GET  /api/judicial/analytics       (Precomputed Jud-IPL stats + live Firestore summary)
   │  ├── POST /api/predict-outcome          (Preserves contract + enriches with ML/Retrieval/XAI)
   │  ├── POST /api/judicial/similar-cases   (Contextual TF-IDF retrieval proxy)
   │  └── POST /api/judicial/hybrid-predict  (90% ML + 10% Retrieval + Gemini grounded interpretation)
   ▼ (Server-to-server via ML_SERVICE_URL + ML_SERVICE_API_KEY)
Python FastAPI Inference Service (backend/main.py, pinned sklearn==1.6.1 or retrained leakage-free)
   ├── outcome_model (TF-IDF + OHE + Scaler + LogisticRegression) + LogisticRegression XAI weights
   ├── retrieval_vectorizer + sparse retrieval_matrix + SQLite retrieval_corpus.db
   └── Delay-Risk Module (Stage-2: gated until e-Courts lifecycle dataset is supplied)
```

### Proposed API Contracts (Backward-Compatible)
- **`GET /api/judicial/analytics`**: Returns verified Jud-IPL corpus distributions (44,676 clean cases: label shares, category × outcome, case-type counts, text-length quartiles) + live Firestore operational counts where authenticated.
- **`POST /api/predict-outcome`** *(Preserves existing `prediction`, `confidence`, `analysis`, `sources`, `similarCasesCount`, `similarCases`, `timestamp`)* + adds optional `mlDetails`: `{ probabilities: { Accepted, Rejected, Other }, modelPrediction, retrievalPrediction, evidenceAgreement, uncertaintyNote, featureContributions: { topPositiveTerms, topNegativeTerms, structuredFactors } }`.
- **`POST /api/judicial/similar-cases`**: Input `{ caseDescription, caseCategory?, caseType?, topK? }`; returns `{ results: [{ name, caseCategory, caseType, label, similarity, contextScore, caseInfoExcerpt, proofSentence }], outcomeDistribution }`.
- **`POST /api/judicial/predict-delay`**: Returns explicit `501 Not Implemented` / `"requires e-Courts lifecycle dataset"` until real hearing/disposal lifecycle data is integrated (never mocked).

---

## 11. Frontend Integration Plan (Preserving Existing Design Language)

- **Visual System:** Keep NyaySathi's clean light `bg-slate-50` cards, crisp `slate-900` typography, and refine analytical accents with **teal/blue (`teal-700`, `sky-600`, `slate-800`)** using existing `recharts` + `lucide-react`. Avoid cluttered scorecards or decorative fake percentages.
- **Target Views:**
  1. `CaseOutcomePredictor.tsx`: Add structured inputs (`caseCategory`: civil/criminal, `caseType`: appeal/writ petition/etc.) with clean defaults, display **Probability Breakdown Bar**, **Evidence Agreement Badge** (`Strong Agreement` / `Partial` / `Disagreement` + uncertainty disclaimer), **Explainability Drawer** (top influential legal phrases from `coef_ * x`), and **Top-5 Similar Historical Cases** cards alongside Gemini's grounded legal explanation.
  2. `HearingSuccessRate.tsx` / `JudgeDashboard.tsx`: Replace hardcoded `mockMetrics` with **live Firestore aggregations** (`cases` & `hearings`) plus a **"Historical Appellate Benchmarks (Jud-IPL)"** tab using real dataset distributions.

---

## 12. Exact Implementation Sequence for Phases 3B–3F

- **Phase 3B — Artifact Recovery, Version Pinning & Leakage Cleanup:**
  - Recover `case_files_total.csv` (or `retrieval_matrix.joblib` + `retrieval_corpus.joblib`), convert corpus to slim SQLite `retrieval_corpus.db`, and either pin `scikit-learn==1.6.1` or retrain/re-export a leakage-free `outcome_model` (removing post-judgment `tokens`/`sentences` and standardizing lowercase categories + `classes_` mapping).
- **Phase 3C — Python FastAPI ML & Retrieval Service (`backend/`):**
  - Build `/ml/health`, `/ml/predict-outcome`, `/ml/similar-cases`, `/ml/explain`, and precomputed `/ml/analytics` with `X-API-Key` protection, SHA-256 artifact checks, and Dockerfile deployment.
- **Phase 3D — Vercel BFF & Hybrid Gemini Grounding (`api/`):**
  - Wire `/api/predict-outcome` and `/api/judicial/*` to call `ML_SERVICE_URL` and pass structured ML + Top-5 retrieved evidence into Gemini with strict anti-hallucination constraints (and graceful fallback if ML service is unavailable).
- **Phase 3E — Frontend Judicial Intelligence UI (`src/`):**
  - Enhance `CaseOutcomePredictor.tsx` with probability calibration, evidence agreement, XAI terms, and similar-case cards; replace `HearingSuccessRate.tsx` mocks with real Firestore + Jud-IPL analytics.
- **Phase 3F — Delay-Risk Pipeline (Data-Gated):**
  - Train and integrate delay-risk prediction only after e-Courts / NJDG lifecycle data (filing dates, adjournments, disposal times) is available.

---

## 13. Blockers & Required Decisions Before Starting Phase 3B

1. **Missing Retrieval Artifacts & Raw Dataset:** `retrieval_matrix.joblib` (`66.19 MB`), `retrieval_corpus.joblib` (`578.83 MB`), and `case_files_total.csv` are not on disk. **Decision/Action:** Provide the Kaggle `case_files_total.csv` (or exported `retrieval_matrix.joblib` + `retrieval_corpus.joblib`) path so Phase 3B can build the lean SQLite retrieval store.
2. **Retrain Leakage-Free Model vs. Keep `outcome_model.joblib` As-Is:** Should Phase 3B retrain a leakage-free `outcome_model` (excluding post-judgment `tokens`/`sentences`, using `case_info`-only text stats + `sklearn 1.8.0`) once `case_files_total.csv` is supplied, or serve the existing `1.6.1` model with `case_info`-derived feature approximation?
3. **External Python Hosting Target:** Because `retrieval_matrix` + `sklearn` exceed Vercel Serverless limits, confirm your preferred container host for `backend/main.py` (e.g., Render, Railway, Google Cloud Run, or Fly.io).
4. **Delay-Risk Data Source:** Confirm whether an e-Courts lifecycle dataset is available now, or if Delay-Risk Prediction should remain deferred to Phase 3F while Phase 3B–3E delivers Outcome + Retrieval + XAI + Analytics.

