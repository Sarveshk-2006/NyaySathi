# PHASE 3E — NYAYSATHI HISTORICAL JUDGMENT SEARCH INTEGRATION REPORT

## 1. Executive Summary

Phase 3E integrated **Historical Judgment Search** across the NyaySathi retrieval engine, a dedicated standalone FastAPI service, and the existing React + TypeScript **Case Law Database** while preserving all pre-existing Citizen Portal, Court Portal, Firebase/Firestore, Outcome Prediction (Phase 3C/3C.2), and Judicial Analytics (Phase 3B) behavior.

Key deliverables completed in this phase (without deploying to external hosting or embedding large binary indexes inside Vercel serverless functions):

1. **Corrected & Compacted `v2` Retrieval Index (`backend/ml/case_retrieval/artifacts/v2/`):**
   - Preserved the original Phase 3D `v1` index (`backend/ml/case_retrieval/artifacts/`) untouched.
   - Rebuilt the full corpus (`53,446` raw rows -> `43,744` deduplicated historical judgments) from `D:\Nyay-Sathi\case_files_total.csv` with the Phase 3D.1 docket-preamble title correction, explicit 4-tier court provenance classification (`court_provenance`), and quantized `float16` BM25 + canonical legal-provision sparse matrices (`bm25_prov` default).
   - Reduced total on-disk index size by **49.06%** (`1,113,003,631` bytes / `1,061.44 MiB` in `v1` -> `566,971,947` bytes / `540.71 MiB` in `v2`).
2. **Standalone Persistent FastAPI Retrieval Service (`backend/retrieval_service/`):**
   - Implemented an independent persistent microservice (`GET /health`, `POST /api/historical-cases/search`) loading `CaseRetriever` once during app lifespan.
   - Enforced Firebase ID Token authentication (`Authorization: Bearer <token>` via `google.oauth2.id_token.verify_firebase_token`), strict Pydantic v2 request schemas (`extra="forbid"`, paginated `offset`), sliding-window rate limiting (`40/min` default), strict CORS, and non-leaking HTTP error handlers.
3. **Safe Frontend Integration (`src/components/pages/CaseLawDatabase.tsx`, `HistoricalJudgmentSearch.tsx`):**
   - Preserved the existing **Landmark & Court Portal Cases** experience, real-time Firestore sync, `/api/cases/:crimeType` fetch fallback, local `cases.json`, and user bookmarks unchanged.
   - Added a clean tab switcher adding **Historical Judgment Search (Jud-IPL)** backed by `src/services/historicalRetrievalService.ts`, safe React `<mark>` highlighting (`HighlightedExcerpt.tsx` + `splitExcerptSegments`), filter controls, `offset` pagination, explicit provenance & unverified-field honesty, `"Original URL unavailable in Jud-IPL dataset"` source notices, and the mandatory non-predictive legal disclaimer.
   - Gated cleanly behind `VITE_ENABLE_HISTORICAL_SEARCH` (default `false`) and `VITE_HISTORICAL_RETRIEVAL_API_URL`, failing closed with zero fabricated results when disabled or unreachable.

---

## 2. Retrieval Index (`v2`) Rebuild, Provenance & Title Quality Verification

### 2.1 Corpus Accounting & Artifact Size Reduction (`v1` vs `v2`)

Source dataset: `D:\Nyay-Sathi\case_files_total.csv` (`879,162,942` bytes, SHA-256 `ae55529155856f2f5ba78f9f0041eddbdc8d1a489b12052f4f8c80a21501d1ec`).

