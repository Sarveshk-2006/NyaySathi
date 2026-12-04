# PHASE 3F — NYAYSATHI STAGING DEPLOYMENT REPORT

**Status:** **PREPARED FOR STAGING — NOT DEPLOYED** *(Awaiting hosting provider approval, Docker image build verification on an active container daemon, and live staging Firebase/browser E2E testing.)*  
**Strict Boundaries Observed:** No hosting purchased, no service or frontend deployed, no Git commits/pushes made, Vercel production settings (`https://nyaysathi-seven.vercel.app`) untouched, and no credentials exposed.

---

## 1. Pre-Deployment Inspection Summary

| Inspection Target | Verified State |
| --- | --- |
| **Git Branch & Working Tree** | Branch `main` (`origin/main`); local Phase 3A–3F changes remain uncommitted pending user approval (`git status -s` verified). Zero binary index files or secrets staged/tracked (`git ls-files backend/ml/case_retrieval/` contains zero `.sqlite`/`.npz`/`.npy`/`.joblib`). |
| **`v2` Retrieval Index (`artifacts/v2/`)** | Exact size **`566,971,947` bytes (`540.71 MiB`)**: `corpus.sqlite` (`290,897,920` B), `bm25_f16_matrix.npz` (`274,717,722` B), `tfidf_vectorizer.joblib` (`806,875` B), `provision_matrix.npz` (`440,101` B), `provision_vectorizer.joblib` (`109,226` B), `benchmark_v2_report.json` (`18,687` B), `index_metadata.json` (`1,621` B), `bm25_meta.json` (`103` B). Both `v1` and `v2` binaries are excluded from Git via `.gitignore` and from Vercel via `.vercelignore`. |
| **Vercel Frontend & API Isolation** | Added `.vercelignore` excluding `backend/ml/case_retrieval/artifacts/`, `backend/retrieval_service/`, `backend/analytics/`, `backend/ml/outcome_prediction/`, `backend/uploaded_docs.db`, `.env*`, `node_modules/`, and `dist/` while preserving `vercel.json` (`dist` Vite SPA + `api/` serverless functions). |
| **Secret Safety** | `.env.local` and `backend/retrieval_service/.env.staging` are matched by `.gitignore` (`git check-ignore` verified); `.env.example`, `backend/.env.example`, and `backend/retrieval_service/.env.staging.example` contain zero secrets. |
| **Pinned Python Dependencies** | `backend/retrieval_service/requirements.txt` pinned cleanly to tested runtime versions (`fastapi==0.115.0`, `uvicorn[standard]==0.30.6`, `pydantic==2.12.5`, `google-auth==2.42.1`, `requests==2.32.5`, `firebase-admin==7.1.0`, `scikit-learn==1.8.0`, `joblib==1.5.2`, `pandas==2.3.3`, `numpy==2.4.2`, `scipy==1.16.3`). |
| **Docker CLI Status** | `docker.exe` CLI (`29.5.3`) and `docker compose config` validated `docker-compose.yml` cleanly (`exit code 0`), but local Windows Docker Desktop engine (`dockerDesktopLinuxEngine`) was stopped during this session so `docker build` could not run locally. |

---

## 2. Deployment Architecture

```
[ Browser Client (Vercel SPA: https://nyaysathi-seven.vercel.app or Staging Preview) ]
   |
   |-- Existing portals/APIs (/api/* serverless, Firestore, Outcome Prediction, Analytics) -> Unchanged
   |
   |-- When VITE_ENABLE_HISTORICAL_SEARCH=true + user signed into Firebase:
   |   POST <VITE_HISTORICAL_RETRIEVAL_API_URL>/api/historical-cases/search
   |   Headers: Authorization: Bearer <Firebase ID Token>
   v
[ Reverse Proxy / Platform TLS Termination (Edge IP rate limiting recommended) ]
   v
[ Single-Worker Persistent Container: uvicorn --workers 1 --no-access-log ]
   |-- Auth Guard: google.oauth2.id_token (or firebase_admin if RETRIEVAL_CHECK_REVOKED=true)
   |-- Rate Limiter: per-UID in-memory sliding window with stale bucket pruning
   |-- Threadpool Execution: CaseRetriever (`v2` CSC scatter) + SQLite (?mode=ro)
   |-- Telemetry: Safe JSON stdout logs (no tokens, emails, IPs, or raw queries)
   v
[ Persistent Read-Only Volume Mount: /data/retrieval_v2 (540.71 MiB v2 index) ]
```

