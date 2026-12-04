# PHASE 3G — GOOGLE CLOUD RUN DEPLOYMENT PREPARATION REPORT

**Target Hosting Platform:** Google Cloud Run (`asia-south1` / Mumbai)  
**Preparation Status:** **READY FOR CONTROLLED TEST DEPLOYMENT UPON APPROVAL — NOT DEPLOYED**  
**Strict Boundaries Observed:** No Google Cloud project or resources created, no billing enabled, no container deployed, no Git commit/push made, Vercel production (`https://nyaysathi-seven.vercel.app`) untouched, and no secrets committed or exposed.

---

## 1. Files Created or Modified

| File | Change Type | Purpose |
| --- | --- | --- |
| [`backend/ml/case_retrieval/index_builder.py`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/ml/case_retrieval/index_builder.py) | Modified | Emits `artifact_checksums.json` (`size_bytes` + `sha256` per runtime file) on every build for startup verification. |
| [`backend/ml/case_retrieval/retriever.py`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/ml/case_retrieval/retriever.py) | Modified | Added `verify_index_artifacts()` (completeness + SHA-256 verification before loading `.joblib`/SQLite) and deterministic `del raw_bm25; gc.collect()` after CSR -> CSC conversion. |
| [`backend/ml/case_retrieval/artifacts/v2/artifact_checksums.json`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/ml/case_retrieval/artifacts/v2/artifact_checksums.json) | Created | Signed SHA-256 & byte-size manifest for the 7 runtime `v2` artifacts (`bm25_f16_matrix.npz`, `corpus.sqlite`, etc.). |
| [`backend/retrieval_service/app.py`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/retrieval_service/app.py) | Modified | Added `GET /ready` probe endpoint returning HTTP `200` when `retriever` is initialized and HTTP `503` when unavailable. |
| [`backend/retrieval_service/Dockerfile`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/retrieval_service/Dockerfile) | Modified | Packaged verified `v2` runtime index read-only at `/app/data/retrieval_v2`, updated `HEALTHCHECK` to `/ready`, single Uvicorn worker, `${PORT:-8000}` binding. |
| [`.dockerignore`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/.dockerignore) | Modified | Excluded `v1` index artifacts, raw benchmarks (`v2/benchmark_v2_report.json`), `src/`, `api/`, `dist/`, `.env*`, and `*.csv` while keeping `v2` runtime bundle included. |
| [`backend/retrieval_service/docker-compose.yml`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/retrieval_service/docker-compose.yml) | Modified | Aligned with packaged `/app/data/retrieval_v2`, `mem_limit: 2g`, `cpus: 1.0`, and `/ready` healthcheck. |
| [`backend/retrieval_service/.env.staging.example`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/retrieval_service/.env.staging.example) | Modified | Aligned `RETRIEVAL_ARTIFACTS_DIR=/app/data/retrieval_v2`. |
| [`backend/retrieval_service/cloudrun.service.yaml`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/retrieval_service/cloudrun.service.yaml) | Created | Declarative Cloud Run Knative manifest (`asia-south1`, `1` vCPU, `2Gi`, `minScale=0`, `maxScale=1`, `containerConcurrency=1`, `/ready` startupProbe, `/health` livenessProbe). |
| [`backend/ml/case_retrieval/test_retrieval.py`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/ml/case_retrieval/test_retrieval.py) | Modified | Added `verify_index_artifacts` verification & tamper/corruption rejection tests on synthetic and built `v2` indexes. |
| [`backend/retrieval_service/test_service.py`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/retrieval_service/test_service.py) | Modified | Added `GET /ready` (`200`/`503`) readiness probe tests and Cloud Run `/app/data/retrieval_v2` `RETRIEVAL_ARTIFACTS_DIR` env tests. |
| `PHASE_3G_CLOUD_RUN_PREPARATION_REPORT.md` | Created | This deployment preparation report. |

---

## 2. Final Dockerfile and Build Context

