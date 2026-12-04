# PHASE 3D: INTELLIGENT HISTORICAL CASE RETRIEVAL ENGINE REPORT

**Project:** NyaySathi — Judicial Data Intelligence System  
**Package Implemented:** `backend/ml/case_retrieval/` *(retrieval-only; NOT wired into live frontend/APIs yet)*  
**Primary Dataset:** `D:\Nyay-Sathi\case_files_total.csv` (`879,162,942` bytes; SHA-256 `ae55529155856f2f5ba78f9f0041eddbdc8d1a489b12052f4f8c80a21501d1ec`)  
**Retrieval Index Artifacts:** `backend/ml/case_retrieval/artifacts/` *(gitignored binary index files; `index_metadata.json` & `retrieval_benchmark.json` saved)*  
**Preserved Artifacts:** Legacy `D:\Nyay-Sathi\retrieval_vectorizer.joblib`, `outcome_model.joblib`, Phase 3C `v1` (`artifacts/`), and Phase 3C.2 `v2` (`artifacts/v2/`) left untouched.

---

## 1. Dataset Audit (`case_files_total.csv`)

- **Raw Columns (`53,446` rows x `10` cols):** `Unnamed: 0`, `name`, `case_category`, `case_type`, `case_info`, `judgement`, `tokens`, `sentences`, `label`, `proof_sentence`.
- **Nulls & Validity (Raw CSV):** `name`: 1, `case_category`: 9,834, `case_type`: 736, `case_info`: 25, `judgement`: 3,302, `tokens`: 2, `sentences`: 2, `label`: 2, `proof_sentence`: 2.
- **Deduplication Accounting:**
  - Removed invalid `name` row: `1`
  - Removed exact duplicate `name` rows: `8,768` (`44,677` unique names; `44,676` valid labels)
  - Empty combined text (`case_info` and `judgement` both blank): `0` among valid named rows (`1` coincided with `name=NaN`)
  - Removed exact duplicate normalized full-text (`len >= 200` chars) SHA-1 matches across distinct filenames: `933`
  - **Final Deduplicated Retrieval Corpus:** **`43,744` unique historical Supreme Court cases**.
- **Metadata Extraction Coverage (`43,744` Indexed Docs):**
  - Explicit `Petitioner vs. Respondent` / `Appellant vs. Respondent` case titles parsed: `22,160` (`50.66%`); remaining `21,584` use honest docket/ID fallback (`"<Case Type> (<case_id>)"`, zero fabricated party names).
  - Explicit court attribution (`"Supreme Court of India"` or verified `AIR`/`SCC`/`SCR` reporter): `30,289` (`69.24%`); remaining labeled `"Court not explicitly stated in header (Jud-IPL Supreme Court corpus)"`.
  - Explicit `Date of Judgment` (`DD/MM/YYYY`): `22,252` (`50.87%`); remaining `judgment_date = null`.
  - Verified Reporter Citations (`AIR`/`SCC`/`SCR`/`JT`/`SCALE`): `14,508` (`33.17%`).
  - Verified External Source URLs (`http`/`indiankanoon.org`): **`0` (`0.00%`)**.
- **Provenance Limitations Documented:**
  - `judgement` strings are capped at `32,765` characters in the source CSV (`2^15 - 3` export ceiling), meaning very long constitutional bench judgments are truncated at the tail.
  - Some case headers (`49.34%`) start mid-judgment (`"judgment <judge> 1."`) without party titles or judgment date headers.

---

## 2. Corpus Construction & Module Architecture

Implemented modularly under `backend/ml/case_retrieval/`:
- `config.py`: Storage paths, BM25/TF-IDF/LSA hyperparameters, hybrid blend weights (`0.45 BM25 + 0.30 TF-IDF + 0.20 Provision + 0.05 LSA`), and mandatory `HISTORICAL_RETRIEVAL_DISCLAIMER`.
- `cleaning.py`: Query parser (`InvalidQueryError` guard for empty/short/stopword-only queries), whitespace normalization, verified party title/court/date/citation extractors, and Indian legal provision extractor (`IPC`, `CrPC`, `Article`, `Section`, `Act`) emitting canonical provision keys (`ipc_302`, `crpc_438`, `art_21`, `sec_138`, `act_...`).
- `data_loader.py`: Column-pruned streaming dedup by `name` + full-text SHA-1 (`MIN_DEDUP_TEXT_LEN=200`), keeping contiguous `case_info + judgement` text strictly isolated from Phase 3C.2 outcome prediction.
- `filters.py`: SQLite-indexed `RetrievalFilters` (`case_category`, `case_type`, `ipc_section`, `article`, `act_name`, `court`, `court_only_verified`, `year_from`, `year_to`, `historical_outcome`).
- `index_builder.py`: Offline index construction pipeline producing SQLite compressed store + sparse/dense matrices without touching runtime search requests.
- `ranking.py`, `explainability.py`, `retriever.py`, `evaluate_retrieval.py`, `test_retrieval.py`.

