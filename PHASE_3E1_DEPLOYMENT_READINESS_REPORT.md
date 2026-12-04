# PHASE 3E.1 — NYAYSATHI HISTORICAL SEARCH DEPLOYMENT READINESS REPORT

**Audit Target:** Phase 3E Historical Judgment Search (`backend/retrieval_service/`, `backend/ml/case_retrieval/`, `src/services/historicalRetrievalService.ts`, `src/components/pages/HistoricalJudgmentSearch.tsx`)  
**Scope Constraint:** Pre-deployment security, resource, concurrency, API, and benchmark integrity audit only. No deployment or hosting purchase was performed, Vercel production settings were untouched, and Phase 3B / Phase 3C / Phase 3C.2 / `v1` index artifacts were preserved unchanged.

---

## 1. Executive Verdict

> ### **Verdict: `READY FOR CONTROLLED DEPLOYMENT`**
> *(Approved for single-process controlled staging/production rollout on a `>= 2 GiB RAM` persistent Python container, subject to completing one live Firebase-signed browser verification against configured `VITE_FIREBASE_*` / `FIREBASE_PROJECT_ID` credentials.)*

During Phase 3E.1 live stress testing and code inspection, the audit uncovered and fixed **four concrete deployment-readiness gaps**:
1. **Per-request `3.26 GiB` RSS & CPU contention defect in compact `float16` BM25 scoring:** `CaseRetriever` previously kept the `67.97M`-NNZ `float16` BM25 matrix in CSR format, causing `(bm25_mat @ q_bin.T)` inside SciPy to allocate `~262 MiB` per concurrent thread (`3,261.95 MiB` peak RSS at 20 concurrent clients; `p99 = 3,358.74 ms`). Converting `bm25_f16` once at startup to CSC (`.tocsc()`) and scattering only matching query columns in `ranking.py` cut steady-state search RSS to a flat **`732–738 MiB` across `1..20` concurrent clients** (`1,633.72 MiB` one-time startup conversion peak) and dropped warm 24-query benchmark latency from `356.8 ms` to **`94.8 ms`**.
2. **Event-loop blocking on `async def` FastAPI routes:** `search_historical_cases` and `require_authenticated_user` ran synchronous CPU-bound SciPy/SQLite work and synchronous HTTPS cert verification directly on Uvicorn's asyncio event loop. Both now offload via `starlette.concurrency.run_in_threadpool`.
3. **Strict Firebase `iss` / `auth_time` / malformed-JWT validation & revocation support:** `google.oauth2.id_token.verify_firebase_token` verified signatures, `aud`, `exp`, and `iat`, but did **not** check the `iss` claim (`https://securetoken.google.com/<project_id>`), `auth_time` sanity, or reject non-JWT strings before fetching Google's HTTPS X.509 certificates (`~2.85s–14s` cold TLS fetch). Updated `auth.py` and `config.py` to enforce `iss`, `sub`, `auth_time`, fail-fast JWT segment validation (`1.91 ms` on garbage headers), and optional `RETRIEVAL_CHECK_REVOKED=true` via `firebase_admin.auth`.
4. **Unbounded rate-limiter dictionary growth:** `_SlidingWindowLimiter._buckets` never removed idle client entries; added stale-bucket pruning (`max_buckets=2048`).

**Why Controlled Deployment Rather Than Unconditional:** Real Firebase interactive browser sign-in (`AuthPage` -> `CaseLawDatabase` -> Firebase ID token -> FastAPI) could **not** be executed locally because `.env.local` contains no `VITE_FIREBASE_*` keys and Chrome DevTools remote debugging was unavailable.

---

## 2. Firebase Authentication Security Findings

Inspected `backend/retrieval_service/auth.py`, `backend/retrieval_service/config.py`, and the installed `google.oauth2.id_token.verify_firebase_token` -> `google.auth.jwt.decode` implementation:

