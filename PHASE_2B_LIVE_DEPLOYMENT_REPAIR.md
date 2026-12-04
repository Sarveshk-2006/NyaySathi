# NyaySathi — Phase 2B: Live Deployment Failure & Frontend API Connection Repair Report

**Date:** 2026-12-03  
**GitHub Remote (`origin`):** `https://github.com/Sarveshk-2006/NyaySathi.git` (Branch: `main`, Commit: `38e9f94`)  
**Vercel Project:** `sarveshkulkarni2006-9923s-projects/citizen-legal-buddy` (`prj_1sJHOYxgK6vqvYB3PfjVKm0W62Cd`)  
**Live Production URL:** `https://citizen-legal-buddy.vercel.app/`

---

## 1. Root Cause of the Old Bundle (`index-Bm8fitfI.js`) Being Served

Using `vercel inspect` and the live Vercel build logs from deployment `dpl_9RoZWYPACCfy2P52KZGuhGrsomYK` (`https://citizen-legal-buddy-dybp2bqfz.vercel.app`, built `2026-12-03T10:01:23Z`), the exact root cause is **a GitHub repository mismatch in Vercel's Git integration**:

```text
2026-12-03T10:01:23.545Z  Cloning github.com/Sarveshk-2006/citizen-legal-buddy (Branch: main, Commit: 827ccfa)
```

- **Local Workspace & `origin` Remote:** Pushed to **`https://github.com/Sarveshk-2006/NyaySathi.git`** (latest commit `38e9f94`, containing commits `0e09fff`, `897a677`, and Phase 2A).
- **Vercel Project `citizen-legal-buddy`:** Connected to a **different GitHub repository**, **`github.com/Sarveshk-2006/citizen-legal-buddy`** (stuck on **`827ccfa`**).
- When a production redeploy was triggered on Vercel, Vercel cloned `github.com/Sarveshk-2006/citizen-legal-buddy` at `827ccfa`, built `dist/assets/index-Bm8fitfI.js` (`1,379.14 kB`) with **no `api/` directory**, **no `vercel.json`**, and **hardcoded `http://localhost:8001/api/*` URLs**, and aliased it to `https://citizen-legal-buddy.vercel.app`.

This was **not** caused by CDN/browser caching or a failed build—the Vercel build succeeded in 24s (`● Ready`), but it built an older repository (`citizen-legal-buddy` @ `827ccfa`) rather than `NyaySathi` @ `38e9f94`.

---

## 2. Actual Deployed Commit vs. Local Commit

| Location | Repository | Branch | Commit Hash | Bundle / API State |
|---|---|---|---|---|
| **Live Production (`https://citizen-legal-buddy.vercel.app/`)** | `github.com/Sarveshk-2006/citizen-legal-buddy` | `main` | `827ccfa` | `index-Bm8fitfI.js` (calls `http://localhost:8001/api/*`; `/api/*` returns `404 Not Found`) |
| **Local Workspace & `origin`** | `github.com/Sarveshk-2006/NyaySathi.git` | `main` | `38e9f94` (+ `.gitignore` `.vercel` addition) | `index-sSWSkpRv.js` (calls relative `/api/*` via `src/config/env.ts`; all 9 `/api/*` functions built cleanly) |

---

## 3. Vercel Project & Build Configuration Findings

Inspected via `vercel project inspect citizen-legal-buddy`, `vercel env ls`, and `vercel build --prod`:

- **Project Name / ID:** `citizen-legal-buddy` / `prj_1sJHOYxgK6vqvYB3PfjVKm0W62Cd`
- **Owner Scope:** `sarveshkulkarni2006-9923s-projects`
- **Root Directory:** `.`
- **Node.js Version:** `24.x` (`nodejs24.x` runtime)
- **Framework Preset:** `Vite` (`npm run build` / `vite build`; `Output Directory: None` in dashboard, overridden by `vercel.json` `"outputDirectory": "dist"`)
- **Local `.vercel/` Link:** None in repo root (`NO .vercel DIR`)
- **Configured Vercel Environment Variables (`vercel env ls`):**
  - `GEMINI_API_KEY` — **Present** (`Encrypted`, `Production, Preview, Development`)
  - `VITE_FIREBASE_API_KEY` — **MISSING on Vercel**
  - `VITE_FIREBASE_AUTH_DOMAIN` — **MISSING on Vercel**
  - `VITE_FIREBASE_PROJECT_ID` — **MISSING on Vercel**
  - `VITE_FIREBASE_STORAGE_BUCKET` — **MISSING on Vercel**
  - `VITE_FIREBASE_MESSAGING_SENDER_ID` — **MISSING on Vercel**
  - `VITE_FIREBASE_APP_ID` — **MISSING on Vercel**
  - `VITE_FIREBASE_MEASUREMENT_ID` — **MISSING on Vercel** (Optional)
