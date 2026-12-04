# PHASE 3H — NYAYSATHI FIRST GOOGLE CLOUD RUN STAGING DEPLOYMENT REPORT

**Deployment Status:** **BLOCKED AT STEP 1 (PRE-DEPLOYMENT CHECKS) — NOT DEPLOYED**  
**Strict Safety Compliance:** No GCP resources created, no billing enabled or modified, no Artifact Registry push executed, no Cloud Run service deployed, Vercel production (`https://nyaysathi-seven.vercel.app`) untouched, and no Git commits or pushes made.

---

## 1. Step 1 Pre-Deployment Inspection Results

| Check Item | Command / Inspection Target | Observed Result |
| --- | --- | --- |
| **`gcloud` CLI installation** | `Get-Command gcloud`, `gcloud --version`, and standard SDK paths (`%LOCALAPPDATA%\Google\Cloud SDK`, `C:\Program Files (x86)\Google\Cloud SDK`, `C:\Program Files\Google\Cloud SDK`) | **BLOCKER — NOT INSTALLED** (`gcloud : The term 'gcloud' is not recognized...`; none of the standard Windows SDK paths exist). |
| **Google Cloud authentication** | `gcloud auth list` | **UNABLE TO VERIFY** (`gcloud` absent). |
| **Active / accessible GCP projects** | `gcloud config list`, `gcloud projects list` | **UNABLE TO VERIFY** (`gcloud` absent). Do **not** assume or invent a project ID. |
| **Billing status** | `gcloud billing accounts list` | **UNABLE TO VERIFY** (`gcloud` absent). Must be checked and linked to the chosen GCP project before resource creation. |
| **Local validated Docker image** | `docker images nyaysathi-retrieval:v2-local` | **PASS** — Present locally: tag `v2-local`, Image ID `f1629afb361b`, `DISK USAGE = 1.87 GB`, compressed `659.47 MiB` (`0.644 GiB`). |
| **Cloud Run YAML manifest** | [`backend/retrieval_service/cloudrun.service.yaml`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/retrieval_service/cloudrun.service.yaml) | **PASS** — `asia-south1`, `1` vCPU, `2Gi`, `minScale=0`, `maxScale=1`, `containerConcurrency=1`, `cpu-throttling: true`, `startup-cpu-boost: true`, `startupProbe` -> `/ready`, `livenessProbe` -> `/health`, `RETRIEVAL_REQUIRE_AUTH=true`, `RETRIEVAL_CORS_ORIGINS=https://nyaysathi-seven.vercel.app`. Contains placeholders (`<PROJECT_ID>`, `<REGION>`, `<FIREBASE_PROJECT_ID>`). |
| **Firebase Project ID lookup** | Local `.env.local` & `vercel env ls` (`sarveshkulkarni2006-9923s-projects/nyaysathi`) | **NOT PRESENT IN LOCAL `.env.local`** (contains only `GEMINI_API_KEY`, `VERCEL_OIDC_TOKEN`). `VITE_FIREBASE_PROJECT_ID` is configured on Vercel (`Development`, `Preview`, `Production` scopes), encrypted/config-stored remotely; must be supplied/verified by user from Firebase Console or Vercel settings without exposing unrelated secrets. |

---

## 2. Artifact Registry, Cloud Run URL, Auth, Latency & Live Verification Status

| Phase 3H Deliverable Item | Status | Notes |
| --- | :---: | --- |
| Budget configuration (`₹500`/mo equivalent, `50%`/`90%`/`100%`) | **NOT CONFIGURED** | Requires authenticated Google Cloud Billing account & `gcloud`/Console setup. |
| Artifact Registry repository & pushed image URI/digest | **NOT CREATED / NOT PUSHED** | Blocked on `gcloud`, project selection, and billing verification. |
| Cloud Run service URL & revision | **NOT DEPLOYED** | Blocked on Step 1 & Step 2 prerequisites. |
| Live `/health`, `/ready`, `43,744`-doc index, `401`/real Firebase auth, Vercel CORS, latency & memory | **NOT EXECUTED** | Cannot run without live deployed Cloud Run revision + real Firebase Auth session. |

---

## 3. Initial Cost Estimate & Mandatory Budget Safeguard Plan