| Metric | Phase 3D `v1` (`artifacts/`) | Phase 3E Compact `v2` (`artifacts/v2/`) | Delta |
| --- | --- | --- | --- |
| Raw CSV rows | 53,446 | 53,446 | Unchanged |
| Missing `name` removed | 1 | 1 | Unchanged |
| Duplicate `name` removed | 8,768 | 8,768 | Unchanged |
| Duplicate normalized full-text removed | 933 | 933 | Unchanged |
| Final unique indexed judgments | **43,744** | **43,744** | Unchanged |
| Index profile | Full TF-IDF + BM25 f32 + LSA 128 + Prov | `compact_bm25_f16_provision` (`float16` BM25 + Prov) | Drops redundant TF-IDF matrix & LSA |
| BM25 matrix shape & NNZ | `(43744, 80000)` / 67,967,159 NNZ (`float32`) | `(43744, 80000)` / 67,967,159 NNZ (`float16`) | Quantized to `float16` |
| `bm25*.npz` compressed size | `381,065,477` bytes | `274,717,722` bytes (`bm25_f16_matrix.npz`) | -106.35 MB |
| `tfidf_matrix.npz` + LSA files | `441,123,995` bytes (`tfidf_matrix`, `lsa_svd`, `lsa_embeddings`) | Removed (`0` bytes) | -441.12 MB |
| `corpus.sqlite` | `289,288,192` bytes | `290,897,920` bytes (+ `court_provenance` indexed column) | +1.61 MB |
| Provision + TF-IDF vectorizer metadata | `1,525,967` bytes | `1,356,305` bytes | -0.17 MB |
| **Total On-Disk Size** | **`1,113,003,631` bytes (1,061.44 MiB)** | **`566,971,947` bytes (540.71 MiB)** | **-49.06% (-520.73 MiB)** |
| End-to-end build time | `691.45s` | **`487.10s`** | -29.55% |

Git tracking exclusion updated in `.gitignore` so `backend/ml/case_retrieval/artifacts/v2/*.sqlite|*.npz|*.npy|*.joblib` are not committed to Git.

### 2.2 Title Extraction Correction (`extract_verified_title`)

Measured directly against `v1/corpus.sqlite` vs `v2/corpus.sqlite` across all `43,744` documents:

- **Docket / Court-Header Preamble Titles (`jurisdiction `, `reportable `, `in the supreme court...`, `non reportable...` prefixes):**
  - `v1`: **1,161** polluted header titles
  - `v2`: **93** remaining (`-92.0%` / `12.5x` reduction)
- **`title_source` distribution:**
  - `v1`: `22,160` `extracted_from_header`, `21,584` `case_id_fallback`
  - `v2`: `20,508` `extracted_from_header`, `23,236` `case_id_fallback` (ambiguous docket headers no longer force noisy party captions and fall back honestly to docket/case type labels such as `Writ Petition (746230.txt)`).
- **Verified Example (`doc_id=0`, `case_id=74634371.txt`):**
  - `v1`: `Jurisdiction Civil Appeal Number5802 Of 2005 Shabina Abraham Ors vs. Collector Of Central Excise Customs`
  - `v2`: `Shabina Abraham Ors vs. Collector Of Central Excise Customs`

### 2.3 Four-Tier Court Provenance Classification (`court_provenance`)

Every document's opening header (`full_text[:2500]`) is classified into one of four explicit provenance tiers stored and indexed in `v2/corpus.sqlite`:

| `court_provenance` Tier | Document Count | Corpus Share |
| --- | ---: | ---: |
| `Verified Supreme Court` | 34,216 | 78.22% |
| `Verified other court` | 0 | 0.00% |
| `Court unclear` | 7,452 | 17.04% |
| `Insufficient source evidence` | 2,076 | 4.75% |
| **Total Indexed Corpus** | **43,744** | **100.00%** |

Additional verified metadata coverage (`v2/index_metadata.json`):
- `docs_with_explicit_date`: `22,252` (`50.87%`)
- `docs_with_citations`: `14,508` (`33.17%`)
- `docs_with_verified_url`: `0` (`source_url` remains `null` across all `43,744` records).

### 2.4 Excerpt Character-Offset Traceability Verification

Checked `5` representative queries × `top_k=10` (`50` returned results, `100` verbatim `matching_excerpts`) against decompressed `case_info_zlib` / `judgement_zlib` text in `artifacts/v2/corpus.sqlite`:

- **`100 / 100` (`100%`)** excerpt bodies (`ex["excerpt"].removesuffix("...")`) matched `source_text[char_start : char_start + len(body)]` character-for-character.
- Zero URL fabrications (`source_url is None` on `50 / 50` results).

---

## 3. Retrieval Benchmark Comparison (`v1` vs Compact `v2`)

Evaluated via `python -m backend.ml.case_retrieval.evaluate_benchmark_v2` over the independently audited `24`-query, `322`-pair Phase 3D.1 benchmark (`benchmark_v2_judgments.json`):