### Container Artifacts Prepared
- `backend/retrieval_service/Dockerfile`: Non-root user (`appuser`, UID `10001`), Python `3.12-slim`, minimal runtime copy (no `artifacts/` baked in unless mounted at `/data/retrieval_v2`), `--workers 1`, `--no-access-log`, `--timeout-graceful-shutdown 15`, and built-in Python `HEALTHCHECK` verifying `GET /health` returns HTTP `200` and `index_ready === true` (`--start-period=25s`).
- `backend/retrieval_service/docker-compose.yml`: Binds `../../backend/ml/case_retrieval/artifacts/v2:/data/retrieval_v2:ro`, sets `mem_reservation: 2g`, `mem_limit: 4g`, `cpus: 2.0`, `restart: unless-stopped`, `stop_grace_period: 20s`, optional `.env.staging` (`required: false`), and matching `healthcheck`.
- `.dockerignore`: Keeps build context clean by excluding `node_modules`, `dist`, `.git`, `src`, `api`, `artifacts`, `*.csv`, and `.env*`.
- `backend/retrieval_service/logging_config.py` + `app.py`: Structured JSON logging (`startup_ready`, `startup_degraded`, `http_request`, `historical_search`, `shutdown`, `unhandled_error`) with Bearer token & email scrubbing, never logging raw queries, client IPs, or `Authorization` headers.

---

## 3. Required Hosting Resources & Provider Cost Context

### Measured Sizing Baseline (from Phase 3E.1 Live `v2` Benchmark)
- Startup ready time: `9.634s` (loads `540.71 MiB` index and transposes `bm25_f16` CSR -> CSC in memory).
- Startup peak RSS: **`1,633.72 MiB`**; steady-state RSS across `1..20` concurrent clients: **`728.77–737.54 MiB`**.
- **Required Instance Spec:** Minimum **2 GiB RAM** (`4 GiB` RAM preferred), **2 vCPU**, **`>= 2 GiB` persistent SSD/volume** attached read-only at `/data/retrieval_v2`. Do NOT scale via `--workers > 1` within a single container without multiplying RAM.

### Cost Reference Note (No Provider Selected or Purchased)
Exact billing depends on the hosting provider you approve. Based on public third-party pricing summaries (verify directly on the vendor pricing page before provisioning):
- **Fixed always-on PaaS containers (e.g., Render Web Services model):** ~\$25/month for a 2 GB RAM / 1 vCPU tier, and ~\$85/month for a 4 GB RAM / 2 vCPU tier (avoids `~9.6s` cold starts by staying warm 24/7).
- **Scale-to-zero serverless containers (e.g., Google Cloud Run request-based model):** Pay-per-use (~`\$0.000024/vCPU-second` and `\$0.0000025/GiB-second` above free-tier allowances); inexpensive at low sporadic staging traffic, though cold starts incur the `~9.6s` index load + `CSR -> CSC` peak unless `min-instances=1` is configured.

---

## 4. Configuration & Authentication Setup Checklist

### 4.1 Standalone Retrieval Container (`backend/retrieval_service/.env.staging` or platform env)
Never commit `.env.staging` or paste secrets into chat or Git:

1. **`FIREBASE_PROJECT_ID`**: Set to the exact Firebase Project ID matching the Vercel frontend (`VITE_FIREBASE_PROJECT_ID`).
2. **`RETRIEVAL_REQUIRE_AUTH`**: Keep strictly **`true`**.
3. **Revocation Mode (`RETRIEVAL_CHECK_REVOKED`)**:
   - Default **`false`**: Uses stateless Google public X.509 certificate verification (zero service-account JSON required; revoked tokens remain valid until <= 1 hr expiry).
   - Set **`true`** *only* if immediate revocation enforcement is required: mount service-account credentials securely via workload identity (Cloud Run IAM service account) or secret volume `GOOGLE_APPLICATION_CREDENTIALS=/secrets/firebase-adminsdk.json`.
4. **`RETRIEVAL_CORS_ORIGINS`**: Set comma-separated allowed origins (no `*`), e.g.:
   - Staging/Prod: `https://nyaysathi-seven.vercel.app` (plus your explicit Vercel staging preview URL if applicable).
5. **`RETRIEVAL_ARTIFACTS_DIR`**: `/data/retrieval_v2` (persistent volume containing the 8 `v2` index files).
6. **`RETRIEVAL_RATE_LIMIT_PER_MIN`**: `40` (single-process sliding window).
7. **`RETRIEVAL_JSON_LOGS`**: `true`.

### 4.2 Frontend Staging / Preview Environment (Vercel Preview Scope Only — Do Not Alter Prod Yet)
1. **`VITE_HISTORICAL_RETRIEVAL_API_URL`**: `https://<approved-staging-retrieval-host>` (HTTPS, no trailing slash).
2. **`VITE_ENABLE_HISTORICAL_SEARCH`**: Set **`true`** in **Preview** (staging) environment only; leave **`false`** in Production until staging verification passes.
3. Ensure existing **`VITE_FIREBASE_*`** variables match `FIREBASE_PROJECT_ID`.

---

## 5. Security Review & Verified Post-Edit Test Evidence

### Security Review Highlights
- Fail-closed authentication (`503` if `FIREBASE_PROJECT_ID` missing; `401` on missing/malformed/wrong-issuer/expired/forged JWTs).
- Rejects client-supplied `userId` (`extra="forbid"`, `422`).
- Strict structured JSON logs (`test_structured_json_logs_never_leak_secrets_or_queries` verified Bearer tokens, emails, and confidential query strings never appear in stdout JSON events).
- Non-root container user (`appuser`), docs disabled (`docs_url=None`), `.vercelignore` + `.dockerignore` + `.gitignore` aligned.

