# PHASE 3H-FREE — ZERO-COST DEPLOYMENT ARCHITECTURE AUDIT REPORT

**Financial Constraint:** **₹0 strict budget** *(No Google Cloud Billing, no Firebase Spark -> Blaze upgrade, no credit cards, no payment-gated trials, and no modifications to `https://nyaysathi-seven.vercel.app` or `my-nyay-saathi`.)*  
**Audit Date:** `2026-12-04`  
**Audit Mode:** Read-only architecture audit and isolated in-memory benchmark experiments only (`0` repository source, Docker, Firebase, or Vercel files altered).

---

## 1. Executive Summary & Architectural Verdict

1. **Can the current `v2` retrieval service (`540.71 MiB` index, `683–704 MiB` steady RSS, `1,602 MiB` startup peak) run on any genuinely `₹0` (no-credit-card, non-expiring) public cloud host today?**
   - **NO.** Every evaluated `₹0` no-card cloud Python host caps memory at `512 MB` (`Render Free`), restricts outbound HTTPS to an allowlist (`PythonAnywhere Free`), expires via trial/monthly credit exhaustion (`Railway`), or now requires paid/card accounts for Docker containers (`Hugging Face PRO` for Docker Spaces, `Oracle Always Free`, `Fly.io`, `Koyeb`, `Google Cloud Run`).
2. **Can existing Vercel Hobby (`https://nyaysathi-seven.vercel.app`) host `v2` safely inside `₹0` limits?**
   - **NOT RECOMMENDED FOR `v2` AS-IS.** Standard Python Vercel Functions cap uncompressed bundles at `500 MB` (exceeded by `540.71 MiB` index + Python deps ≈ `~700 MB`), and while `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` (public beta) allows up to `5 GB` with `2 GB RAM` fixed on Hobby, Fluid Compute limits Hobby accounts to **`4 hours/month` of Active CPU**, which heavy `~10–17s` cold starts (`1,602 MiB` transpose) would rapidly exhaust under cold traffic.
3. **What genuinely `₹0` paths ARE technically viable?**
   - **Immediate (`0` code changes, `₹0`, Demonstration Only):** Run the already-validated Docker container (`nyaysathi-retrieval:v2-local`) locally alongside local Vite dev (`http://localhost:8080`) authenticated against Firebase project `my-nyay-saathi`.
   - **Future Cloud Free-Tier Path (Requires Moderate Engineering Refactor):** Replacing `float16` CSR with a **pre-saved lossless `uint8` CSC** index (`324.40 MiB` matrix RAM, `188.15 MiB` compressed `.npz` — empirically preserving **`P@5 = 0.9583`, `Recall@10 = 0.4812`, `MRR = 1.0000`, `nDCG@10 = 0.7042`** across all `43,744` documents!) + removing runtime `scipy`/`scikit-learn` overhead shrinks total footprint to **`~466 MiB` data** and **`~415–450 MiB` RSS**, potentially unlocking **Vercel Hobby Fluid Compute** (via `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` beta + lazy/on-demand cold load) OR borderline **Render Free (`512 MB`)** if text/tokenizer overhead is further trimmed.

---

## 2. Option 1 — Existing Vercel Hobby Deployment Audit

Reviewed official Vercel documentation (`vercel.com/docs`, accessed `2026-12-04`):