- **Local Environment Files Observed (Names Only):**
  - `.env.local` exists locally and contains **only `GEMINI_API_KEY`** (no `VITE_FIREBASE_*` keys). Note: `GEMINI_API_KEY` is a server secret and belongs in `backend/.env` locally (not `.env.local`).
  - `backend/.env` is currently **missing** locally.

> **Important Deployment Safeguard:** Because `src/firebase.ts` now reads strictly from `VITE_FIREBASE_*` (no hardcoded credentials), deploying `38e9f94` to production *before* configuring `VITE_FIREBASE_*` on Vercel would break Firebase Authentication and Firestore on the live site. Production deployment via Vercel CLI was therefore held pending those environment variables.

---

## 4. All API References Audited Across the Codebase

- **`src/` (Frontend):**
  - All 9 active API callers use `apiUrl('/api/...')` from `src/config/env.ts` (`AdvocateFinder.tsx` x2, `CaseLawDatabase.tsx`, `CaseOutcomePredictor.tsx`, `CasePredictor.tsx`, `DocumentAnalyzer.tsx`, `DocumentGenerator.tsx`, `RecentVerdicts.tsx`, `SmartLegalChat.tsx`, `bidirectionalSync.ts`).
  - **Zero** `localhost:8001` or hardcoded backend URLs remain in `src/` or `dist/`. (Two `http://localhost` occurrences in `dist/assets/index-sSWSkpRv.js` belong internally to the Firebase JS SDK.)
  - `src/services/bidirectionalSync.ts` calls `/api/sync/court-to-citizen`, `/api/notifications/send`, `/api/sms/send`, and `/api/email/send`, which are unimplemented in `api/` and `backend/` (already documented in Phase 1).
- **`api/` (Vercel Serverless):**
  - All 9 routes present (`advocates.js`, `analyze-document.js`, `generate-document.js`, `predict-case.js`, `predict-outcome.js`, `recent-verdicts.js`, `smart-chat.js`, `upload-and-summarize.js`, `cases/[crimeType].js`).
  - Tested with `vercel build --prod`, confirming all 9 compile into `functions/api/*.func` (`nodejs24.x`) and `config.json` maps `/api/cases/([^/]+)` -> `/api/cases/[crimeType]?crimeType=$1` while excluding `/api/*` from the `/index.html` fallback.
- **`vite.config.ts`:** Proxies `/api` to `VITE_DEV_API_PROXY` (default `http://localhost:8001`) in local dev only; does not affect production builds.

---

## 5. Files Changed in Phase 2B

- `.gitignore` — Added `.vercel` to ignore local Vercel link/output artifacts.
- `PHASE_2B_LIVE_DEPLOYMENT_REPAIR.md` — Created this Phase 2B investigation and deployment repair report.

*(All Phase 2A code repairs in `38e9f94` were verified intact and unchanged.)*

---

## 6. Build and Test Results

| Check | Command / Tool | Result | Details |
|---|---|---|---|
| **TypeScript Check** | `npx tsc --noEmit` | **PASS** (`exit 0`) | 0 errors |
| **Production Build** | `npm run build` | **PASS** (`exit 0`) | `dist/assets/index-sSWSkpRv.js` (2025 modules) |
| **Vercel Local Build & Function Discovery** | `vercel build --prod --yes` | **PASS** (`exit 0`) | Built all 9 `functions/api/*.func` (`nodejs24.x`) + verified `config.json` routing |
| **Bundle Scan (`localhost:8001` & `localhost:`)** | PowerShell + Node scan of `dist/assets/*.js` | **PASS** | `0` `localhost:8001` hits; only relative `/api/*` paths used by app code |
| **Serverless Import & Handler Tests** | `node .../test_api_phase2a.cjs` | **PASS** | All 12 `api/**/*.js` files import in CJS & ESM; `405`/`400`/`503`/`200`/`501` + CORS verified |
| **Gemini Upstream Mock Tests** | `node .../test_gemini_mock.cjs` | **PASS** | `403 -> 502`, `429 -> 429`, `AbortError -> 504`, `200 -> ok` |

