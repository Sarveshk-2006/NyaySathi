# PHASE 3D.1 — HISTORICAL RETRIEVAL INTEGRITY, BENCHMARK VALIDATION & DEPLOYMENT FEASIBILITY REPORT

**Audit Target:** Phase 3D Historical Case Retrieval Engine (`backend/ml/case_retrieval/`)  
**Scope Constraint:** Audit, benchmark validation, deployment feasibility, and defect hardening only. Phase 3E frontend/API integration was NOT started; production APIs, Phase 3B analytics, and Phase 3C `v1`/`v2` artifacts remain untouched.

---

## 1. Executive Verdict

> ### **Verdict: `PASS WITH LIMITATIONS`** *(Approved for Phase 3E Behind a Persistent Stateful Python Backend; **Incompatible with Vercel Serverless**)*

The retrieval engine genuinely finds relevant Indian historical judgments (`nDCG@10 = 0.7949`, `P@5 = 0.9583`, `Coverage = 1.0000` on an independently reviewed 24-query graded benchmark), maintains exact excerpt character-offset traceability (`50 / 50` matches, `0` mismatches), never fabricates URLs or outcome probabilities, and handles concurrent multi-threaded reads cleanly (`16 / 16` queries across 4 threads). However, Phase 3D.1 identified a circularity flaw in the original 12-query benchmark, minor docket-prefix pollution in extracted titles (fixed for future builds in `cleaning.py`), `LIKE` wildcard / `bool top_k` input gaps (fixed & tested in `filters.py` and `retriever.py`), and a `~1,061 MiB` disk / `~1.25 GiB` RAM footprint that prevents serverless deployment without matrix unification/quantization (`389.08 MiB` compact float16 CSR ablation verified with zero BM25 precision loss).

---

## 2. Original Phase 3D Benchmark Validity Audit (`evaluate_retrieval.py`)

**Audit Finding: Circular Self-Validation (`INVALID` as a True Legal Relevance Proof)**
- **Root Cause:** `_is_doc_relevant()` inside `evaluate_retrieval.py` checked `any(t in blob for t in spec.required_terms_any)` across `title + matching_excerpts + explanation['shared_terms'] + explanation['shared_provisions'] + legal_provisions`.
- **Why Circular:** Sparse `tfidf`, `bm25`, and `hybrid` rankers literally select documents by query keyword/provision presence. Checking whether a returned top-10 document contains one of the query's own keywords (`"302"`, `"bail"`, `"contract"`, `"arbitration"`) measures lexical presence—not whether the ruling actually adjudicates the user's legal issue. Furthermore, `q11_ipc_302_filtered` applied `RetrievalFilters(ipc_section="302")` while verifying `"302"` presence, guaranteeing `1.0000` tautologically.
- **Concrete False-Positive Traps Confirmed by Human Inspection:**
  - `5235 (815309.txt)` for `"Appeal against conviction under IPC Section 302."` is a **civil service dismissal second appeal** following an earlier 302 conviction (`grade = 0`).
  - `35208 (1354985.txt)` & `6223/17801 (Dolat Ram)` for `"Bail application involving financial fraud."` are murder/dacoity and dowry-death bails (`grade = 0`).
  - `34249 (1234262.txt)` for `"Matrimonial cruelty and unlawful dowry demand causing wife suicide."` is a husband's civil divorce petition (`grade = 0`).
  - `21261` & `32160` for `"Compensation for custodial torture and death of detainee by police."` are a criminal sentence reduction and a Railway Claims Tribunal accident award (`grade = 0`).
  - `16980` & `3663` for dying-declaration queries are committal magistrate eyewitness testimony and a test identification parade (`grade = 0`).

---

## 3. Independently Reviewed 24-Query Benchmark (`evaluate_benchmark_v2.py`)

### Methodology & Disclosed Limitations
- **Queries (`24` total across 4 groups of 6):** Legal-provision queries (`p01–p06`), factual-scenario queries (`f01–f06`), paraphrased/synonymous-concept queries (`s01–s06`), and multi-factor doctrinal queries (`d01–d06`).
- **Curated Ground Truth (`benchmark_v2_judgments.json`, `322` query-document pairs):** Multi-ranker depth-5 pooling (`hybrid`, `bm25`, `tfidf`, `semantic_lsa`) inspected blind (without ranker labels) against real opening text, provisions, and full-text topic verification (`scratch/verify_pooled_fulltext.py`). Each pair was graded with written reasoning: `2` (direct adjudication), `1` (adjacent statutory/doctrinal precedent), `0` (off-topic/coincidental keyword), and `-1` (**`10` pairs explicitly marked `"uncertain"`** rather than forced). Ranking weights were frozen (`no tuning on eval set`).
- **Disclosed Limitation:** Exhaustively reading all `43,744` documents per query is infeasible; `Recall@10` measures recall over the curated `322`-pair multi-ranker pool (an upper-bound proxy relative to corpus-wide unseen relevant cases).