| Security Requirement | Audit Status | Implementation Evidence & Behavior |
| --- | :---: | --- |
| **Trusted Verification Library** | **PASS** | Uses `google.oauth2.id_token.verify_firebase_token` against Google's `securetoken@system.gserviceaccount.com` X.509 certs (`google-auth`), or `firebase_admin.auth.verify_id_token(..., check_revoked=True)` when `RETRIEVAL_CHECK_REVOKED=true`. |
| **Cryptographic Signature Check** | **PASS** | `jwt.decode()` verifies RS256/key signature matching header `kid`; live test with forged signature/unknown `kid` against Uvicorn returned HTTP `401` (`auth_forged_jwt_status: 401`). |
| **Audience (`aud`) & Project ID** | **PASS** | Passed `audience=settings.firebase_project_id` to `verify_firebase_token`. |
| **Issuer (`iss`) & Subject (`sub`) Enforcement** | **FIXED -> PASS** | **Gap found:** `verify_firebase_token` did not inspect `iss`. **Fixed in `auth.py`:** strictly enforces `claims.get("iss") == f"https://securetoken.google.com/{settings.firebase_project_id}"`, `sub` / `user_id` non-empty string, and `auth_time <= time.time() + 300`. |
| **Expiration (`exp` / `iat`) Enforcement** | **PASS** | `_verify_iat_and_exp` inside `google.auth.jwt.decode` rejects expired and future-issued tokens. |
| **No Auth Bypass on Missing Config** | **PASS** | When `RETRIEVAL_REQUIRE_AUTH=true` (default) and `FIREBASE_PROJECT_ID` is unset, `require_authenticated_user` fails closed with HTTP **`503`** (`missing_project_id_status: 503` verified live). `RETRIEVAL_REQUIRE_AUTH=false` only disables auth when explicitly opted in for local testing. |
| **Zero Trust of Client `userId`** | **PASS** | `HistoricalSearchRequest` enforces `ConfigDict(extra="forbid")`; body fields like `userId` fail Pydantic validation with HTTP **`422`**, and rate-limiting keys strictly use verified `principal.uid`. |
| **Error Hygiene & Garbage Rejection** | **PASS** | Rejects missing headers (`401`), non-`Bearer` schemes (`401`), malformed non-3-part JWTs before HTTPS cert fetch (`1.91 ms`, `401`), without echoing tokens or secrets. |

### Revoked-Token Verification & Performance Implications
- **Current Default (`RETRIEVAL_CHECK_REVOKED=false`):** Uses stateless public certificate verification (`0` remote Google Identity Toolkit API calls after cert cache warm-up; `< 2 ms` per request once certs are cached; zero Firebase service-account key file required). **Tradeoff:** An explicitly revoked Firebase session remains accepted by the API until its short-lived ID token naturally expires (`<= 1 hour`).
- **Optional Strict Mode (`RETRIEVAL_CHECK_REVOKED=true`):** Calls `firebase_admin.auth.verify_id_token(..., check_revoked=True)`. This guarantees immediate session-revocation rejection (`401`) at the cost of requiring Firebase Admin credentials on the host and adding a remote Google Identity Toolkit network check (`~50–150+ ms` additional latency + external network dependency per request).
- **Cold-Start Cert Latency Note:** First cold HTTPS fetch to `https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com` was measured at `2.854s` standalone (`requests.get`) and exceeded `10s` under initial cold TLS inside `verify_firebase_token` before certs cached. Pre-warming or keeping persistent uptime prevents cold timeouts for initial authenticated traffic.

---

## 3. Rate Limiting & Concurrency Audit (`_SlidingWindowLimiter`)

Inspected and tested `backend/retrieval_service/app.py`:

| Property | Observed Behavior |
| --- | --- |
| **Per-User Isolation** | Verified in `test_service.py`: exhausting quota (`6/min`) with `user-123` returns `429` while `user-456` continues receiving `200`. Key is strictly `principal.uid`. |
| **Window & Reset Behavior** | Sliding `60.0s` deque resets cleanly as timestamps expire past `ts - 60.0` (unit-tested at `t=0,1,2 -> 11s` reset and live burst `[200, 200, 200, 200, 200, 429, 429]` at limit `8/min`). |
| **Invalid Requests Behavior** | `422` schema errors and `401` invalid JWTs fail in dependencies *before* `_SlidingWindowLimiter`; invalid domain queries/filters reaching the handler (`400`) count against quota. *Note:* Pre-auth malformed tokens are fast-rejected (`1.91 ms`) before cert lookup, but reverse-proxy/edge IP throttling is recommended if exposed directly to the public internet. |
| **Memory Growth Control** | **Gap fixed:** Added `_prune_stale_locked(cutoff)` triggered above `max_buckets=2048` so inactive UID deques are evicted rather than accumulating indefinitely. |
| **Multi-Worker Limitation** | `_SlidingWindowLimiter` lives inside process memory. Running `uvicorn --workers N > 1` creates `N` independent limiters (multiplying effective rate limit by `N`) **and** multiplies RAM usage by `N` (~`1.6 GiB * N`). |
| **Single-Process Verdict** | **Sufficient for initial single-process (`--workers 1`) deployment**, because ASGI worker threads share `_SlidingWindowLimiter` (protected by `threading.Lock`) and share the single in-memory `CaseRetriever`. Multi-instance autoscaling later would require a lightweight shared quota store or per-instance budget adjustment. |