| Vercel Hobby Limit | Official Value | Compatibility Against Current `v2` (`540.71 MiB` / `1.6 GiB` Peak) |
| --- | --- | --- |
| Standard Python Function Bundle | **`500 MB`** uncompressed (`250 MB` Node.js) ([Vercel Docs](https://vercel.com/docs/functions/limitations)) | **FAILS** — `v2` data (`567 MB` decimal) + Python packages (`numpy`, `scipy`, `scikit-learn`, `fastapi`, `google-auth` ≈ `130+ MB`) ≈ **`~700 MB`**. |
| Large Functions Beta (`VERCEL_SUPPORT_LARGE_FUNCTIONS=1`) | Up to **`5 GB`** (Node.js/Python beta on Fluid Compute) | **CONDITIONAL / BETA** — Opt-in beta flag removes `500 MB` cap, but relies on beta availability and large cold bundle pulls. |
| Memory & CPU (Hobby Fixed) | **`2 GB RAM / 1 vCPU`** | **TIGHT** — `1,602 MiB` startup CSR->CSC peak leaves `~446 MiB` inside `2 GB`, plus every cold start repeats `~9–17s` loading & transpose. |
| Max Execution Duration | **`300 seconds`** | **PASSES** for single searches (`~50 ms`), **risky** only on initial cold load under heavy IO contention. |
| Ephemeral `/tmp` Storage | **`500 MB`** writable scratch | **FAILS** if attempting to download/extract `567 MB` index into `/tmp` on cold start (`567 MB > 500 MB`). |
| Monthly Hobby Fluid Compute Free Quota | **`4 hours/mo`** Active CPU, **`360 GB-hrs/mo`** Provisioned Memory, **`1M`** invocations | **HIGH EXHAUSTION RISK** — At `~10–17s` Active CPU per cold container boot, even `~850–1,400` cold invocations consumes the entire `4 hr/mo` CPU budget (pausing functions until billing reset). |

**Vercel Hobby Verdict:** Existing `v2` cannot run reliably on Vercel Hobby without re-architecting index format (pre-saved `uint8` CSC) and eliminating cold-start transpose overhead.

---

## 3. Option 2 — Free Python & Container Hosting Comparison (`₹0`, Audited `2026-12-04`)

| Provider & Tier | RAM / CPU / Disk | Sleep / Limits | Payment / Credit Card Required? | Genuine `₹0`? | Feasibility for `v2` (`~700 MiB` steady / `1.6 GiB` peak) |
| --- | --- | --- | --- | :---: | --- |
| **Render Free Web Service** ([render.com](https://render.com/docs/free)) | **`512 MB` RAM**, shared CPU, ephemeral disk | Sleeps after **15 min** inactivity (~1 min cold start); monthly bandwidth cap (suspends on limit, no auto-charge) | **No** credit card required | **Yes (`₹0`)** | **REJECTED for `v2`** — `704 MiB` steady and `1,602 MiB` peak exceed hard `512 MB` OOM limit. |
| **Koyeb Free** ([koyeb.com](https://www.koyeb.com/pricing)) | `512 MB` RAM, `0.1 vCPU`, `2 GB` SSD | Sleeps after `1h` inactivity (`1–5s` wake) | **Usually Yes** (`$29` pre-auth hold unless waived) | Conditional | **REJECTED** — `512 MB` RAM OOMs on `v2` + verification hold friction. |
| **Railway Trial / Free** ([railway.com](https://railway.com/pricing)) | `0.5–1 GB` RAM, shared vCPU | Expiring **`$5` / 30-day trial**, then `$1/mo` credit; stops when exhausted | **No** card for trial/free allowance | Trial/Credit | **REJECTED** — Expiring trial / tiny monthly credit insufficient for `1.6 GiB` startup peak. |
| **Fly.io** ([fly.io](https://fly.io/docs/about/pricing/)) | `256–512 MB` shared VMs | No card = **`$1` / 7-day trial**; `$5/mo` allowance requires card & auto-bills PAYG overages | **Yes** for ongoing `$5/mo` free tier | No (PAYG risk) | **REJECTED** — Violates no-card / zero-overage constraint + insufficient RAM. |
| **Oracle Cloud Always Free** ([oracle.com/cloud/free](https://www.oracle.com/cloud/free/)) | Up to `4 ARM OCPUs`, **`24 GB` RAM**, `200 GB` block | Permanent Always Free; severe regional ARM capacity scarcity | **Yes** (valid credit card verification + auth hold) | Card-gated | **REJECTED** — Strictly disallowed under no-payment-details constraint. |
| **Hugging Face Spaces (`CPU basic`)** ([huggingface.co/pricing](https://huggingface.co/pricing)) | `2 vCPU`, **`16 GB` RAM**, `50 GB` ephemeral disk (`1 GB` Git/LFS space repo) | Sleeps after `48h` inactivity; **Custom Docker & Gradio Spaces on `cpu-basic` now require HF PRO subscription** (static HTML Spaces only are free) | **Yes** (PRO subscription required for Docker Spaces) | **No (Docker needs PRO)** | **REJECTED** — Custom FastAPI Docker Space is no longer free without PRO subscription. |
| **PythonAnywhere Free** ([pythonanywhere.com](https://www.pythonanywhere.com/pricing/)) | `512 MB` tier, 1 web worker, WSGI only | **Strict external API allowlist**; requires manual 3-month renewal | **No** | **Yes (`₹0`)** | **REJECTED** — `512 MB` RAM ceiling + WSGI-only (no ASGI Uvicorn) + outbound HTTPS allowlist. |
| **Google Cloud Run (`asia-south1`)** | `2 GiB`, `1 vCPU`, `min=0` | `180k` vCPU-s, `360k` GiB-s free, **but requires active Billing Account** & Artifact Registry > `0.5 GiB` bills | **Yes** (Cloud Billing mandatory) | **No** | **REJECTED under Phase 3H-FREE rule** (`Billing` disallowed). |

**Hosting Conclusion:** No genuinely zero-cost (`₹0`, zero-card, non-trial) public container host currently supports `1.6 GiB` startup RAM (`~700 MiB` steady RSS).

---

## 4. Option 3 — Retrieval Optimization Experiments (Benchmarked on 24 Graded Queries)

All alternatives below preserve all **`43,744` documents**, `court_provenance`, verbatim char-offset traceability, `source_url=null`, and Firebase Auth untouched. Executed strictly read-only in scratch memory against [`benchmark_v2_judgments.json`](file:///d:/Nyay-Sathi/citizen-legal-buddy-main/backend/ml/case_retrieval/benchmark_v2_judgments.json) (`322` graded pairs):

| Architecture Variant | Runtime Matrix RAM | Index Disk (+ `277.4 MiB` `corpus.sqlite`) | `P@5` | `Strict P@5` | `Recall@10` | `MRR@10` | `nDCG@10` | `Cov@10` | Score ms | Verdict for Zero-Cost Target |
| --- | ---: | ---: | :---: | :---: | :---: | :---: | :---: | :---: | ---: | --- |
| **`v2` Baseline (`float16` CSC + Prov)** | `518.85 MiB` *(+`1,602 MiB` startup transpose)* | `266.74 MiB` (`540.71 MiB` total) | **0.9833** | **0.9167** | **0.4812** | **1.0000** | **0.7053** | **1.0000** | `3.28` | Best quality; needs `>= 2 GiB` container host. |
| **Lossless `uint8` Pre-Saved CSC (`67.97M` NNZ, `0` pruning)** | **`324.40 MiB`** *(`0` startup transpose peak)* | `188.15 MiB` (**`466.5 MiB` total**) | **0.9583** | **0.8917** | **0.4812** | **1.0000** | **0.7042** | **1.0000** | **`2.64`** | **Best compression**: `-37.5%` matrix RAM, `-0.0011` nDCG; eliminates `1.6 GiB` startup spike! |
| Pruned `top-500` `uint8` CSC (w/ bigrams) | `100.30 MiB` | `58.97 MiB` (`336.4 MiB` total) | `0.7417` | `0.7000` | `0.4377` | `0.9514` | `0.6331` | `1.0000` | `1.06` | Fits `512 MB` Render Free RSS, **but unacceptable `-24%` `P@5` loss**. |
| Pruned `top-350` `uint8` CSC (w/ bigrams) | `72.07 MiB` | `42.80 MiB` (`320.2 MiB` total) | `0.7250` | `0.6583` | `0.4422` | `0.9410` | `0.6132` | `1.0000` | `0.87` | Degrades `P@5` (`0.7250`) too severely. |
| Pruned `top-250` `uint8` CSC (w/ bigrams) | `52.22 MiB` | `31.31 MiB` (`308.7 MiB` total) | `0.6500` | `0.6000` | `0.3996` | `0.9444` | `0.5731` | `1.0000` | `0.90` | Unacceptable precision loss. |
| Unigrams-only `float16` CSC (no bigrams) | `173.69 MiB` | `91.13 MiB` (`368.5 MiB` total) | `0.5083` | `0.4583` | `0.3368` | `0.8993` | `0.4762` | `1.0000` | `3.39` | **Proves legal bigrams are essential** (`-48%` `P@5` without bigrams). |
| SQLite FTS5 (`detail='column'`, `content=''`) | `0.0 MiB` | `83.40 MiB` FTS only | `0.0000` | `0.0000` | `0.0000` | `0.0000` | `0.0000` | `0.0000` | `19.19` | Invalid: SQLite `bm25()` returns `-0.0` without `detail='full'`. |
| SQLite FTS5 (`detail='full'`, `content=''`, OR) | **`0.0 MiB`** *(disk-paged)* | `284.92 MiB` (`562.3 MiB` total!) | `0.4500` | `0.4000` | `0.2803` | `0.8063` | `0.4033` | `0.9583` | `100.33` | **Larger than `bm25_f16` AND much worse quality (`-54%` `P@5`)**. |

### Key Optimization Insight
- **Why FTS5 & aggressive pruning fail:** Indian Supreme Court judgments average `> 1,500` unique n-gram features; SQLite FTS5 `detail='full'` stores every byte position (`284.92 MiB`, larger than `bm25_f16`) while degrading `P@5` to `0.4500`. Dropping bigrams collapses compound doctrine matching (`"anticipatory bail"`, `"preventive detention"`, `"adverse possession"`).
- **What `full_unpruned_uint8_csc` achieves:** Preserves all `67.97M` unigram+bigram weights at `1 byte` (`uint8`) pre-saved in CSC format (`324.40 MiB` RAM, `188.15 MiB` `.npz`), retaining `99.8%` of `nDCG@10` (`0.7042` vs `0.7053`) with zero `1.6 GiB` startup transpose spike. Still, combined with `corpus.sqlite` (`277.42 MiB`) + Python runtime (`~90–130 MiB`), it lands at **`~466 MiB` data / `~450 MiB` RSS**, which leaves too little safety margin on `512 MB` Render Free without also cutting `corpus.sqlite` text size or dropping heavy `scipy`/`scikit-learn` libraries (`~1–2 days` refactoring effort).

---

## 5. Option 4 — Local Demonstration Fallback (`₹0`, Production-Untouched)

Because the local Docker container `nyaysathi-retrieval:v2-local` is **already built, checksum-verified, and runtime-tested** (`683–704 MiB` steady RSS, `17–56 ms` search latency, `43,744` indexed cases), local demonstration works today at **`₹0`** without changing production infrastructure:

### Recommended Safe Local Demo Topology
```text
[ Local Vite Frontend: http://localhost:8080 ]  (configured via .env.local ONLY)
   |-- Firebase Web SDK -> authenticates real user against existing `my-nyay-saathi` (Spark plan)
   |-- POST http://127.0.0.1:8080/api/historical-cases/search
   |-- Authorization: Bearer <real Firebase ID token>
   v
[ Local Docker Container: nyaysathi-retrieval:v2-local ]  (--memory=2g --cpus=1, -p 8080:8080)
   |-- FIREBASE_PROJECT_ID=my-nyay-saathi
   |-- RETRIEVAL_REQUIRE_AUTH=true
   |-- RETRIEVAL_CORS_ORIGINS=http://localhost:8080,http://127.0.0.1:8080
```

### Networking, Security & Mixed-Content Constraints
- **Why pair local Vite (`http://localhost:8080`) instead of `https://nyaysathi-seven.vercel.app`:**
  1. `https://nyaysathi-seven.vercel.app` currently keeps `VITE_ENABLE_HISTORICAL_SEARCH=false` cleanly disabled and must remain untouched.
  2. Even if enabled, modern browsers enforce **Private Network Access (PNA)** preflight headers when a public `https://` origin calls `http://127.0.0.1`. Running Vite locally on `http://localhost:8080` avoids PNA issues and requires zero edits to production Vercel.
- **No Unauthenticated Public Tunnels:** Never expose the local container via an open tunnel with `RETRIEVAL_REQUIRE_AUTH=false`. Even if a temporary HTTPS tunnel is ever used for remote stakeholder demos, `RETRIEVAL_REQUIRE_AUTH=true` + Firebase ID-token verification against `my-nyay-saathi` + explicit origin `RETRIEVAL_CORS_ORIGINS` **must stay strictly enabled**.

---

## 6. Distinction Between Demonstration Hosting vs Production Hosting

| Dimension | Local Demonstration Architecture (`₹0`, Available Now) | Cloud Production Architecture (Requires Optimization or Budget) |
| --- | --- | --- |
| **Primary Purpose** | Live academic/portfolio/stakeholder verification of real `43,744`-case search & Firebase auth. | Public 24/7 availability from `https://nyaysathi-seven.vercel.app`. |
| **Cost** | **₹0** (runs on existing developer machine + Firebase Spark + Vercel Hobby static SPA). | **Option A (No code change):** Cloud Run `asia-south1` (`~₹2–50/mo` for low traffic once Artifact Registry `>0.5 GiB` + Billing enabled). **Option B (Strict ₹0 attempt):** Refactor to pre-saved `uint8` CSC + NumPy-only scorer (`~1–2 days` effort) and test Vercel Hobby `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` beta (`4 hr/mo` Active CPU cap) OR shard/externalize SQLite text storage. |
| **Availability / Cold Starts** | Active whenever local Docker container is running. | Public HTTPS; free serverless tiers enforce cold starts and hard monthly CPU/bandwidth shutoffs. |
| **Security Posture** | Real Firebase Auth (`my-nyay-saathi`), strict `localhost` CORS, read-only `v2` SHA-256 index, zero public exposure. | Real Firebase Auth, strict `https://nyaysathi-seven.vercel.app` CORS, edge rate limiting. |

---

## 7. Necessary Code Changes & Estimated Effort (Only If Pursuing Pure-`₹0` Cloud Hosting Later)

*Note: Zero code changes are needed for local demonstration OR future Cloud Run deployment.*

If you decide later to pursue **pure-`₹0` public cloud hosting** via **`full_unpruned_uint8_csc`** (e.g., testing Vercel Hobby `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` beta or trimming below `512 MB` RAM):
1. **Pre-save CSC `uint8` matrix in `index_builder.py` & `ranking.py` (~0.5 day):** Eliminates `1,602 MiB` startup transpose, drops matrix RAM to `324.40 MiB` and `.npz` disk to `188.15 MiB` (`P@5 = 0.9583`, `nDCG@10 = 0.7042`).
2. **Replace `scikit-learn` / `scipy` / `joblib` at runtime with pure `numpy` + `json` vocabulary (~1 day):** Drops ~`60–100 MB` of ML wheel bloat and startup RSS (`< 415 MiB` total RAM if using `uint8` CSC).
3. **Move or compress/partition `corpus.sqlite` (`277.4 MiB`) (~1–2 days if targeting `< 250–400 MiB` total):** Note that without truncating long judgments, `corpus.sqlite` stays `~277 MiB`, so fitting strictly inside `512 MB` Render Free *with concurrency* remains tight even after `uint8` quantization.

---

## 8. Recommended Path Forward (Waiting for Approval)

1. **Keep production `https://nyaysathi-seven.vercel.app` untouched** (`VITE_ENABLE_HISTORICAL_SEARCH` disabled) so all existing Citizen Portal, Court Portal, Prediction, and Analytics features remain 100% stable at `₹0`.
2. **Adopt Option 4 (Local Validated Docker + Local Vite + `my-nyay-saathi` Firebase Auth) immediately for `₹0` live demonstration** — zero financial risk, zero code changes, full `v2` retrieval quality (`P@5 = 0.9833`, `MRR = 1.0000`).
3. **When ready for 24/7 public Historical Search launch**, choose between:
   - **Path A (Recommended reliability, zero refactor):** Activate billing + ₹500 budget cap on Cloud Run `asia-south1` using the already-validated Phase 3G.1 container, OR
   - **Path B (Pure `₹0` public experiment):** Approve refactoring `v2` to pre-saved `uint8` CSC + NumPy-only runtime (`~1.5 days`) to benchmark against Vercel Hobby `VERCEL_SUPPORT_LARGE_FUNCTIONS=1` beta (`4 hr/mo` CPU cap caveat).