### Overall Results (`n = 24` Queries, Graded Pooling Evaluation)

| Ranker | P@5 (`grade >= 1`) | Strict P@5 (`grade == 2`) | Recall@10 (Pool) | MRR@10 | nDCG@10 | Coverage@10 | Uncertain Hits | Mean Latency (ms) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| **`hybrid` (Default)** | `0.9583` | `0.8833` | **`0.5808`** | **`1.0000`** | **`0.7949`** | **`1.0000`** | 3 | 392.1 |
| `bm25` | **`0.9833`** | **`0.9167`** | `0.4802` | **`1.0000`** | `0.7057` | **`1.0000`** | **2** | 319.5 |
| `tfidf` | `0.9250` | `0.8333` | `0.5041` | `0.9688` | `0.7006` | **`1.0000`** | 3 | **220.3** |
| `semantic_lsa` | `0.8750` | `0.6583` | `0.4032` | `0.9028` | `0.5347` | **`1.0000`** | 6 | 225.5 |
| *Compact `float16` BM25+Prov (`389 MiB`)* | `0.9833` | `0.9167` | `0.4812` | `1.0000` | `0.7053` | — | — | *scoring only* |

### Category Breakdown (`P@5` / `Strict P@5` / `Recall@10` / `MRR@10` / `nDCG@10`)

| Query Category (`6` each) | `hybrid` | `bm25` | `tfidf` | `semantic_lsa` |
|---|---|---|---|---|
| `legal_provision` | `0.9667` / `0.8667` / **`0.5682`** / `1.0000` / **`0.7502`** | `0.9333` / `0.8667` / `0.4384` / `1.0000` / `0.6411` | `0.9667` / **`0.9000`** / `0.4854` / `1.0000` / `0.6860` | `0.8333` / `0.7000` / `0.4386` / `0.9167` / `0.5909` |
| `factual_scenario` | `0.9000` / `0.8667` / **`0.5614`** / `1.0000` / **`0.7872`** | **`1.0000`** / **`0.9667`** / `0.4368` / `1.0000` / `0.6899` | `0.9000` / `0.7667` / `0.4363` / `0.8750` / `0.5997` | `0.9000` / `0.5667` / `0.3540` / `0.8889` / `0.4418` |
| `paraphrased_concept` | `0.9667` / `0.9667` / **`0.6247`** / `1.0000` / **`0.8076`** | **`1.0000`** / **`1.0000`** / `0.5252` / `1.0000` / `0.7234` | `0.8667` / `0.8667` / `0.5481` / `1.0000` / `0.7319` | `0.8333` / `0.7333` / `0.4215` / `0.8056` / `0.5264` |
| `doctrinal_complex` | **`1.0000`** / **`0.8333`** / **`0.5689`** / `1.0000` / **`0.8344`** | **`1.0000`** / **`0.8333`** / `0.5205` / `1.0000` / `0.7683` | `0.9667` / `0.8000` / `0.5467` / `1.0000` / `0.7850` | `0.9333` / `0.6333` / `0.3987` / `1.0000` / `0.5798` |

**Evaluation Takeaway:** `hybrid` improves `nDCG@10` (`+0.0892` over `bm25`, `+0.0943` over `tfidf`, `+0.2602` over `semantic_lsa`) and `Recall@10` (`+0.0767` over next best) consistently across all four query styles, while `bm25` achieves the highest top-5 precision (`0.9833` / `0.9167` strict) with fewer off-topic spills. Dense `semantic_lsa` significantly trails lexical baselines across both exact provision and paraphrased conceptual searches.

---

## 4. Corpus Provenance & Court Identity Findings (`43,744` Indexed Documents)

Every document in `corpus.sqlite` was audited programmatically across its opening header (`case_info + judgement[:1000]` up to `2,500` chars) without assuming court identity from the Jud-IPL dataset name:

| Provenance Classification | Count | Share (%) | Evidence Observed |
|---|---:|---:|---|
| **Verified Supreme Court** | `33,875` | `77.44%` | Explicit `"Supreme Court of India"`, `"Civil/Criminal Appellate Jurisdiction"`, `"Special Leave Petition"`, `"Civil/Criminal Appeal No."`, or explicit `SCC`/`SCR`/`AIR SC` reporter citations (`30,289` flagged `court_verified=1` in current SQLite). |
| **Verified Other Court** | `0` | `0.00%` | Zero records originate cleanly from High Court/District Court/Tribunal headers without Supreme Court appellate framing. |
| **Court Unclear** | `6,781` | `15.50%` | Phrases such as `"appeal by special leave"` or tribunal appeals referencing a lower court/High Court without an explicit `"Supreme Court of India"` string or citation inside `head`. |
| **Insufficient Source Evidence** | `3,088` | `7.06%` | Sparse openings (`"order 1."`, `"judgment <judge> 1."`, bare headnotes) lacking explicit court attribution. |

**Recommendation on Labelling:** Do NOT refer to all `43,744` indexed documents as *"43,744 Verified Supreme Court Judgments"*. Describe the collection accurately as **`43,744` deduplicated records from the Jud-IPL appellate corpus (`33,875` [77.44%] verified Supreme Court via header/citation markers; `9,869` [22.56%] unverified/unclear court header)**. Preserve the current `court_verified` boolean guard so unverified rows are never presented as verified Supreme Court citations.

---

## 5. Source Traceability Audit

- **Character Offset & Verbatim Excerpts (`50 / 50` exact matches, `0` mismatches):** Verified across 5 representative queries (`25` top-5 hits): every `full_str[char_start:char_end]` slice reproduces the returned excerpt verbatim.
- **Dates, Citations & Missing URLs:** Verified `22,252` explicit `Date of Judgment` stamps, `14,508` literal reporter citations, and `0` fabricated source URLs (`source_url = None` with explicit unavailable notice on every result).
- **Near-Duplicate Survival Note:** Exact `name` + full-text SHA-1 dedup removed `8,768 + 933 = 9,701` duplicate rows, yet rare near-duplicate files with minor OCR/truncation edits (`Dolat Ram` `6223`/`17801`, `T. Hamza` `23927`/`25423`, `Ahmed` `24616`/`24528`, `Veera Exports`, `Rajesh Bajaj`) remain in `corpus.sqlite`.
- **Title Preamble Leakage Defect Found & Fixed:** `_TITLE_VERSUS_FALLBACK_RE` in pre-audit `cleaning.py` occasionally captured preceding docket text (`"Jurisdiction Civil Appeal Number5802 Of 2005 Shabina Abraham Ors vs. ..."`, `"Arising Out Of Slp Crl. Number ..."`). Fixed `extract_verified_title()` in `cleaning.py` (+ unit test) to trim jurisdiction/docket/SLP prefixes cleanly for future index builds *(existing `corpus.sqlite` preserved unchanged per audit instructions)*.
- **Citation Distinction:** Every retrieved result clearly separates an unverified corpus research match (`Jud-IPL` text record) from an official law-report citation (`citations` list empty if absent).

---

## 6. Index Size, Memory Breakdown & Optimization Analysis

### Measured Disk & RSS Memory Breakdown (`43,744` Docs, Windows Python `3.14.0`)

| Component | On-Disk Size | Incremental RSS RAM | Cold Load (s) | Role & Optimization Finding |
|---|---:|---:|---:|---|
| Python + SQLite/SciPy Runtime | — | `147.0 MiB` | — | Base process |
| `tfidf_vectorizer.joblib` + `tfidf_matrix.npz` | `374.4 MiB` (`392.6 MB`) | **`+549.2 MiB`** | `2.73s` | **Redundant with BM25** (`67.97M` nnz sparse graph stored twice) |
| `bm25_matrix.npz` + `bm25_meta.json` | `363.4 MiB` (`381.1 MB`) | **`+518.6 MiB`** | `2.40s` | Primary lexical ranker |
| `provision_*` + `lsa_svd.joblib` + `lsa_embeddings.npy` | `47.7 MiB` (`50.0 MB`) | **`+70.4 MiB`** | `0.72s` | Provisions take `<1 MiB`; LSA adds ~`65 MiB` for weak signal |
| `corpus.sqlite` (`zlib` BLOBs + B-tree indexes) | `275.9 MiB` (`289.3 MB`) | *On-demand `<5 MiB`* | `<0.01s` | Compressed full-text storage; fast & efficient (`<2ms` top-K fetch) |
| **Total Current Engine** | **`1,061.44 MiB`** (`1,113.0 MB`) | **`1,285.3 MiB` (~1.25 GiB)** | **`6.63s` (total)** | `206.88 ms` warm query latency; `68.2 ms`/req across 4 concurrent threads |

