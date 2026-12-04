# PHASE 3G.1 — LOCAL DOCKER BUILD, RUNTIME VALIDATION & COST GUARDRAILS REPORT

**Target Platform:** Google Cloud Run (`asia-south1` / Mumbai)  
**Validation Status:** **LOCAL CONTAINER VALIDATED (`PASS` ON `2 GiB / 1 vCPU` LINUX CONTAINER)** *(Ready for controlled `asia-south1` deployment upon explicit approval; live GCP/Firebase staging walkthrough remains the final external gate.)*  
**Strict Safety Compliance:** `gcloud run deploy`, GCP project creation, billing activation, Artifact Registry push, Vercel production modifications, Git commits/pushes, and secret printing were **not** performed.

---

## 1. Local Docker Build & Layer-Deduplication Fix

### Build Command
```powershell
docker build -f backend/retrieval_service/Dockerfile -t nyaysathi-retrieval:v2-local .
```

### Critical Image Size Defect Discovered & Fixed
- **Initial build observation:** Running `chown -R appuser:appgroup /app && chmod 0444 /app/data/retrieval_v2/*` *after* copying `/app/data/retrieval_v2/` caused OverlayFS to copy-up every file into a **second `567 MB` layer**, inflating `docker images` size to **`2.95 GB`** (`1,207,397,708` uncompressed bytes).
- **Fix applied in [`Dockerfile`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/retrieval_service/Dockerfile):** Switched to `COPY --chown=appuser:appgroup` for Python files and single-layer `COPY --chown=appuser:appgroup --chmod=0555 backend/ml/case_retrieval/artifacts/v2/ /app/data/retrieval_v2/`.
- **Measured Final Image Size (`nyaysathi-retrieval:v2-local`, `f1629afb361b`):**
  - `docker images`: **`DISK USAGE = 1.87 GB`**, **`CONTENT SIZE = 692 MB`** (`UncompressedBytes = 692,369,170`)
  - `docker save` tar size: **`692,401,152` bytes (`660.33 MiB`)**
  - `docker save | gzip` compressed transfer size: **`691,507,167` bytes (`659.47 MiB` = `0.644 GiB`)**

### Verified Image Contents (`docker run --rm --entrypoint sh nyaysathi-retrieval:v2-local`)
- Runtime user verified: `uid=10001(appuser) gid=10001(appgroup)` (non-root).
- `/app/data/retrieval_v2` contains **exclusively** the 8 compact `v2` runtime files (`-r-xr-xr-x`, read-only to `appuser`):
  `artifact_checksums.json` (`1,172` B), `bm25_f16_matrix.npz` (`274,717,722` B), `bm25_meta.json` (`103` B), `corpus.sqlite` (`290,897,920` B), `index_metadata.json` (`1,621` B), `provision_matrix.npz` (`440,101` B), `provision_vectorizer.joblib` (`109,226` B), `tfidf_vectorizer.joblib` (`806,875` B).
- **Excluded items confirmed absent from `/app`:** zero `v1` index artifacts, zero raw `879 MB` CSV, zero `benchmark_v2_report.json`, zero `src/`, zero `api/`, zero `dist/`, zero `.env*` or `.git/` files.

---

## 2. Live Container Runtime Validation (`--memory=2g --cpus=1`, `PORT=8080`)

Executed via `scratch/validate_docker_container.py` against `nyaysathi-retrieval:v2-local`:

### 2.1 Container A (`RETRIEVAL_REQUIRE_AUTH=true`, `FIREBASE_PROJECT_ID=nyaysathi-audit-proj`, `PORT=8080`)
```powershell
docker run -d --name nyaysathi-audit-auth --memory=2g --cpus=1 -e PORT=8080 -e RETRIEVAL_REQUIRE_AUTH=true -e FIREBASE_PROJECT_ID=nyaysathi-audit-proj -p 18080:8080 nyaysathi-retrieval:v2-local
```
- **Cold Startup (`docker run` -> `GET /ready` `200 OK`):** **`17.486 s`** (reaches ready state cleanly inside `cloudrun.service.yaml` `startupProbe` `65s` window).
- **`GET /ready` payload:** `{"status": "ready", "index_ready": true, "total_indexed_docs": 43744}` (`PORT=8080` honored).
- **`GET /health` payload:** `{"status": "ok", "index_ready": true, "compact_mode": true, "default_ranking_mode": "bm25_prov", "total_indexed_docs": 43744, "court_provenance_counts": {"Verified Supreme Court": 34216, "Verified other court": 0, "Court unclear": 7452, "Insufficient source evidence": 2076}}`.
- **SHA-256 Index Verification:** Completed cleanly before loading SQLite/`joblib` inside `CaseRetriever.__init__`.
- **Linux Cgroup v2 Memory (`/sys/fs/cgroup/memory.*`):**
  - Startup Peak (`memory.peak`): **`1,601.75 MiB`** (`446.25 MiB` free inside `2,048 MiB` cgroup limit; zero OOM kills)
  - Steady-State After Startup (`memory.current`): **`703.51 MiB`** (`1,344.49 MiB` free)