Based on verified local container measurements (`659.47 MiB` = `0.644 GiB` compressed image) and official `asia-south1` (Tier 1) Google Cloud pricing reviewed in Phase 3G.1:
- **Artifact Registry (`asia-south1`):** `0.500 GiB-month` free allowance -> `0.644 GiB - 0.500 GiB = 0.144 GiB` billable (~**`\$0.014/month`** / `< ₹2/month` for 1 stored revision at `\$0.10/GiB-month`, assuming stale revisions/tags are pruned).
- **Cloud Run (`1 vCPU`, `2Gi`, `min=0`, `max=1`, `concurrency=1`, request-based + `startup-cpu-boost`):** Uses monthly billing-account free tier (`180,000` vCPU-s, `360,000` GiB-s, `2M` reqs/month); above free tier bills `\$0.00002400/vCPU-s` and `\$0.00000250/GiB-s`. Cold starts consume ~`44–55` vCPU-s (`2` vCPU boosted across ~12–17s boot + 10s post-start) and ~`24–35` GiB-s; warm searches take ~`40–60 ms` (`100 ms` minimum billing increment).
- **Network Egress & Logging:** First `1 GiB/mo` Always Free internet egress and first `50 GiB/mo` Cloud Logging ingestion included.
- **₹500 Budget Alert Warning (Critical):** Google Cloud Billing budget alerts at **50% (`₹250`), 90% (`₹450`), and 100% (`₹500`)** send **email/PubSub notifications only — they are NOT automatic hard spending caps** unless wired to an explicit spend cap or automation webhook. Keep `minScale=0`, `maxScale=1`, and single-revision cleanup rules enabled to avoid idle or accumulated charges.

---

## 4. Rollback & Cleanup Commands (Reference for Post-Deploy Cleanup)

When a deployment later exists and you need to tear it down:
- **Delete Cloud Run service:**
  ```powershell
  gcloud run services delete nyaysathi-historical-retrieval --region=asia-south1 --quiet
  ```
- **Delete unused Artifact Registry image digests (keep storage near zero):**
  ```powershell
  gcloud artifacts docker images delete asia-south1-docker.pkg.dev/<PROJECT_ID>/nyaysathi/historical-retrieval@sha256:<DIGEST> --delete-tags --quiet
  ```
- **Delete the entire Artifact Registry repository:**
  ```powershell
  gcloud artifacts repositories delete nyaysathi --location=asia-south1 --quiet
  ```
- **Disable APIs (optional cleanup):**
  ```powershell
  gcloud services disable run.googleapis.com artifactregistry.googleapis.com
  ```
- *(Do not remove billing or budget alerts unless explicitly desired; delete budgets in Cloud Console -> Billing -> Budgets & alerts.)*

---

## 5. Exact Guide to Unblock Step 1 & Step 2

Run or complete these steps manually (I have verified `winget` `v1.30.310` is available locally):

1. **Install Google Cloud CLI (`gcloud`):**
   ```powershell
   winget install Google.CloudSDK
   ```
   *(Open a fresh PowerShell terminal afterward so `gcloud` is in `PATH`, then verify `gcloud --version`.)*
2. **Sign in to your Google account:**
   ```powershell
   gcloud auth login
   ```
3. **Inspect or create a GCP Project (do not guess a project ID):**
   - Check existing projects: `gcloud projects list`
   - Or create a new project in [Google Cloud Console](https://console.cloud.google.com/projectcreate) (or `gcloud projects create <YOUR_CHOSEN_PROJECT_ID>`), then select it:
     ```powershell
     gcloud config set project <YOUR_CHOSEN_PROJECT_ID>
     ```
4. **Verify / Enable Cloud Billing (User Action Required for Payment Terms):**
   - Check linked billing: `gcloud billing projects describe <YOUR_CHOSEN_PROJECT_ID>`
   - If billing is not enabled, open [Google Cloud Billing Console](https://console.cloud.google.com/billing) in your browser, select/add your billing account and payment method, and link it to `<YOUR_CHOSEN_PROJECT_ID>`.
5. **Configure ₹500 Monthly Budget Alert:**
   - In Cloud Console -> **Billing -> Budgets & alerts -> Create Budget**, set target amount **`₹500`** (or `$6 USD` equivalent) with notification thresholds at **50%**, **90%**, and **100%** (remembering alerts notify by email and do not auto-halt billing).
6. **Confirm your Firebase Project ID:**
   - Share your non-secret public **`FIREBASE_PROJECT_ID`** (found in Firebase Console -> Project Settings -> General, or Vercel Project `nyaysathi` -> Settings -> Environment Variables -> `VITE_FIREBASE_PROJECT_ID`) once `gcloud` and billing are active so I can resume Phase 3H Steps 2–6 cleanly.