**Optimization Findings:**
- **Eliminating Matrix Duplication + Float16 Quantization:** Storing ONLY one shared `float16` BM25 CSR matrix (`indices + indptr + float16 data`) + `provision_matrix.npz` cuts matrix RAM from `~1,138 MiB` down to **`389.08 MiB` CSR RAM (`-65.8%`)** and total disk from `~1,061 MiB` down to `~480 MiB` (`SQLite + BM25_f16 + Prov`), achieving **`P@5 = 0.9833`, `MRR = 1.0000`, `nDCG@10 = 0.7053`** (statistically indistinguishable from 32-bit BM25 `0.7057`).
- **Lazy/Optional Loading:** `CaseRetriever` currently loads all 7 index artifacts eagerly (`6.63s`). Supporting a `compact_bm25` runtime profile skips loading `tfidf_matrix.npz` and `lsa_svd` cleanly when RAM <= 1 GiB.

---

## 7. Deployment Feasibility Comparison

| Deployment Option | Estimated Disk | Peak RAM | Cold Start | Warm Latency | Verdict & Operational Constraints |
|---|---|---|---|---|---|
| **A. Vercel Serverless Functions** | Fails (`1,061 MiB` index / `480 MiB` compact >> `250 MB` bundle limit; SQLite > `50 MB` package) | Fails (`~550–1,315 MiB`) | Fails (`6.6s` load on cold invoke + missing NumPy/SciPy size budget) | N/A | **`BLOCKED`** — Physically incompatible with Vercel function size & transient RAM ceilings. |
| **B. Separate Persistent Retrieval Service** *(FastAPI microservice on VM/Cloud Run/Railway/Render)* | `~1.1 GiB` current (`~500 MB` compact BM25+Prov) | `~1.4–1.6 GiB` current (`~600–750 MiB` compact `float16`) | `~4–7s` once at container boot (pre-warmed before traffic) | **`~210–350 ms`** (validated `68.2 ms` wall/query @ 4 threads) | **FEASIBLE (Recommended)** — Requires instance with `>=2 GiB RAM` (`>=1 GiB` if compact `float16`). Concurrent SQLite read-only (`?mode=ro`) tested stable. Needs health-check warm-up & production load testing on chosen host. |
| **C. Compact Static / Precomputed Restricted Retrieval** | `~20–60 MiB` (metadata JSON/SQLite excerpts only, top provisions + summaries, no 80k matrix) | `<128 MiB` | `<100 ms` | `<30 ms` | **FEASIBLE (Low-Resource Fallback)** — Restricts search to structured statute/provision/title SQLite FTS5 lookups (loses full-body 80k BM25 ranking). Suitable only if no persistent Python backend can be hosted. |

---

## 8. Security & Reliability Audit Summary

| Check | Audit Finding Before Hardenings | Resolution Implemented |
|---|---|---|
| Query length & malformed inputs | Handled (`>=2` chars, capped `2000` chars, regex metacharacters/SQL strings safe via TF-IDF/parameterized SQL) | Retained; verified in tests |
| **`bool` passed as `top_k`** (`top_k=True`) | **DEFECT FOUND:** Python `isinstance(True, int)` is `True`, returning 1 row silently | Fixed in `retriever.py` (`isinstance(top_k, bool)` rejected with `ValueError`) |
| **SQLite `LIKE` wildcards in filters** (`act_name="%%%%"`) | **DEFECT FOUND:** Unescaped `%`/`_` matched all rows despite parameterized query | Fixed in `filters.py` (`_escape_like()` with `ESCAPE '\'` + `_validate_non_wildcard_text()` raises `InvalidFilterError`) |
| **Malformed year filter** (`year_from="2000 OR 1=1"`) | Raised raw Python `ValueError` during `int(...)` cast | Fixed in `filters.py` (`_parse_year()` checks int bounds `1900..2100`, `year_from <= year_to`, raises `InvalidFilterError`) |
| **Path disclosure on missing index** | **DEFECT FOUND:** `FileNotFoundError` leaked full host directory path (`D:\Nyay-Sathi\...`) | Fixed in `retriever.py` (generic config error message with no server path) |
| Path traversal / unsafe `joblib` | `CaseRetriever` reads only server-configured `artifacts_dir` | Documented: NEVER accept user-controlled `artifacts_dir` in API routes due to pickle deserialization risks |
| Concurrent SQLite reads | **PASS:** Verified `16 / 16` multi-threaded searches cleanly (`?mode=ro` URI mode) | Tested cleanly in `test_retrieval.py` |