- **Authentication & Log Redaction:**
  - Unauthenticated request -> HTTP **`401`**
  - Malformed JWT (`Authorization: Bearer secret-garbage-token`) -> HTTP **`401`**
  - `secret-garbage-token` confirmed absent from all container JSON stdout logs (`logs_redact_garbage_token: true`).
- **Graceful Shutdown & Restart Recovery:**
  - `docker stop -t 15 nyaysathi-audit-auth`: exited cleanly in **`0.779 s`** with exit code **`0`** and JSON `"event": "shutdown"` log emitted.
  - `docker start nyaysathi-audit-auth`: reloaded `43,744`-document index and passed `GET /ready` (`200`) in **`12.081 s`**.

### 2.2 Container B + Isolated Authenticated Test (`--memory=2g --cpus=1`, `PORT=8080`)
- Boot time (`GET /ready` `200`): **`8.994 s`**
- Linux Cgroup v2 memory before -> after live queries: `memory.current` **`682.61 MiB` -> `686.66 MiB`**; `memory.peak` **`1,581.76 MiB`**.
- **Search 1 (`Dishonour of cheque under Section 138 Negotiable Instruments Act`, `top_k=5`):** HTTP `200` in **`42.41 ms`** (top hit `979235.txt`, `Verified Supreme Court`).
- **Search 2 (`Preventive detention habeas corpus Article 22`, `top_k=5`):** HTTP `200` in **`16.83 ms`**.
- **Isolated Authenticated `TestClient` Search Inside `--memory=2g --cpus=1` Image (`get_token_verifier` safe test identity override):** HTTP `200`, `3` results (`102242046.txt`, `source_url=None`), **`56.04 ms`** latency.

---

## 3. Cloud Run Manifest Review (`cloudrun.service.yaml`) & `2Gi` vs `4Gi` Assessment

Verified against Cloud Run Knative YAML (`serving.knative.dev/v1`, accessed `2026-12-04`):
- **`asia-south1` (Mumbai):** Cloud Run **Tier 1** pricing (`cpu: "1"`, `memory: "2Gi"`, `minScale: "0"`, `maxScale: "1"`, `containerConcurrency: 1`, `cpu-throttling: "true"`, `startup-cpu-boost: "true"`, `containerPort: 8000`, `startupProbe` -> `GET /ready`, `livenessProbe` -> `GET /health`, `--workers 1`).
- **`2 GiB` Memory Headroom Assessment (Actual Linux Cgroup Measurements):**
  - Linux container startup peak was **`1,581.76–1,601.75 MiB`** inside a hard `2,048 MiB` cgroup limit (`446–466 MiB` startup headroom), settling to **`683–704 MiB`** during searches (`~1.34 GiB` steady-state headroom).
  - Keeping `memory: "2Gi"` with `containerConcurrency: 1` is viable as the initial controlled test target. However, **`4Gi`** remains the recommended upgrade path if Cloud Run container memory utilization exceeds ~85% under real Firebase cert-cache + concurrent load (upgrade doubles `GiB-second` consumption from `2` to `4` GiB-s/sec and halves monthly free `360,000 GiB-s` active runtime from `180,000s` to `90,000s`).

---

## 4. Evidence-Based Unavoidable Cost Estimate (`asia-south1`, Accessed `2026-12-04`)

> **Billing Activation Required:** Cloud Run and Artifact Registry require an active Cloud Billing account. **Nothing is guaranteed zero-cost**, particularly once Artifact Registry exceeds `0.5 GiB` or billing-account quotas are shared across projects.