---

## 7. Production Endpoints Verified & Actual Current Responses

Probed against live `https://citizen-legal-buddy.vercel.app/` (serving `827ccfa` from `Sarveshk-2006/citizen-legal-buddy`):

| Endpoint | HTTP Response Observed | Reason |
|---|---|---|
| `GET /` | `200 OK` | Serves old `827ccfa` HTML referencing `/assets/index-Bm8fitfI.js` |
| `GET /api/advocates` | `404 Not Found` (`X-Vercel-Error: NOT_FOUND`) | Old `827ccfa` repo snapshot has no `api/` folder |
| `POST /api/smart-chat` | `404 Not Found` (and live bundle calls `http://localhost:8001/api/smart-chat` -> `ERR_CONNECTION_REFUSED`) | Old `827ccfa` bundle & missing `api/` on deployed repo |
| Other `/api/*` endpoints | `404 Not Found` (`X-Vercel-Error: NOT_FOUND`) | Pending repository reconnection/push + env configuration + deploy |

*(Note: Individual deployment URL `https://citizen-legal-buddy-dybp2bqfz.vercel.app` is protected by Vercel Deployment Protection and returns the Vercel login wall to unauthenticated HTTP requests.)*

---

## 8. Remaining Blockers

1. **Vercel Git Repository Mismatch:** Vercel project `citizen-legal-buddy` is deploying `github.com/Sarveshk-2006/citizen-legal-buddy` (`827ccfa`) instead of `github.com/Sarveshk-2006/NyaySathi` (`38e9f94`).
2. **Missing `VITE_FIREBASE_*` Variables on Vercel:** Only `GEMINI_API_KEY` exists on Vercel. All 6 required `VITE_FIREBASE_*` variables must be added on Vercel before deploying `38e9f94` so Firebase Auth & Firestore continue working.
3. **Local `.env.local` / `backend/.env` Misalignment:** `.env.local` currently holds `GEMINI_API_KEY` without `VITE_FIREBASE_*`, and `backend/.env` does not exist yet.

---

## 9. Exact Manual Steps Required From You

1. **Add Required Firebase Env Vars to Vercel:**
   In **Vercel Dashboard -> `citizen-legal-buddy` -> Settings -> Environment Variables**, add these for **Production, Preview, and Development** (keep existing `GEMINI_API_KEY`, and leave `VITE_API_BASE_URL` unset/empty):
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - *(Optional)* `VITE_FIREBASE_MEASUREMENT_ID`
2. **Connect Vercel to the Right Repository (or Sync Both Repos):**
   - **Recommended:** In **Vercel Dashboard -> `citizen-legal-buddy` -> Settings -> Git**, disconnect `Sarveshk-2006/citizen-legal-buddy` and connect **`Sarveshk-2006/NyaySathi`** (Production Branch: `main`), **OR** push `NyaySathi`'s `main` branch to `Sarveshk-2006/citizen-legal-buddy` if you intend to keep deploying from that repo.
3. **Commit & Push Local `.gitignore` Update, Then Trigger Production Redeploy:**
   ```powershell
   git add .gitignore PHASE_2B_LIVE_DEPLOYMENT_REPAIR.md
   git commit -m "chore: ignore .vercel and add Phase 2B deployment investigation"
   git push origin main
   ```
   Then trigger **Redeploy** (with build cache disabled) in Vercel—or run `vercel --prod` in this folder after Step 1.
4. **Verify Live Production After Deploy:**
   - Hard-refresh `https://citizen-legal-buddy.vercel.app/` (`Ctrl+Shift+R`) and confirm `index-Bm8fitfI.js` is gone (replaced by `index-sSWSkpRv.js` or newer).
   - Confirm `GET https://citizen-legal-buddy.vercel.app/api/advocates` returns `200 OK` JSON and Smart Legal Chat calls `/api/smart-chat` (not `localhost:8001`).
5. **Fix Local Dev Env Files (Optional for local testing):**
   - Move `GEMINI_API_KEY` out of `.env.local` into `backend/.env`, and populate `VITE_FIREBASE_*` in `.env.local`.