---

## 9. Exact Files Changed / Added in Phase 3D.1

- `backend/ml/case_retrieval/cleaning.py` — Fixed docket/jurisdiction prefix bleed in `extract_verified_title()`.
- `backend/ml/case_retrieval/filters.py` — Added `InvalidFilterError`, integer/year bounds validation, and `LIKE` wildcard escaping (`ESCAPE '\'`).
- `backend/ml/case_retrieval/retriever.py` — Rejected `bool` `top_k` and sanitized `FileNotFoundError` to avoid exposing host filesystem paths.
- `backend/ml/case_retrieval/test_retrieval.py` — Added 3 regression tests for docket title trimming, security/filter guards, and 4-thread concurrent SQLite searches.
- `backend/ml/case_retrieval/benchmark_v2_judgments.json` *(new)* — Transparent 24-query, 322-pair manually reviewed relevance set with rationales and `"uncertain"` labels.
- `backend/ml/case_retrieval/evaluate_benchmark_v2.py` *(new)* — Non-circular multi-ranker evaluator (`Precision@5`, `Recall@10`, `MRR@10`, `nDCG@10`, `Coverage@10`, category breakdown + `float16` ablation).
- `backend/ml/case_retrieval/artifacts/benchmark_v2_report.json` *(new)* — Exact saved JSON metrics from `evaluate_benchmark_v2.py`.
- `PHASE_3D1_RETRIEVAL_INTEGRITY_REPORT.md` *(new)* — This audit report.

*Untouched:* `PHASE_3D_HISTORICAL_CASE_RETRIEVAL_REPORT.md`, existing `corpus.sqlite` / `.npz` / `.joblib` index files, Phase 3C `v1` & `v2` prediction models, `D:\Nyay-Sathi\case_files_total.csv`, analytics engine, and all frontend/production APIs.

---

## 10. Verification & Test Results

- `python -m unittest backend.ml.case_retrieval.test_retrieval -v`: **9 tests passed** (`15.909s`) — covers all Phase 3D tests + new title, security/filter validation, missing-path non-disclosure, and concurrent search tests.
- `python -m unittest backend.ml.outcome_prediction.test_model -v`: **9 tests passed** (`1.946s`).
- `python -m unittest backend.analytics.test_analytics -v`: **5 tests passed** (`0.052s`).
- `npx tsc --noEmit` & `npm run build`: **0 errors** (`built in 13.61s`).

---

## 11. Remaining Blockers & Recommended Next Phase

1. **Deployment Architectural Constraint:** Retrieval cannot run inside Vercel serverless functions (`~1.06 GiB` current / `~480 MiB` compact); Phase 3E requires connecting the frontend (`apiUrl(...)`) to a persistent stateful FastAPI host (or explicitly adopting a compact FTS5 fallback if no persistent host is provisioned).
2. **Optional Pre-3E Cleanup (Low Effort):** Rebuild `corpus.sqlite` once with updated `cleaning.py` + fuzzy near-duplicate removal so displayed titles drop legacy `"Jurisdiction ..."` prefixes, and expose a `--compact` BM25 `float16` + Provision serving mode (`~389 MiB` CSR RAM) for `<=1 GiB` RAM containers.
3. **Strict UI Safeguards for Phase 3E:** Present results strictly as **historical Jud-IPL research records (`77.44%` verified Supreme Court header/citation; non-exhaustive national coverage)**, keep `source_url: null` clearly labeled unavailable, and explicitly forbid interpreting retrieval scores as legal applicability or outcome probabilities.

---

*Phase 3D.1 audit complete. Waiting for review before proceeding to Phase 3E.*