---

## 4. Resource, Latency & Concurrency Measurements (Live Uvicorn on `v2` Index)

Measured live via `audit_live_load.py` spawning real `uvicorn backend.retrieval_service.app:app --host 127.0.0.1 --port 18011` backed by `artifacts/v2/` (`43,744` documents, `540.71 MiB` on disk), sampling real child `WorkingSetSize` and `PeakWorkingSetSize` via Win32 `GetProcessMemoryInfo`:

### 4.1 Baseline CSR (`float16 @ float32` before optimization) vs CSC (`tocsc()` scatter after optimization)

| Metric / Concurrency | Before Audit Fix (`CSR` matmul) | **After Audit Fix (`CSC` scatter + `run_in_threadpool`)** |
| --- | ---: | ---: |
| Startup ready time (`GET /health` `index_ready=true`) | `5.828 s` | **`9.634 s`** *(includes `CSR -> CSC` transpose)* |
| Steady-state RSS after startup | `599.40 MiB` | **`728.77 MiB`** |
| Overall Peak RSS (startup through `20` clients) | **`3,261.95 MiB` (OOM risk)** | **`1,633.72 MiB`** *(startup peak only)* |
| **1 client** (`15` requests) — `p50` / `p95` / `p99` / RSS | `630.46` / `737.77` / `762.53 ms` · `862.71 MiB` peak | **`351.57` / `412.34` / `420.78 ms` · `732.68 MiB` RSS** (`2.83 rps`, `0` err) |
| **5 concurrent** (`25` requests) — `p50` / `p95` / `p99` / RSS | `820.73` / `1086.94` / `1098.14 ms` · `1,641.53 MiB` peak | **`528.03` / `650.03` / `682.96 ms` · `732.06 MiB` RSS** (`8.93 rps`, `0` err) |
| **10 concurrent** (`30` requests) — `p50` / `p95` / `p99` / RSS | `1215.35` / `2076.13` / `2122.74 ms` · `3,081.78 MiB` peak | **`770.22` / `1167.26` / `1175.71 ms` · `733.44 MiB` RSS** (`11.09 rps`, `0` err) |
| **20 concurrent** (`40` requests) — `p50` / `p95` / `p99` / RSS | `2258.26` / `3272.75` / `3358.74 ms` · `3,261.95 MiB` peak | **`1303.71` / `2275.90` / `2320.96 ms` · `737.54 MiB` RSS** (`11.50 rps`, `0` err) |
| Final steady-state RSS after `115+` searches | `506.82 MiB` | **`739.79 MiB`** *(zero memory leak)* |

Key observations:
- **Zero errors and zero timeouts** occurred across all `110` timed load requests (`1 + 5 + 10 + 20` concurrency batches), with `p99` at `20` concurrent clients (`2,320.96 ms`) remaining >5x below the frontend's `12,000 ms` request timeout.
- **No memory growth across repeated searches:** Process RSS moved from `728.77 MiB` at startup to `739.79 MiB` after 115+ queries.
- **Startup Peak Note:** While active search RSS stays ~`735 MiB`, converting `bm25_f16` from CSR to CSC at startup causes a temporary `~2s` spike to **`1,633.72 MiB`** when both matrices exist in memory. Therefore, a `1 GiB` container is insufficient without pre-saving CSC on disk.

---

## 5. API & Pagination Integrity Findings

Verified directly via `audit_live_load.py`, `audit_http_e2e.py`, and source review (`ranking.py`, `filters.py`, `retriever.py`, `app.py`, `historicalRetrievalService.ts`):