| Component | Official Pricing / Free Allowance | Measured / Estimated Impact for `nyaysathi-retrieval:v2-local` |
| --- | --- | --- |
| **Artifact Registry (`asia-south1`)** | First **`0.5 GiB-month`** free per billing account; `$0.10 / GiB-month` thereafter; ingress & same-region Cloud Run deploy transfer are free ([Artifact Registry Pricing](https://cloud.google.com/artifact-registry/pricing)). | Using actual measured compressed image size (**`659.47 MiB` = `0.644 GiB`**): `0.644 GiB - 0.500 GiB` = **`0.144 GiB` billable** -> **~$0.014/month** for 1 stored revision (or ~$0.08/month if keeping 2 revisions). Cleanup policies should prune untagged/old digests to avoid storage creep. |
| **Cloud Run Compute (`asia-south1`, Tier 1, request-based)** | Monthly free allowance (billing-account wide): **180,000 vCPU-s**, **360,000 GiB-s**, **2,000,000 requests**. Above free tier: **`$0.00002400/vCPU-s`**, **`$0.00000250/GiB-s`** ([Cloud Run Pricing](https://cloud.google.com/run/pricing)). | **Cold start (`~12–17.5s` boot + `10s` post-start boost):** `startup-cpu-boost` scales `1 -> 2 vCPU` during startup + 10s post-start = **`~44–55 vCPU-s`** & **`~24–35 GiB-s`** per cold start (`~10s` post-start idle time with no request stops CPU billing only if throttled outside boost; boost window itself bills). **Warm searches (`~50 ms`):** `0.10 vCPU-s` rounded (min `100 ms` granularity) & `0.20 GiB-s`. Within free allowances for low-to-moderate staging traffic if unshared, `$0.000029/s` (`$0.000024 + 2*$0.0000025`) active at `1 vCPU / 2Gi` beyond free tier. |
| **Internet Egress (`asia-south1`, Premium Tier)** | Ingress is free; **1 GiB/month** Always Free internet egress globally; regional Asia Premium Tier rates apply above `1 GiB` ([VPC Network Pricing](https://cloud.google.com/vpc/network-pricing)). | Search payloads average ~5–15 KB (`~65,000–200,000` queries per `1 GiB`). |
| **Cloud Logging** | First **50 GiB/project/month** free (30-day retention); `$0.50/GiB` above ([Cloud Observability Pricing](https://cloud.google.com/stackdriver/pricing)). | Redacted JSON stdout logs are compact (~200 B/req), expected inside `50 GiB/mo` unless attacked by high-volume floods. |

---

## 5. Post-Fix Verification Results (All Run After Final `Dockerfile` Edit)

| Check | Outcome |
| --- | --- |
| `docker build -f backend/retrieval_service/Dockerfile -t nyaysathi-retrieval:v2-local .` | **Passed (`exit 0`)** — single `567 MB` index layer, `659.47 MiB` compressed |
| Live Container Validation (`validate_docker_container.py` on `nyaysathi-retrieval:v2-local`) | **Passed (`exit 0`)** — `/ready`, `/health`, `PORT=8080`, `401`, graceful stop (`0.779s`), restart (`12.081s`), searches (`42.41ms`, `16.83ms`, `56.04ms`), `peak=1601.75 MiB`, `steady=682.61–703.51 MiB` |
| `python -m unittest backend.retrieval_service.test_service -v` | **5 passed (`1.146s`)** |
| `python -m unittest backend.ml.case_retrieval.test_retrieval -v` | **9 passed (`11.901s`)** |
| `python -m unittest backend.ml.outcome_prediction.test_model -v` | **9 passed (`2.266s`)** |
| `python -m unittest backend.analytics.test_analytics -v` | **5 passed (`0.082s`)** |
| `node --test --experimental-strip-types src/services/historicalRetrievalService.test.ts` | **7 passed (`238.4 ms`)** |
| `npx tsc --noEmit`, `npm run build`, `docker compose config` | **Passed (`exit 0`, built in `14.78s`)** |

---

## 6. Remaining Blockers

1. **No Real Firebase User Sign-In Executed Against Container:** Local container `TestClient` tested a mocked Firebase verifier and live Uvicorn verified `401` rejections; real Google-signed Firebase ID token verification requires an interactive Firebase session in a configured project.
2. **Awaiting Approval for GCP Project Setup & Staging Deploy:** No `gcloud` commands, billing account linking, budget setup, Artifact Registry push, or Vercel Preview wiring have been run.
3. **2 GiB Cold-Start Confirmation on Real Cloud Run Gen1/Gen2:** While local Docker `--memory=2g --cpus=1` passed cleanly (`1,601.75 MiB` peak), verify Cloud Run container memory utilization metrics after deploying to staging before keeping `2Gi` permanently vs switching to `4Gi`.