### Executed Tests (All Run After Final Phase 3F Code Edits)

| Verification Command / Check | Scope | Result |
| --- | --- | --- |
| `python -m unittest backend.retrieval_service.test_service -v` | Auth (`401`/`503`/revocation/`iss`), limiter isolation & pruning, pagination, `503` degraded, **JSON log secret/PII redaction** | **5 passed, 0 failed (`0.342s`)** |
| `python -m unittest backend.ml.case_retrieval.test_retrieval -v` | Synthetic `v2` build + live `v2` `CaseRetriever` integration tests | **9 passed, 0 failed (`11.282s`)** |
| `python -m unittest backend.ml.outcome_prediction.test_model -v` | Phase 3C/3C.2 outcome prediction regression | **9 passed, 0 failed (`2.576s`)** |
| `python -m unittest backend.analytics.test_analytics -v` | Phase 3B analytics regression | **5 passed, 0 failed (`0.062s`)** |
| `node --test --experimental-strip-types src/services/historicalRetrievalService.test.ts` | Client feature flag gate, Firebase token gate, error mapping, highlighting | **7 passed, 0 failed (`176.8 ms`)** |
| `npx tsc --noEmit` & `npm run build` | TypeScript compilation & Vite production bundle (`2830` modules) | **Passed (exit `0`, built in `12.35s`)** |
| `docker compose -f backend/retrieval_service/docker-compose.yml config` | Compose schema, volume mount, memory limits, and healthcheck syntax | **Passed (exit `0`)** |
| `git check-ignore -v backend/retrieval_service/.env.staging backend/retrieval_service/.env.staging.example` | Secret env exclusion vs template inclusion | **Verified** |

---

## 6. Actual Deployment Status & Unexecuted Staging Verification

- **Actual Deployment Status:** **NOT DEPLOYED.** Container build files, JSON logging, `.vercelignore`, and environment templates are ready in the workspace; no remote host or Vercel preview/production deployment was executed.
- **Staging Verification Tests NOT Yet Executed (Blocked on Approved Staging Host & Firebase Staging Credentials):**
  - Docker container build (`docker compose build`) and containerized `/health` + SIGTERM restart verification *(Docker Desktop daemon stopped locally)*
  - Live staging Firebase browser sign-in (`AuthPage` -> `CaseLawDatabase` -> `HistoricalJudgmentSearch`)
  - Authenticated browser end-to-end historical search, filter, and Load More pagination
  - Live invalid/expired Firebase token rejection in browser session
  - Live staging container restart & `/data/retrieval_v2` index reload test
  - Live staging concurrency smoke test & frontend service-unavailable fallback toggle

---

## 7. Files Created or Modified in Phase 3F

- Created: `.vercelignore` — Excludes large retrieval index artifacts (`v1` & `v2`), retrieval service code, local DBs, and build caches from Vercel deploys.
- Created: `.dockerignore` — Excludes frontend sources, git history, `artifacts/`, CSVs, and env secrets from container build contexts.
- Created: `backend/retrieval_service/logging_config.py` — Safe JSON stdout formatter with regex/field scrubbing for tokens, emails, IPs, and queries.
- Created: `backend/retrieval_service/Dockerfile` — Non-root single-worker ASGI container (`--workers 1 --no-access-log`) with `/health` check and graceful shutdown timeout.
- Created: `backend/retrieval_service/docker-compose.yml` — Staging container definition (`2 GiB` reserved / `4 GiB` limit, read-only `v2` mount, `unless-stopped` restart, healthcheck).
- Created: `backend/retrieval_service/.env.staging.example` — Non-secret staging environment template.
- Modified: `.gitignore` — Excludes `.env.staging` while allowing `!backend/retrieval_service/.env.staging.example`.
- Modified: `backend/retrieval_service/requirements.txt` — Exact pinned versions matching tested runtime (including `firebase-admin==7.1.0`).
- Modified: `backend/retrieval_service/config.py` & `backend/retrieval_service/app.py` — Added `RETRIEVAL_JSON_LOGS` flag, HTTP request telemetry middleware, startup/shutdown events, and search metrics without PII/secrets.
- Modified: `backend/retrieval_service/test_service.py` — Added `test_structured_json_logs_never_leak_secrets_or_queries`.
- Created: `PHASE_3F_STAGING_DEPLOYMENT_REPORT.md` — This controlled staging preparation report.

---

## 8. Remaining Blockers

1. **User Approval Required for Hosting Provider & Git Operations:** Select/approve staging container provider (`>= 2 GiB RAM` persistent storage/volume) and approve Git commit/push when ready.
2. **Container Build Verification:** Start Docker Desktop locally (or run CI container build) to verify `docker compose -f backend/retrieval_service/docker-compose.yml up --build` against mounted `v2` artifacts.
3. **Provision Staging Secrets & Run Live Staging Checklist:** Configure `FIREBASE_PROJECT_ID` on staging host and `VITE_ENABLE_HISTORICAL_SEARCH=true` + `VITE_HISTORICAL_RETRIEVAL_API_URL` on Vercel **Preview** (never Production yet), then execute all Section 4 staging smoke checks before promoting to production.