- **Deterministic Ordering & Tie-Breaking (`ranking.py:147`):** `np.lexsort((pos_doc_ids, -pos_scores))` orders strictly by descending `-float32` relevance score with secondary tie-break by ascending integer `doc_id`. Verified live on `Section 138 cheque dishonour` (`32,931` total matches): `repeat_identical=true`, `scores_monotonic_non_increasing=true`, `equal_score_ties_sorted_by_doc_id=true`.
- **Offset Pagination Integrity:** Verified live by requesting `top_k=10, offset=0`, `top_k=10, offset=10`, and `top_k=5, offset=20`: `merged_matches_full_25=true` (`25 / 25` unique `doc_id`s identically matching a single `top_k=25, offset=0` query — `0` duplicates, `0` skipped rows).
- **Input Limits & Schema Validation:** `HistoricalSearchRequest` enforces `extra="forbid"`, `query` 2..1500 chars (`422`), `top_k` 1..25 (`422`), `offset` 0..200 (`422`), `year_from <= year_to` (`422`), `mode` restricted to `bm25_prov | bm25`, plus runtime rejection of `bool top_k`, empty/stopword queries (`400`), and SQLite wildcard-only filters (`%%%%` -> `400`).
- **SQL Parameterisation (`filters.py` & `retriever.py`):** Every SQL query binds values exclusively via `?` placeholders; `LIKE` clauses escape `\`, `%`, `_` via `_escape_like()` with `ESCAPE '\'`.
- **CORS & Health Hygiene:** `OPTIONS` preflight returned `Access-Control-Allow-Origin: http://localhost:8080` for allowed origins and `null` for untrusted `https://untrusted.example.com`. `GET /health` returned only `{ compact_mode, court_provenance_counts, default_ranking_mode, index_ready, service, status, total_indexed_docs }` — exposing no filesystem paths, env vars, or project IDs.
- **Request Timeout Behavior:** Verified live HTTP client timeout (`0.005s` triggering `httpx.TimeoutException` without destabilizing Uvicorn) and unit-tested `AbortController` `TIMEOUT` error mapping in `historicalRetrievalService.test.ts`.

---

## 6. End-to-End Verification Evidence & Untested Scenarios

### What Was Executed & Verified Live
1. **Live FastAPI HTTP Scenarios (`audit_http_e2e.py` against `v2` Uvicorn instances):**
   - Missing `FIREBASE_PROJECT_ID` -> fail-closed HTTP `503`
   - Missing Authorization header, non-Bearer scheme, malformed non-JWT (`1.91 ms`), and forged RS256 JWT (`kid=fake`) -> HTTP `401`
   - Filtered query (`criminal`, `ipc_section=302`, `Verified Supreme Court`, `1990..2010`) -> `5 / 5` matched all criteria with `source_url=null`
   - Empty result query (`"zzzznonexistentlegaltermqqqq"`) -> `200` with `total_matches: 0, results: []`
   - Short query & inverted year range -> `422`
   - Burst rate limit (`limit=8/min`) -> `[200, 200, 200, 200, 200, 429, 429]`
   - Closed port (`18019`) -> `ConnectTimeout`
2. **Frontend Service Client Unit Tests (`historicalRetrievalService.test.ts`):**
   - Verified disabled feature gate (`DISABLED`), missing Firebase token gate (`UNAUTHENTICATED`), client short-query check (`BAD_REQUEST`), valid search parsing + `source_url: null` preservation, HTTP `503` (`SERVICE_UNAVAILABLE`), `429` (`RATE_LIMITED`), malformed JSON (`MALFORMED_RESPONSE`), `AbortError` (`TIMEOUT`), and XSS-safe `splitExcerptSegments()`.

### Untested Scenarios (Explicitly Blocked Locally)
- **Live Browser Interactive Flow (`Vite + Chrome + Firebase Sign-In -> FastAPI -> Result Cards`):**
  - `.env.local` contains only `['GEMINI_API_KEY', 'VERCEL_OIDC_TOKEN']`; no `VITE_FIREBASE_*` web app keys or test Firebase user credentials exist in the local workspace environment.
  - Because `src/App.tsx` gates all main routes behind `if (!currentUser) return <AuthPage />;`, interactive navigation to `Case Law Database -> Historical Judgment Search` in a real signed-in browser session could not be run without valid Firebase project credentials (and Chrome DevTools remote debugging `DevToolsActivePort` was also inactive when probed by the browser subagent).
  - *Required pre-public-release check:* Run 1 manual authenticated browser walkthrough on staging with real `VITE_FIREBASE_*`, `FIREBASE_PROJECT_ID`, `VITE_ENABLE_HISTORICAL_SEARCH=true`, and `VITE_HISTORICAL_RETRIEVAL_API_URL` configured, verifying live tab switching, token attachment, filters, Load More pagination, excerpts, and provenance pills.