- **Build Context:** Repository root (`d:\Nyay-Sathi\citizen-legal-buddy-main`), invoked via:
  `docker build -f backend/retrieval_service/Dockerfile -t <IMAGE_URI> .`
- **What `.dockerignore` Excludes:** `.git`, `.github`, `.vercel`, `.venv`, `node_modules`, `dist`, `src`, `public`, `api`, `backend/analytics`, `backend/ml/outcome_prediction`, `backend/uploaded_docs.db`, all `v1` index binaries (`backend/ml/case_retrieval/artifacts/*.sqlite|*.npz|*.npy|*.joblib|*.json`), non-runtime `v2` benchmark JSONs, `.env*`, `*.csv`, `*.log`, `*.md`.
- **Final `backend/retrieval_service/Dockerfile` Highlights:**
  - Base: `python:3.12-slim` with `PYTHONPATH=/app`, `RETRIEVAL_ARTIFACTS_DIR=/app/data/retrieval_v2`, `RETRIEVAL_JSON_LOGS=true`.
  - Installs strictly pinned wheels from `backend/retrieval_service/requirements.txt` (`scikit-learn==1.8.0`, `joblib==1.5.2`, `numpy==2.4.2`, `scipy==1.16.3`, `fastapi==0.115.0`, `uvicorn[standard]==0.30.6`, `google-auth==2.42.1`, `firebase-admin==7.1.0`, etc.).
  - Copies only `backend/ml/case_retrieval/` runtime modules (`cleaning.py`, `config.py`, `data_loader.py`, `explainability.py`, `filters.py`, `ranking.py`, `retriever.py`), `backend/retrieval_service/` runtime modules, and `backend/ml/case_retrieval/artifacts/v2/`.
  - Marks `/app/data/retrieval_v2` strictly read-only (`chmod 0555` directory, `chmod 0444` files) and executes as non-root `appuser` (`UID 10001`).
  - Entrypoint honors Cloud Run's dynamic `$PORT`:
    `exec uvicorn backend.retrieval_service.app:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1 --no-access-log --timeout-graceful-shutdown 15`

---

## 3. Index Packaging and Integrity Verification