| Index / Mode | P@5 | P@5 (Strict) | Recall@10 | MRR@10 | nDCG@10 | Coverage@10 | Uncertain Top-10 | Mean Query Latency |
| --- | :---: | :---: | :---: | :---: | :---: | :---: | :---: | :---: |
| `v1` `hybrid` (full multi-signal) | 0.9583 | 0.8833 | 0.5808 | 1.0000 | 0.7949 | 1.0000 | 3 | 392.15 ms |
| **`v2` `bm25_prov` (active default)** | **0.9833** | **0.9167** | 0.4812 | **1.0000** | 0.7053 | **1.0000** | **1** | **356.78 ms** |
| `v2` `bm25` | 0.9833 | 0.9167 | 0.4802 | 1.0000 | 0.7057 | 1.0000 | 2 | 237.20 ms |

Notes:
- Top-5 precision improved (`0.9833` vs `0.9583`, strict `0.9167` vs `0.8833`), MRR remained `1.0000`, and coverage remained `1.0000` with fewer uncertain hits (`1` vs `3`), while dropping ~520 MiB of artifacts (`tfidf_matrix.npz` + LSA SVD).
- Mean query latency across 5 canonical user queries on warm `CaseRetriever` was **`235.84 ms`**.

---

## 4. Standalone FastAPI Retrieval Service Architecture (`backend/retrieval_service/`)

### 4.1 Persistence Rationale & Runtime Memory Profile

Because `artifacts/v2/` totals `540.71 MiB` on disk, loading it inside ephemeral Vercel serverless functions (`api/`) violates serverless bundle size limits and would pay multi-second cold-start penalties on every invocation. Phase 3E deploys retrieval as a persistent FastAPI process that keeps `CaseRetriever` in memory across requests.

Measured live on `v2` via Windows `GetProcessMemoryInfo`:
- Pre-load Python process working set (RSS after FastAPI/scikit-learn imports): **`182.20 MiB`**
- Cold `CaseRetriever(ARTIFACTS_DIR)` load time: **`1.895 s`**
- Steady-state RSS after index load: **`603.58 MiB`**
- Steady-state RSS after 5 queries: **`605.98 MiB`** (peak working set during sparse matmul: **`865.75 MiB`**)
- Operational sizing implication: production container hosting requires at least **1.0–1.5 GiB RAM** (e.g., 2 GiB instance recommended for concurrency headroom).

### 4.2 Endpoints & Contracts

- **`GET /health`:** Reports `{ status, service, index_ready, compact_mode, default_ranking_mode, total_indexed_docs, court_provenance_counts }`. Tested against live `v2`: returned `"status": "ok"`, `"index_ready": true`, `"compact_mode": true`, `"default_ranking_mode": "bm25_prov"`, `"total_indexed_docs": 43744`. Gracefully reports `"status": "degraded"` when no index exists instead of crashing startup.
- **`POST /api/historical-cases/search`:**
  - Enforces strict Pydantic v2 request validation (`HistoricalSearchRequest`, `extra="forbid"`, `query` 2..1500 chars, `top_k` 1..25, `offset` 0..200, `mode` `"bm25_prov" | "bm25"`).
  - Supports structured filters (`case_category`, `case_type`, `ipc_section`, `article`, `act_name`, `court_provenance`, `court_only_verified`, `year_from`, `year_to`, `historical_outcome`) with `year_from <= year_to` enforcement.
  - Returns paginated hits (`total_matches`, `offset`, `top_k`, `has_more`, `returned_count`), traceable excerpts, signal breakdowns, provenance classifications, `source_url: null` attribution (`"Original URL unavailable in Jud-IPL dataset"`), and the non-predictive disclaimer.

### 4.3 Security & Abuse Controls

- **Authentication (`backend/retrieval_service/auth.py`):** Verifies Firebase Auth ID tokens (`Authorization: Bearer <token>`) using `google.oauth2.id_token.verify_firebase_token(..., audience=project_id)`. Rejects missing, malformed, or forged tokens with HTTP `401`. Never trusts frontend-supplied `userId` fields (`extra="forbid"` rejects unknown fields with HTTP `422`).
- **Rate Limiting (`_SlidingWindowLimiter`):** Thread-safe per-UID sliding window limiter (default `40` requests/minute, bounded `5..300` via `RETRIEVAL_RATE_LIMIT_PER_MIN`), returning HTTP `429` on burst overflow.
- **CORS & Error Hygiene:** Explicit origin allowlist (`RETRIEVAL_CORS_ORIGINS`, restricted to `GET`, `POST`, `OPTIONS`, headers `Authorization`, `Content-Type`), Swagger/ReDoc disabled (`docs_url=None`, `redoc_url=None`), and generic `500` responses preventing stack-trace or host-path disclosure.