---

## 7. Benchmark Limitations (`24`-Query Evaluation)

Reviewed `benchmark_v2_judgments.json`, `evaluate_benchmark_v2.py`, `PHASE_3D1_RETRIEVAL_INTEGRITY_REPORT.md`, and current `v2` evaluation metrics (`bm25_prov` with CSC optimization):
- **`v2` `bm25_prov` Current Benchmark Metrics:** `P@5 = 0.9833` (strict `0.9167`), `Recall@10 = 0.4812`, `MRR@10 = 1.0000`, `nDCG@10 = 0.7053`, `Coverage@10 = 1.0000`, `1` uncertain top-10 hit, mean latency **`94.8 ms`**.
- **Candidate-Pooling Limitation:** Relevance labels cover `322` pooled candidate pairs collected from top-5 depth across `hybrid`, `bm25`, `tfidf`, and `semantic_lsa` rankers rather than exhaustive annotation over all `43,744` judgments. Unpooled relevant judgments remain uncounted, and pooling favors systems similar to the pooling rankers.
- **Perfect `MRR@10 = 1.0000` Caution:** Achieving `1.0000` on all 24 curated queries indicates rank-1 matches cleanly align with canonical Indian statutory/factual formulations, **but** reflects a modest, clean 24-query sample (`4` categories × `6` queries) rather than noisy citizen layperson phrasing, spelling mistakes, or regional terminology. Do NOT advertise `MRR=1.0` publicly as universal accuracy.
- **Why `Recall@10` Is ~`0.48`:** Each query in `benchmark_v2_judgments.json` has `~11–15` pooled relevant cases (`sum(pos_pool) ≈ 13+`), so a `top_k=10` cutoff is mathematically capped below `~0.67–0.85` even for an oracle ranker. `Recall@10 = 0.4812` means `~5–7` of the pooled relevant judgments appear inside the top 10. (Uncollapsed pagination up to `offset + top_k = 225` mitigates single-page truncation for deep research.)
- **Practicality of `bm25_prov`:** With `P@5 = 0.9833`, `nDCG@10 = 0.7053`, `Coverage = 1.0000`, **`94.8 ms`** mean query latency, and elimination of `520.73 MiB` of redundant TF-IDF/LSA artifacts (`v1` `1,061 MiB` -> `v2` `540.71 MiB`), `bm25_prov` remains the most practical production configuration.
- **Further Evaluation Required Before Public Quality Claims:** Blind multi-annotator grading on `100+` real anonymized citizen & lawyer queries (measuring inter-annotator agreement / Cohen's $\kappa$, unseen synonym recall, and adversarial typo stress tests) without ranker pooling bias.

---

## 8. Recommended Initial Hosting Requirements

Based on actual measured runtime numbers (`728–740 MiB` steady-state RSS, `1,633.72 MiB` transient startup peak during `CSR -> CSC` conversion, `1.5–12 ms` auth / `~350–1,300 ms` HTTP latency under load):

- **Minimum Safe Persistent Container:** **2 GiB RAM, 2 vCPU, >= 2 GiB SSD/Volume** (leaves ~`414 MiB` headroom above the `1,633.72 MiB` startup peak and >`1.25 GiB` headroom during `737.54 MiB` steady-state 20-client load).
- **Recommended Margin for Production Comfort:** **4 GiB RAM, 2 vCPU** single-worker process (`uvicorn backend.retrieval_service.app:app --workers 1 --host 0.0.0.0 --port $PORT`).
- **Critical Topology Rules:**
  1. Run `--workers 1` (multiple OS workers multiply index RAM & isolate in-memory rate-limit counters).
  2. Configure health probe `/health` with startup grace period `>= 20s` (measured startup: `9.634s` + cert warmup) and require `"index_ready": true`.
  3. Put edge/platform IP rate limiting in front of the service to protect cold TLS/JWT checks against unauthenticated floods.

---

## 9. Exact Files Changed in Phase 3E.1

- `backend/ml/case_retrieval/retriever.py` — Converted `bm25_f16_matrix.npz` to CSC once at startup (`.tocsc()`) to prevent per-query dense matrix upcasting.
- `backend/ml/case_retrieval/ranking.py` — Added `sparse.isspmatrix_csc` column-scatter scoring path eliminating per-thread temporary `262 MiB` allocations.
- `backend/retrieval_service/config.py` — Added `check_revoked` (`RETRIEVAL_CHECK_REVOKED`, default `false`) setting.
- `backend/retrieval_service/auth.py` — Enforced `iss`, `sub`, `auth_time`, fail-fast JWT segment validation (`count(".") == 2`, `len <= 8192`), optional `firebase_admin` revocation check, and `run_in_threadpool` offloading.
- `backend/retrieval_service/app.py` — Offloaded `retriever.search` to `run_in_threadpool` and added stale-bucket pruning (`_prune_stale_locked`) to `_SlidingWindowLimiter`.
- `backend/retrieval_service/test_service.py` — Added regression tests for `iss` mismatch, missing `sub`, missing `FIREBASE_PROJECT_ID` (`503` fail-closed), `check_revoked`, per-user limiter isolation, limiter window reset + bucket pruning, and sequential pagination disjointness.
- `PHASE_3E1_DEPLOYMENT_READINESS_REPORT.md` *(new)* — This deployment-readiness audit report.

*(All Phase 3E frontend UI/client code, `v1` and `v2` binary indexes, Phase 3C/3C.2 outcome models, and Phase 3B analytics outputs were preserved untouched.)*

---

## 10. Post-Edit Verification & Test Results

All checks ran cleanly after the final code edit:

| Check | Scope & Condition | Outcome |
| --- | --- | --- |
| `python -m unittest backend.retrieval_service.test_service -v` | FastAPI auth (`401`/`503`/revocation/issuer), limiter, pagination, filters | **4 passed, 0 failed (`0.296s`)** |
| `python -m unittest backend.ml.case_retrieval.test_retrieval -v` | Retrieval unit + live `v2` integration tests | **9 passed, 0 failed (`10.337s`)** |
| `python -m unittest backend.ml.outcome_prediction.test_model -v` | Outcome prediction regression | **9 passed, 0 failed (`2.279s`)** |
| `python -m unittest backend.analytics.test_analytics -v` | Analytics pipeline regression | **5 passed, 0 failed (`0.083s`)** |
| `python -m backend.ml.case_retrieval.evaluate_benchmark_v2` | 24-query audited benchmark against CSC-backed `v2` | **`bm25_prov` `P@5=0.9833`, `nDCG@10=0.7053`, `94.8 ms` mean** |
| Live Uvicorn Load (`audit_live_load.py`, `v2` real index) | `1`, `5`, `10`, `20` concurrent clients (`110` search reqs), pagination, CORS | **0 errors, 0 timeouts, steady RSS `732–738 MiB` (`1,633.72 MiB` startup peak)** |
| Live HTTP Security/E2E (`audit_http_e2e.py`) | Real Uvicorn `503` missing config, `401` forged/garbage JWT, `200` filters/empty, `422`, `429` | **All assertions passed (`exit code 0`)** |
| `node --test --experimental-strip-types src/services/historicalRetrievalService.test.ts` | Client feature gate, auth token gate, error mapping, highlighting | **7 passed, 0 failed (`190.6 ms`)** |
| `npx tsc --noEmit` & `npm run build` | TypeScript check & Vite bundle (`2830` modules) | **Passed (`exit code 0`, built in `12.29s`)** |

---

## 11. Remaining Blockers Before Production Rollout

1. **Authenticated Browser E2E Check Required on Staging:** Verify live Firebase Auth login in Chrome against staging `VITE_FIREBASE_*` + `VITE_ENABLE_HISTORICAL_SEARCH=true` + hosted service URL (`VITE_HISTORICAL_RETRIEVAL_API_URL`) before enabling for public users.
2. **Provision Persistent `>= 2 GiB RAM` Host:** Configure `FIREBASE_PROJECT_ID`, `RETRIEVAL_CORS_ORIGINS` matching `https://nyaysathi.vercel.app` / active Vercel domain, `--workers 1`, and `/health` readiness check.
3. **Optional Pre-Saved CSC Optimization:** Saving `bm25_f16` on disk in CSC format in a future index build would eliminate the `1,633.72 MiB` startup `.tocsc()` spike so even `1 GiB` containers could host `v2` comfortably.