- **Packaged `v2` Files Only (`540.69 MiB` runtime payload, excluding `v1`'s `1,061 MiB`, `879 MB` raw CSV, and `benchmark_v2_report.json`):**
  - `corpus.sqlite` (`290,897,920` B) — SHA-256 `4b60f567405282c3ea1156360a9ff9f6c34c73d09a0d6c5ac8ebd2d83e2b799d`
  - `bm25_f16_matrix.npz` (`274,717,722` B) — SHA-256 `42b8850119c00556a42eb44b36160e56625825983d069521c957c616ee87bdb3`
  - `tfidf_vectorizer.joblib` (`806,875` B) — SHA-256 `17115fcde8f0bbbd47bf4307ff6c5f28353450c0969da22fcdce26598fba3692`
  - `provision_matrix.npz` (`440,101` B) — SHA-256 `4f5662afd5b1c24d5c411d86b26657a281f7ef42a1021573619aec98c60b1b7f`
  - `provision_vectorizer.joblib` (`109,226` B) — SHA-256 `7095310c226de80eafd4b8e543f175a85dc0eb97801c2dbe948c6a880fc631a5`
  - `index_metadata.json` (`1,621` B) & `bm25_meta.json` (`103` B) + `artifact_checksums.json`
- **Startup Verification Flow (`verify_index_artifacts()`):**
  - Runs automatically inside `CaseRetriever.__init__` before opening SQLite (`?mode=ro`) or calling `joblib.load()`.
  - Measured SHA-256 verification duration across the full `540.71 MiB` bundle: **`0.948 s`**.
  - Missing, empty, size-mismatched, or hash-mismatched artifacts fail fast with `FileNotFoundError` / `ValueError`, causing `app.state.retriever = None` and **`GET /ready` returning HTTP `503`** so Cloud Run never routes traffic to a broken revision.
- **Resulting Image Size & Startup Tradeoffs:**
  - Estimated total uncompressed container image size: **`~1.1–1.3 GiB`** (`python:3.12-slim` + Python ML dependencies + `~541 MiB` packaged `v2` index; compressed registry transfer typically smaller, exact layer size requires `docker build`).
  - Why image-packaged over FUSE/Cloud Storage: zero runtime network mount charges, zero per-file remote read stalls, atomic versioned rollbacks, and SQLite runs directly against local container filesystem.
  - Cloud Run startup cold time includes ~`0.95s` SHA-256 audit + ~`9.6s` load/CSC transpose (`~10–13s` total on 1 vCPU with startup CPU boost enabled); mitigated cleanly via `startupProbe` on `/ready`.

---

## 4. Environment Variable Documentation

### Backend (Cloud Run Runtime Env Vars)

| Variable | Required | Recommended Value | Notes |
| --- | --- | --- | --- |
| `FIREBASE_PROJECT_ID` | **Yes** | Your Firebase Project ID (matching Vercel) | Verified in `auth.py` against token `aud` and `iss` (`https://securetoken.google.com/<id>`). Service fails closed (`503`) if omitted. |
| `RETRIEVAL_CORS_ORIGINS` | **Yes** | `https://nyaysathi-seven.vercel.app` | Comma-separated origins (include staging Vercel preview URL during staging). Wildcard `*` disallowed. |
| `RETRIEVAL_ARTIFACTS_DIR` | Yes (defaulted in Dockerfile) | `/app/data/retrieval_v2` | Points to read-only packaged `v2` directory. |
| `RETRIEVAL_REQUIRE_AUTH` | Yes | `true` | Never disable in staging or production. |
| `RETRIEVAL_CHECK_REVOKED` | No (`false` default) | `false` initially | If set `true`, Cloud Run uses its attached Service Account via **Application Default Credentials (ADC)** automatically (no JSON key file needed), adding ~50–150+ ms Identity Toolkit RPC latency. |
| `RETRIEVAL_RATE_LIMIT_PER_MIN` | No | `40` | In-memory sliding window per verified Firebase UID (works accurately with `--workers 1` & `maxScale: 1`). |
| `RETRIEVAL_JSON_LOGS` | No | `true` | Emits single-line structured JSON compatible with Cloud Logging (`stdout`). |

### Frontend (Vercel Preview First; Do Not Enable in Prod Until Tested)

| Variable | Initial Prod | Staging / After Verification | Purpose |
| --- | --- | --- | --- |
| `VITE_ENABLE_HISTORICAL_SEARCH` | `false` (keep disabled) | `true` (Preview first) | Enables **Historical Judgment Search (Jud-IPL)** tab requests cleanly in [`env.ts`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/src/config/env.ts). |
| `VITE_HISTORICAL_RETRIEVAL_API_URL` | unset | `https://<cloud-run-service-url>` | Cloud Run HTTPS URL (no trailing slash). Existing Vercel APIs (`/api/*`), Outcome Prediction, and Analytics stay untouched. |

---

## 5. Proposed Cloud Run Configuration (`backend/retrieval_service/cloudrun.service.yaml`)

| Parameter | Configuration | Rationale & Memory Assessment |
| --- | --- | --- |
| **Region** | `asia-south1` (Mumbai) | **Tier 1** Google Cloud Run pricing region closest to Indian users / Vercel traffic. |
| **CPU & Startup Boost** | `1 vCPU`, `startup-cpu-boost: true` | Lowest-cost compute; boost accelerates the ~10s index load & CSC transpose on cold starts. |
| **Memory** | **`2Gi` initial test** | **CRITICAL CAVEAT:** Measured steady-state RSS is **`~733 MiB`**, **but** one-time startup `CSR -> CSC` transpose peaks at **`1,633.72 MiB`**, leaving **`~414 MiB`** margin inside `2 GiB`. Explicit `gc.collect()` now frees CSR immediately after load; however, if OOM occurs under concurrent bursts or library overhead, **upgrade immediately to `4Gi`** (or pre-save CSC on disk in a future index release to drop startup peak below `900 MiB`). |
| **Scaling** | `minScale: 0`, `maxScale: 1` | Zero idle instance charges at `minScale=0`; `maxScale=1` preserves single-instance in-memory rate limiting & strict budget predictability. |
| **Concurrency & Timeout** | `containerConcurrency: 1`, `timeoutSeconds: 60` | Forces 1 search request per instance initially during 2 GiB verification, preventing multi-request memory overlap. Matches `--workers 1` inside Uvicorn. |
| **Billing Mode** | Request-based (`cpu-throttling: true`) | CPU billed only during startup + active requests (plus probe execution). |
| **Probes** | `startupProbe` -> `GET /ready` (`503` until ready); `livenessProbe` -> `GET /health` | Prevents Cloud Run from routing user searches before SHA-256 checks and CSC transpose finish. |

---

## 6. Security and Firebase Authentication Review

- **Token Verification Preserved:** Enforces RS256 signature verification against Google certs (`google.oauth2.id_token.verify_firebase_token`), exact `aud == FIREBASE_PROJECT_ID`, exact `iss == https://securetoken.google.com/<FIREBASE_PROJECT_ID>`, non-empty `sub`, `iat`/`exp` expiration, `auth_time` sanity, and fail-fast malformed JWT rejection (`1.91 ms`).
- **IAM / Service Account Hygiene:** Zero JSON keys committed or baked into the container image; if `RETRIEVAL_CHECK_REVOKED=true` is later desired, bind Cloud Run to a dedicated minimal runtime Service Account (`--service-account=...`) relying solely on Google ADC.
- **CORS, Validation & Logging:** Restricted CORS to explicit frontend origin (`RETRIEVAL_CORS_ORIGINS`), `extra="forbid"` rejects client `userId` spoofing (`422`), rate limiter isolates per verified UID, and `SafeJsonFormatter` strips Bearer tokens/emails while logging zero query strings or client IP addresses.

---

## 7. Free-Tier and Potential Cost Analysis (Accessed `2026-12-04`)

> **Important:** Google Cloud requires an **active Cloud Billing account** linked to your project to use Cloud Run and Artifact Registry, even when usage remains within monthly free-tier allowances. **Nothing is guaranteed free**, especially when artifact storage or active traffic exceeds free quotas or upgrades to `4 GiB`.

| Google Cloud Service | Verified Free Tier Rules (`2026-12-04`) | Beyond Free Tier & Expected Impact for This Deployment |
| --- | --- | --- |
| **Cloud Run (`asia-south1`, Tier 1, request-based)** | Aggregated per billing account/month: **180,000 vCPU-seconds**, **360,000 GiB-seconds**, **2,000,000 requests** ([Cloud Run Pricing](https://cloud.google.com/run/pricing)). *(Note: `180,000` GiB-sec with 2 GiB ≈ `90,000`–`180,000` active seconds/month of 1 vCPU / 2 GiB usage; cold starts + startup probes also consume billed CPU/GiB-seconds.)* | Exceeding free tier bills per active vCPU-second and GiB-second (upgrading `2 GiB` -> `4 GiB` doubles GiB-second consumption per second of active runtime). Tier 1 (`asia-south1`) uses baseline pricing rather than Tier 2 rates. |
| **Artifact Registry** | **0.5 GiB-month** storage free per billing account; ingress is free ([Artifact Registry Pricing](https://cloud.google.com/artifact-registry/pricing)). | Because the packaged `v2` container image (`~541 MiB` index + Python deps) exceeds `0.5 GiB`, Artifact Registry storage will **exceed the 0.5 GiB free tier** (~`\$0.10/GiB-month` over `0.5 GiB`, i.e., **a few cents per month** if stale image digests are pruned so only 1–2 revisions remain). Note that pushing/deploying to Cloud Run in the **same region (`asia-south1`)** incurs no intra-region transfer fee; pulling images outside Google Cloud triggers egress billing. |
| **Cloud Logging** | First **50 GiB/project/month** log ingestion free, 30-day retention included ([Cloud Observability / Logging Pricing](https://cloud.google.com/stackdriver/pricing)). | Low-volume redacted JSON logs (`~200 bytes/req`) fit well within 50 GiB/month for controlled staging/early use unless flooded externally. `$0.50/GiB` above 50 GiB. |
| **Network Egress** | Ingress to Cloud Run is free; limited outbound internet free tier applies depending on origin region (`1 GiB/mo` standard North America allowance noted; verify India `asia-south1` internet egress table directly before heavy traffic) ([Cloud Run Networking / Pricing](https://cloud.google.com/run/pricing)). | Outbound search JSON payloads (`~5–15 KB/search`) from `asia-south1` to browser clients count toward Internet Data Transfer egress beyond free limits. |
| **Cloud Build (if building remotely)** | Cloud Build offers limited daily free build minutes; building locally + pushing only deltas uses zero Cloud Build minutes, though remote builds are optional convenience. | Avoid repeated redundant full builds of the `541 MiB` index layer (keep `COPY .../artifacts/v2/` cleanly ordered or build sparingly). |

### Mandatory Cost Safeguards Before Enabling Any Deployment
1. **Billing Budget Alerts Are NOT Hard Caps by Default:** Standard Cloud Billing budgets send email/PubSub notifications at 50%/90%/100% thresholds and **do not stop Cloud Run traffic or charges automatically** ([Create Budgets](https://cloud.google.com/billing/docs/how-to/budgets)). Check Google Cloud's native **Cloud Run Budget Spend Caps** option or configure a Pub/Sub billing-kill webhook if hard automatic shutdown is desired.
2. **Immediate Disable / Delete Commands:**
   - **Stop all traffic cleanly:** `gcloud run services update nyaysathi-historical-retrieval --region=asia-south1 --no-traffic` or remove unauthenticated invoker (`--no-allow-unauthenticated`).
   - **Delete service & image completely:** `gcloud run services delete nyaysathi-historical-retrieval --region=asia-south1` and `gcloud artifacts repositories delete nyaysathi --location=asia-south1`.

---

## 8. Validation Results (All Executed After Final Edits)

| Check Command | Outcome |
| --- | --- |
| `python -m unittest backend.retrieval_service.test_service -v` | **5 passed, 0 failed (`0.956s`)** — includes `GET /ready` `200`/`503`, `RETRIEVAL_ARTIFACTS_DIR` resolution, auth, limiter, pagination, JSON log redaction. |
| `python -m unittest backend.ml.case_retrieval.test_retrieval -v` | **9 passed, 0 failed (`11.759s`)** — includes synthetic + live `v2` SHA-256 verification and corruption rejection. |
| `python -m unittest backend.ml.outcome_prediction.test_model -v` | **9 passed, 0 failed (`5.493s`)** |
| `python -m unittest backend.analytics.test_analytics -v` | **5 passed, 0 failed (`0.120s`)** |
| `node --test --experimental-strip-types src/services/historicalRetrievalService.test.ts` | **7 passed, 0 failed (`160.1 ms`)** |
| `npx tsc --noEmit` & `npm run build` | **Passed (`exit 0`, built in `11.89s`)** |
| `docker compose -f backend/retrieval_service/docker-compose.yml config` | **Passed (`exit 0`)** |
| **Local `docker build` / container run** | **NOT RUN** — Docker Desktop Linux daemon (`dockerDesktopLinuxEngine`) was stopped locally; container image build and live Cloud Run `/ready` probe inside Docker remain unverified locally. |

---

## 9. Remaining Blockers

1. **Docker Build & Local Container Test Pending:** Start Docker Desktop (or run in Cloud Shell/CI) to execute `docker build -f backend/retrieval_service/Dockerfile` and verify actual image size + `/ready` inside container under `--memory=2g --cpus=1`.
2. **No Approved GCP Project / Billing Account / Deploy Authorization Yet:** Cloud Run deployment and Artifact Registry setup were intentionally withheld per Phase 3G stop rules.
3. **2 GiB vs 4 GiB Stability Verification Under Real Cold Start:** Must test real cold start inside Cloud Run `asia-south1` (`2Gi` initial config, `concurrency=1`); promote to `4Gi` if Cloud Run memory metrics approach 85%+.
4. **Live Browser Staging Walkthrough Pending:** Must run 1 end-to-end authenticated Firebase sign-in search from Vercel Preview (`VITE_ENABLE_HISTORICAL_SEARCH=true`) against the live Cloud Run URL before switching production to `true`.

---

## 10. Exact Manual Deployment Steps (For Later Approved Deployment)

> **Do NOT execute until you approve GCP billing/project setup.**

1. **Authenticate & set project:**
   ```bash
   gcloud auth login
   gcloud config set project <YOUR_GCP_PROJECT_ID>
   gcloud services enable run.googleapis.com artifactregistry.googleapis.com cloudbilling.googleapis.com
   ```
2. **Create Billing Budget Alert (`<= \$5` or desired threshold):** Configure in Google Cloud Console -> Billing -> Budgets & alerts (enable Spend Cap or Pub/Sub notifications).
3. **Create regional Artifact Registry repo in Mumbai (`asia-south1`) and build/push container:**
   ```bash
   gcloud artifacts repositories create nyaysathi --repository-format=docker --location=asia-south1
   gcloud auth configure-docker asia-south1-docker.pkg.dev
   docker build -f backend/retrieval_service/Dockerfile -t asia-south1-docker.pkg.dev/<YOUR_GCP_PROJECT_ID>/nyaysathi/historical-retrieval:v2 .
   docker push asia-south1-docker.pkg.dev/<YOUR_GCP_PROJECT_ID>/nyaysathi/historical-retrieval:v2
   ```
4. **Deploy to Cloud Run (`asia-south1`, `2Gi`, `1` vCPU, `min=0`, `max=1`, `concurrency=1`):**
   ```bash
   gcloud run deploy nyaysathi-historical-retrieval \
     --image=asia-south1-docker.pkg.dev/<YOUR_GCP_PROJECT_ID>/nyaysathi/historical-retrieval:v2 \
     --region=asia-south1 \
     --platform=managed \
     --allow-unauthenticated \
     --port=8000 \
     --cpu=1 \
     --memory=2Gi \
     --min-instances=0 \
     --max-instances=1 \
     --concurrency=1 \
     --timeout=60 \
     --cpu-throttling \
     --startup-cpu-boost \
     --set-env-vars="RETRIEVAL_ARTIFACTS_DIR=/app/data/retrieval_v2,RETRIEVAL_REQUIRE_AUTH=true,RETRIEVAL_CHECK_REVOKED=false,RETRIEVAL_JSON_LOGS=true,RETRIEVAL_RATE_LIMIT_PER_MIN=40,FIREBASE_PROJECT_ID=<YOUR_FIREBASE_PROJECT_ID>,RETRIEVAL_CORS_ORIGINS=https://nyaysathi-seven.vercel.app"
   ```
   *(Note: `--allow-unauthenticated` only permits public HTTPS reachability at Google's ingress; every `/api/historical-cases/search` call still enforces cryptographic Firebase ID token auth in FastAPI `auth.py`.)*
5. **Verify `/ready`, `/health`, and unauthenticated `401` on Cloud Run URL before updating Vercel:**
   ```bash
   curl -i https://<CLOUD_RUN_URL>/ready
   curl -i https://<CLOUD_RUN_URL>/health
   curl -i -X POST https://<CLOUD_RUN_URL>/api/historical-cases/search -H "Content-Type: application/json" -d '{"query":"Section 138 cheque dishonour"}'
   ```
6. **Test in Vercel Preview (before Production):** Set `VITE_ENABLE_HISTORICAL_SEARCH=true` and `VITE_HISTORICAL_RETRIEVAL_API_URL=https://<CLOUD_RUN_URL>` on a **Preview** deployment, sign in via Firebase Auth in Chrome, run search + filters + Load More pagination, verify `401`/error paths, and only then promote to Vercel Production.