---

## 5. Frontend Integration (`Case Law Database`)

### 5.1 Preserved Functionality + Clean Tab Integration

In `src/components/pages/CaseLawDatabase.tsx`:
- Kept **Landmark & Court Portal Cases** as the default initial view with all existing features intact: Firestore real-time subscription (`cases` collection), local fallback (`cases.json` + `apiUrl('/api/cases/${crimeType}')`), category filter, sorting, and `users/${uid}/bookmarks` persistence.
- Added a clean tab toggle for **Historical Judgment Search (Jud-IPL)** rendering `<HistoricalJudgmentSearch />`.

### 5.2 Environment Configuration & Failure Safety

- `src/config/env.ts` & `.env.example` & `src/vite-env.d.ts`:
  - Added `VITE_ENABLE_HISTORICAL_SEARCH` (default `false`) and `VITE_HISTORICAL_RETRIEVAL_API_URL`.
  - When unconfigured or disabled, `isHistoricalSearchConfigured()` evaluates `false`: `<HistoricalJudgmentSearch />` displays a neutral configuration notice and **never issues network requests or renders mock search results**.
- `src/services/historicalRetrievalService.ts`:
  - Typed `queryHistoricalJudgments()` client attaching Firebase `currentUser.getIdToken()`, `12,000 ms` `AbortController` timeout, runtime response schema guard (`isValidSearchResponse`), and explicit typed `HistoricalRetrievalError` codes (`DISABLED`, `UNAUTHENTICATED`, `BAD_REQUEST`, `RATE_LIMITED`, `TIMEOUT`, `SERVICE_UNAVAILABLE`, `MALFORMED_RESPONSE`).
- `src/components/shared/HighlightedExcerpt.tsx` + `src/utils/excerptHighlight.ts`:
  - Splits verbatim excerpt strings cleanly with `splitExcerptSegments()` and renders React `<mark>` nodes without `dangerouslySetInnerHTML`.
- **UI Provenance & Disclaimer Transparency (`HistoricalJudgmentSearch.tsx`):**
  - Displays prominent top-level non-predictive disclaimer (`"These are historical judgments retrieved by textual and legal-provision similarity..."`).
  - Renders 4 curated legal research example chips, collapsible statutory/provenance/year filter panel (`case_category`, `court_provenance`, `ipc_section`, `article`, `act_name`, `year_from`, `year_to`), rank/provenance pills, explicit **"Historical Disposition"** badge + `"Similarity Score"` label, `"Original URL unavailable in Jud-IPL dataset"`, and `"Load more historical judgments"` offset pagination.

---

## 6. Inventory of Files Added & Modified in Phase 3E

### Backend & Retrieval Index Pipeline
- Modified: `backend/ml/case_retrieval/config.py` (added `V1_ARTIFACTS_DIR`, pointed active `ARTIFACTS_DIR` to `artifacts/v2`, added `BM25_F16_MATRIX_PATH`, `COMPACT_BM25_PROV_WEIGHTS`, and verbatim Phase 3E disclaimer)
- Modified: `backend/ml/case_retrieval/cleaning.py` (`classify_court_provenance`, tightened `extract_verified_title`)
- Modified: `backend/ml/case_retrieval/data_loader.py` (`court_provenance` tracking on `RetrievalDocument` and `CorpusLoadStats`)
- Modified: `backend/ml/case_retrieval/filters.py` (`court_provenance` SQLite filtering)
- Modified: `backend/ml/case_retrieval/index_builder.py` (`compact=True` default, `v2` schema + `court_provenance` SQLite column/index + `float16` BM25 save)
- Modified: `backend/ml/case_retrieval/ranking.py` (`bm25_prov` compact scoring mode + `offset` pagination via `RankingPage`)
- Modified: `backend/ml/case_retrieval/retriever.py` (`compact_mode` loading, `offset`, `total_matches`, `has_more`, `court_provenance` result fields)
- Modified: `backend/ml/case_retrieval/evaluate_benchmark_v2.py` (compact `v2` mode support without requiring absent full TF-IDF/LSA matrices)
- Modified: `backend/ml/case_retrieval/test_retrieval.py` (added pagination, `court_provenance`, and Phase 3E disclaimer checks)
- Rebuilt Artifacts (untracked via `.gitignore`): `backend/ml/case_retrieval/artifacts/v2/` (`corpus.sqlite`, `bm25_f16_matrix.npz`, `bm25_meta.json`, `provision_matrix.npz`, `provision_vectorizer.joblib`, `tfidf_vectorizer.joblib`, `index_metadata.json`, `benchmark_v2_report.json`)