---

## 3. Retrieval Architecture

1. **Compact Compressed Storage (`corpus.sqlite`):** Stores indexed metadata columns and `zlib`-compressed `case_info_zlib` + `judgement_zlib` BLOBs (`level=6`). At query time, **zero reads hit the 879 MB CSV**, and only the final top-K `doc_id`s are decompressed (`< 2 ms`).
2. **Lexical Sparse Engines:**
   - **Word (1–2)-gram TF-IDF (`(43,744 x 80,000)` float32 CSR, `67,967,159` nnz):** Exact legal phrasing (`"breach of contract"`, `"dying declaration"`, `"cheque dishonour"`).
   - **Vectorized Okapi BM25 (`k1=1.5`, `b=0.75`, `avgdl=3,282.0` tokens):** Term-saturation & length-normalized scoring stored directly as CSR weights over the shared 80k vocabulary.
   - **Canonical Statutory Provision Matrix (`(43,744 x 8,085)` binary CSR):** Dedicated sparse index over normalized `ipc_*`, `crpc_*`, `art_*`, `sec_*`, `act_*` tokens (`0.44 MB`).
3. **Dense Semantic Candidate:** **TruncatedSVD LSA (`(43,744 x 128)` L2-normalized float16 embeddings, explained variance sum `0.1322`, `11.2 MB`)** evaluated strictly as a measured candidate against sparse lexical baselines.

---

## 4. Ranking & Explainability Methodology

- **Hybrid Ranking (`hybrid` mode):**
  - Normalizes per-query eligible scores cleanly (`[0, 1]` min-max) and combines: `0.45 * BM25 + 0.30 * TF-IDF + 0.20 * Provision_Match + 0.05 * LSA_Semantic` (when a query has no statutory provisions, weights renormalize across active lexical+semantic signals).
  - **Score Guardrail:** Every output returns `score_type: "<mode>_relevance_score"` and explicit disclaimer stating scores measure research relevance only and are NEVER outcome/win probabilities.
- **Explainability (`explainability.py`):**
  - Lists matched canonical provisions (`ipc_302`), matched query terms verified in text, matching jurisdiction category (`case_category`), and per-signal component scores (`bm25_component`, `tfidf_component`, `provision_component`, `semantic_component`).
  - Extracts up to 2 verbatim matching sentence spans with **exact field attribution** (`source_field`: `"judgement"` or `"case_info"`) and character offsets (`char_start`, `char_end`), never fabricating paragraph numbers or summaries.

---

## 5. Evaluation Results (`12`-Query Reproducible Benchmark, `top_k=10`)

Evaluated across 12 statutory & natural-language Indian legal queries (including `"Property dispute involving inheritance rights."`, `"Appeal against conviction under IPC Section 302."`, `"Bail application involving financial fraud."`, `"Dispute involving breach of contract."`, plus Section 138 NI Act, Article 311, Land Acquisition, Section 438 CrPC, Arbitration, Motor Vehicles, NDPS, and filtered queries) in `evaluate_retrieval.py`:

| Ranking Mode | Mean P@5 | Mean P@10 | MRR@10 | Provision Match@5 | Category Match@5 | Mean Latency (ms) | p95 Latency (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|
| **`hybrid` (Default)** | **1.0000** | **1.0000** | **1.0000** | **0.8167** | 0.7833 | 345.97 | 251.99 |
| `bm25` | 1.0000 | 1.0000 | 1.0000 | 0.7833 | **0.8333** | 262.26 | 278.52 |
| `tfidf` | 1.0000 | 1.0000 | 1.0000 | 0.7500 | 0.7167 | 333.53 | 402.95 |
| `semantic_lsa` | 0.9667 | 0.9583 | 1.0000 | 0.7000 | 0.6667 | **240.96** | 295.52 |

**Empirical Comparison Finding:** Pure dense semantic compression (`semantic_lsa`) **underperformed** lexical sparse methods (`P@5: 0.9667 vs 1.0000`, `Provision@5: 0.7000 vs 0.8167`) because compressing 80,000 vocabulary terms into 128 dimensions blurs exact statutory section numbers (`438`, `498A`, `302`). Blending BM25 + TF-IDF + exact Canonical Provision Match (`hybrid`) yielded the highest statutory precision (`0.8167` Prov@5) while matching `1.0000` P@5/P@10/MRR.

**Verified Sample Retrieval Output (`"Appeal against conviction under IPC Section 302."`, Top-1, `220.39 ms`):**
- **Title:** `Appeal (565378.txt)` | **Date:** `04/04/1995` | **Citation:** `1995 3 SCR 134` | **Historical Disposition:** `Rejected`
- **Matched Provisions:** `IPC Section 302`, `IPC Section 34`, `IPC Section 201`, `IPC Section 325`
- **Verbatim Excerpt (`source_field="judgement"`, `char 9962..10096`):** *"the evidence on the record does not justify the conviction of the appellant for offences under section 302/34 ipc and section 201 ipc."*

---

## 6. Performance Benchmarks & Memory Footprint

- **Index Build Time (`index_builder.py` over `53,446` raw -> `43,744` deduped judgments):** `691.45s` total (`load_and_dedup`: `292.46s`, `sqlite_write`: `26.95s`, `tfidf_fit_transform`: `157.95s`, `bm25_build`: `108.90s`, `provision_build`: `0.39s`, `lsa_svd_build`: `58.26s`).
- **Warm Query Latency:** Typical queries execute in **`~220–252 ms`** across all `43,744` judgments (`p95 = 251.99 ms` for `hybrid` across `11` queries; one cold `LIKE` SQLite provision filter took `1,546 ms` raising mean to `345.97 ms`, dropping to `278 ms` warm).
- **Runtime Load & Memory Profile (Measured):** Fresh `CaseRetriever()` initialization loads prebuilt indexes in **`6.63s`** (`0` CSV reads) with **`1,315,832 KB` (~1.25 GiB) process working set**, serving warm queries such as `"Property dispute involving inheritance rights."` in **`206.88 ms`**.

---

## 7. Compact Index Storage Inventory (`backend/ml/case_retrieval/artifacts/`)

Total footprint: **`1,113,003,631` bytes (~1,061.44 MiB)** across 9 precomputed files (0 dependency on 879 MB CSV at query time; gitignored from Git/Vercel bundle):
- `corpus.sqlite`: `289,288,192` bytes (~275.9 MiB — compressed metadata + zlib text store)
- `tfidf_matrix.npz`: `391,640,820` bytes (~373.5 MiB) & `tfidf_vectorizer.joblib`: `976,581` bytes
- `bm25_matrix.npz`: `381,065,477` bytes (~363.4 MiB) & `bm25_meta.json`: `60` bytes
- `lsa_svd.joblib`: `38,284,583` bytes (~36.5 MiB) & `lsa_embeddings.npy`: `11,198,592` bytes (~10.7 MiB)
- `provision_matrix.npz`: `440,101` bytes & `provision_vectorizer.joblib`: `109,225` bytes

*(Optimization note: If deploying to a constrained container, dropping `lsa_svd` + `bm25`/`tfidf` redundancy by storing a single shared TF matrix cuts RAM/disk nearly in half with negligible speed change.)*

---

## 8. Source Traceability Findings

- **No Fabricated Links or Citations:** Audited all `44,678` unique rows—`0` URLs exist in `case_files_total.csv`. Every result sets `source_url: null` and `source_attribution.source_url_status: "Unavailable in source dataset (no external URL provided)"`.
- **Verifier-Backed Excerpts:** Every excerpt returned explicitly specifies `source_field` (`"case_info"` or `"judgement"`) and exact `[char_start, char_end)` offsets into the decompressed record.

---

## 9. Automated Test Results

- `python -m unittest backend.ml.case_retrieval.test_retrieval -v`: **6 tests passed** (`14.487s`) — verified query validation, IPC/CrPC/Article/Act parsing, duplicate-judgment removal, `source_url is None` attribution, SQLite metadata+year+IPC filters, deterministic ranking across the 4 canonical prompt queries, disclaimer wording, and fresh-subprocess reload without CSV.
- `python -m unittest backend.ml.outcome_prediction.test_model -v`: **9 tests passed** (`2.304s`).
- `python -m unittest backend.analytics.test_analytics -v`: **5 tests passed** (`0.069s`).
- `npx tsc --noEmit` & `npm run build`: Verified zero TypeScript or Vite build regressions.

---

## 10. Frontend & API Integration Proposal (Phase 3E Ready — Not Wired Yet)

Based on inspecting `src/App.tsx`, `src/components/pages/CaseLawDatabase.tsx` (`cases` route), `src/components/pages/HomePage.tsx`, and `src/components/pages/court/CourtHomePage.tsx`:
- **Best Existing Locations:**
  1. **Citizen Portal:** Enhance `CaseLawDatabase.tsx` (currently loads mock `cases.json` / Firestore cases on route `'cases'`, card `"Case Law"` in `HomePage.tsx`) by adding a **"Historical Judgment Search (43,744 SC Decisions)"** tab alongside personal/bookmarked cases—sharing existing `Card` & `PageContainer` components.
  2. **Court Portal:** Link `"Legal Research"` (`CourtHomePage.tsx` line 18, currently routed to `'court-analytics'`) to the same dedicated Precedent Research view with judicial filters pre-enabled.
- **Proposed UI Elements:**
  1. **Natural-Language & Keyword Search Bar** + Ranking Mode toggle (`Hybrid` / `Exact Provision BM25`).
  2. **Filter Bar:** `case_category` (`All`/`Civil`/`Criminal`), `case_type`, `IPC Section` input, `Article` input, `Judgment Year Range`, `Historical Outcome` (`Accepted`/`Rejected`/`Other`).
  3. **Ranked Case Cards:** Display verified `title` (or honest docket ID fallback badge), `court`, `judgment_date` / `"Date not in header"`, `legal_provisions` chips, `citations`, **Historical Disposition badge** (`"Decided Historical Record"`), and `Hybrid Relevance Score` *(tooltip: textual similarity, not win odds)*.
  4. **Expandable Excerpts & Explainability Drawer:** Show `reasons`, `shared_terms`, `shared_provisions`, verbatim `matching_excerpts` with `source_field` & character offsets, and explicit `"Original source URL unavailable in Jud-IPL dataset"` notice.
  5. **Persistent Banner Disclaimer:** *"Research Tool Only — Shows past Supreme Court decisions matching your query; does not predict your case outcome or replace legal advice."*

---

## 11. Known Limitations

1. **No External Case URLs:** Jud-IPL records lack verified Indian Kanoon / Supreme Court reporter links (`source_url = null`).
2. **Judgment Truncation (`32,765` chars):** Long constitutional decisions in CSV are truncated by source CSV export limits.
3. **Dense Matrix Footprint (~1.06 GiB):** Exceeds standard serverless limits (`250 MB`); intended to run behind a dedicated FastAPI retrieval microservice (e.g., Render/Railway/Cloud Run/local backend) queried by the Vercel frontend cleanly via `apiUrl(...)`.
4. **Metadata Sparsity:** ~49% of records lack explicit party titles or `Date of Judgment` headers and ~31% lack an explicit `"Supreme Court of India"` string inside the first 3,000 chars.

---

## 12. Recommended Next Phase (`Phase 3E`)

1. Wire `backend/ml/case_retrieval/` into a dedicated FastAPI `/api/retrieve-cases` endpoint (strictly separate from `/api/predict-outcome` and Phase 3C.2 base-rate statistics).
2. Add the **"Historical Precedent Search"** tab inside `CaseLawDatabase.tsx` (Citizen) & `"Legal Research"` route in `CourtHomePage.tsx`, using the explainability & disclaimer UI specification in Section 10.
3. Optionally optimize storage/RAM by unifying TF-IDF and BM25 on a shared sparse matrix if targeting small-RAM deployment instances.