### Standalone FastAPI Service
- Created: `backend/retrieval_service/__init__.py`
- Created: `backend/retrieval_service/requirements.txt`
- Created: `backend/retrieval_service/config.py`
- Created: `backend/retrieval_service/auth.py`
- Created: `backend/retrieval_service/schemas.py`
- Created: `backend/retrieval_service/app.py`
- Created: `backend/retrieval_service/test_service.py`

### Frontend & Configuration
- Modified: `.gitignore`
- Modified: `.env.example`
- Modified: `src/vite-env.d.ts`
- Modified: `src/config/env.ts`
- Created: `src/services/historicalRetrievalService.ts`
- Created: `src/services/historicalRetrievalService.test.ts`
- Created: `src/utils/excerptHighlight.ts`
- Created: `src/components/shared/HighlightedExcerpt.tsx`
- Created: `src/components/pages/HistoricalJudgmentSearch.tsx`
- Modified: `src/components/pages/CaseLawDatabase.tsx`

---

## 7. Automated Verification & Build Results

All checks below ran cleanly after the final code edit:

| Check Command | Scope | Result |
| --- | --- | --- |
| `python -m unittest backend.retrieval_service.test_service -v` | FastAPI health ready/degraded, auth `401`, `extra="forbid"`, filters, pagination, rate-limit `429`, provenance & null URL contracts | **4 passed, 0 failed (`0.163s`)** |
| `python -m unittest backend.ml.case_retrieval.test_retrieval -v` | Synthetic `v2` build/dedup, provenance & pagination guards, and integration tests against built `artifacts/v2/` (`CaseRetriever`, concurrent SQLite searches, subprocess reload) | **9 passed, 0 failed (`10.720s`)** |
| `python -m unittest backend.ml.outcome_prediction.test_model -v` | Regression check confirming Phase 3C/3C.2 outcome prediction artifacts & leakage guards remain intact | **9 passed, 0 failed (`2.379s`)** |
| `python -m unittest backend.analytics.test_analytics -v` | Regression check confirming Phase 3B analytics pipeline remains intact | **5 passed, 0 failed (`0.072s`)** |
| `node --test --experimental-strip-types src/services/historicalRetrievalService.test.ts` | Client disabled gate, missing token block, short query rejection, response parsing, `503`/`429`/malformed/`AbortError` mapping, XSS-safe `splitExcerptSegments()` | **7 passed, 0 failed** |
| `npx tsc --noEmit` | Full TypeScript type verification (`src/`) | **Passed (exit code `0`)** |
| `npm run build` | Production Vite bundle (`dist/`, `2830` modules transformed) | **Passed in `11.51s` (exit code `0`)** |

---

## 8. Preservation Guarantees & Known Constraints

1. **No Unrequested Deployments:** Neither the standalone FastAPI retrieval service nor a Vercel frontend redeploy was triggered; `VITE_ENABLE_HISTORICAL_SEARCH` defaults to `false` so the production frontend remains completely unaffected until the service URL and Firebase Project ID are provisioned.
2. **Legacy Indexes & Existing Portals Preserved:** `backend/ml/case_retrieval/artifacts/` (`v1`), `backend/ml/outcome_prediction/`, `backend/analytics/`, `api/`, and existing Citizen/Court Portal routes remain untouched.
3. **Dataset Source & Memory Constraints:**
   - Original source URLs do not exist in `case_files_total.csv`; the UI and API explicitly communicate `"Original URL unavailable in Jud-IPL dataset"`.
   - `21.78%` of indexed documents carry `"Court unclear"` or `"Insufficient source evidence"` headers, which are surfaced transparently rather than defaulting silently to Supreme Court.
   - Standalone deployment requires a persistent Python host with **>= 1 GiB RAM** (steady-state RSS **`603.58 MiB`**, peak **`865.75 MiB`**).

