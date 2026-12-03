# NyaySathi (Citizen Legal Buddy) — Complete API Integration & Production Audit Report

**Audit Date:** 2026-12-03  
**Repository:** `d:\Nyay-Sathi\citizen-legal-buddy-main` (`https://github.com/Sarveshk-2006/NyaySathi`)  
**Production URL Audited:** `https://citizen-legal-buddy.vercel.app/`  
**Phase:** Phase 1 — Audit, Centralized Environment Configuration & Production Root-Cause Diagnosis

---

## Executive Summary

**Why changing API keys does NOT restore functionality on the live website:**
Testing the live production deployment (`https://citizen-legal-buddy.vercel.app/`) reveals **two compounding root causes** unrelated to the validity of any Gemini API key:

1. **Stale Production Deployment Still Calling `http://localhost:8001`:**  
   Inspecting the live HTML and JS bundle (`https://citizen-legal-buddy.vercel.app/assets/index-Bm8fitfI.js`, `Last-Modified: Thu, 03 Dec 2026 09:40:33 GMT`) proves that the live site is serving a build from **before commit `0e09fff`**. That live bundle hardcodes `http://localhost:8001/api/*` for every API feature, and `https://citizen-legal-buddy.vercel.app/api/*` returns **HTTP `404 Not Found` (`X-Vercel-Error: NOT_FOUND`)** for every single route—including `/api/advocates`, which does not even require an API key.
2. **Broken Vercel Serverless Configuration & Runtime Mismatch in `main`:**  
   Even after commits `0e09fff` and `897a677` attempted to introduce Vercel serverless functions under `api/`:
   - `vercel.json` includes `"env": { "GEMINI_API_KEY": "@gemini_api_key" }` (legacy Vercel v1 Secret syntax). If the `@gemini_api_key` Secret is not registered in the Vercel account/team, Vercel rejects new deployments from Git, leaving the old `localhost:8001` build live.
   - Root `package.json` sets `"type": "module"`, while all `api/*.js` and `api/_lib/*.js` files use CommonJS (`require()` / `module.exports`). Direct Node ESM loading (`import('./api/smart-chat.js')`) fails (`Cannot find module './_lib/gemini'`), meaning even if deployed, every `api/*.js` serverless function will fail at runtime unless `api/package.json` declares `{"type":"commonjs"}` or the functions are migrated to ESM.

In addition, the audit identified missing `.env` / `.env.example` files, hardcoded MySQL credentials (`backend/db.js`), a hardcoded Firebase key fallback (`src/firebase.ts`), four unimplemented `/api/sync/*` / `/api/notifications/*` / `/api/sms/*` / `/api/email/*` endpoints, broken binary PDF/DOCX extraction in `api/analyze-document.js` and `api/upload-and-summarize.js`, conflicting Firestore rules across documentation files, and an unimplemented ML pipeline (`AI_CASE_PREDICTION_STRATEGY.md` vs Gemini prompt-only prediction).

---

## 1. Actual Project Architecture

The repository contains **four** distinct runtime surfaces (some overlapping, some incomplete), which differ significantly from several markdown guides (`backend/README.md`, `AI_CASE_PREDICTION_STRATEGY.md`):

| Layer | Documented Claims | Actual Implementation Observed |
|---|---|---|
| **Frontend** | React + Vite + TypeScript SPA (`README.md`) | React `18.3.1`, TypeScript `5.8.3`, Vite `5.4.19`, Tailwind CSS, Radix UI, `jspdf` `3.0.3`, `firebase` `12.6.0`. Uses custom state-based routing (`currentPage` in `src/App.tsx`) rather than `react-router-dom` routes, despite `BrowserRouter` in `src/main.tsx`. |
| **Vercel Serverless API (`api/`)** | Zero-setup `/api/*` serverless functions (`README.md`) | 9 CommonJS Node functions in `api/` (`_lib/gemini.js`, `advocates.js`, `analyze-document.js`, `generate-document.js`, `predict-case.js`, `predict-outcome.js`, `recent-verdicts.js`, `smart-chat.js`, `upload-and-summarize.js`, `cases/[crimeType].js`). **Currently broken by `"type": "module"` in root `package.json` and missing on live Vercel.** |
| **Express Backend (`backend/index.js`)** | Not prominently documented in root `README.md` | Express `5.1.0` server on port `8001` (`backend/package.json`), using `cors`, `multer`, `pdf-parse`, `mysql2` (`backend/db.js`), and raw `fetch` to Gemini REST API. Connects locally to MySQL `nyay_saathi_db`. |
| **FastAPI Backend (`backend/main.py`)** | `backend/README.md` & `backend/package.json` claim OpenAI + Whisper voice transcription | FastAPI + Uvicorn (`backend/requirements.txt`, `backend/Dockerfile`) using `google-generativeai` (`GEMINI_API_KEY`), `PyPDF2`, `python-docx`, and SQLite (`uploaded_docs.db`). **No OpenAI SDK, no Whisper, and only 4 of 9 endpoints** (`/api/generate-document`, `/api/upload-and-summarize`, `/api/predict-case`, `/api/recent-verdicts`). `.venv` contains only `pip 25.3` (dependencies not installed in root `.venv`). |
| **Voice Assistant** | `backend/package.json` mentions Whisper audio transcription | `src/components/pages/MultiLanguageVoice.tsx` uses browser-native `window.SpeechRecognition \|\| window.webkitSpeechRecognition` (`en-IN`) only. No Whisper or backend audio endpoint exists. |
| **Database & Auth** | Firebase Auth + Firestore + MySQL | Firebase Auth (Email/Password, Google, GitHub) + Firestore (`users`, `history`, `forum_posts`, `leaderboards`, `cases`, `hearings`, `notices`) + Local MySQL (`nyay_saathi_db` for `GetCasesByCrime` stored procedure and `cases` table in Express only). |
| **ML Judicial Prediction** | `AI_CASE_PREDICTION_STRATEGY.md` describes `InLegalBERT` + `POST /predict-outcome` | **No ML model or retrieval index exists anywhere in the repo.** `predict-case` and `predict-outcome` rely exclusively on Gemini LLM prompting (plus an optional MySQL `LIKE` query in `backend/index.js`). |

---

## 2. Complete API Inventory

> **Note on Phase 1 Fixes Applied:** Frontend `fetch('/api/...')` calls were centralized to `apiUrl('/api/...')` in `src/config/env.ts` so `VITE_API_BASE_URL` can target either same-origin `/api/*` or an external backend.

| Feature | Provider | Endpoint | Environment Variable | Frontend / Backend Location | Current Status |
|---|---|---|---|---|---|
| **Smart Legal Chat** | Google Gemini REST (`v1beta`) | `POST /api/smart-chat` | `GEMINI_API_KEY`, `GEMINI_MODELS`, `VITE_API_BASE_URL` | Frontend: `src/components/pages/SmartLegalChat.tsx:89`<br>Serverless: `api/smart-chat.js`<br>Express: `backend/index.js:497`<br>FastAPI: **Not implemented** | **FAIL (Prod: 404 / localhost:8001; Local: requires `GEMINI_API_KEY`)** |
| **Case Predictor** | Google Gemini REST (`v1beta`, Search grounding) | `POST /api/predict-case` | `GEMINI_API_KEY`, `GEMINI_MODELS`, `VITE_API_BASE_URL` | Frontend: `src/components/pages/CasePredictor.tsx:34`<br>Serverless: `api/predict-case.js`<br>Express: `backend/index.js:354`<br>FastAPI: `backend/main.py:148` | **FAIL (Prod: 404 / localhost:8001)** |
| **Case Outcome Predictor** | Google Gemini REST + Optional MySQL | `POST /api/predict-outcome` | `GEMINI_API_KEY`, `MYSQL_*` (Express), `VITE_API_BASE_URL` | Frontend: `src/components/pages/CaseOutcomePredictor.tsx:41`<br>Serverless: `api/predict-outcome.js` (no DB)<br>Express: `backend/index.js:372`<br>FastAPI: **Not implemented** | **FAIL (Prod: 404 / localhost:8001)** |
| **Document Generator** | Google Gemini REST (`v1beta`) | `POST /api/generate-document` | `GEMINI_API_KEY`, `GEMINI_MODELS`, `VITE_API_BASE_URL` | Frontend: `src/components/pages/DocumentGenerator.tsx:131`<br>Serverless: `api/generate-document.js`<br>Express: `backend/index.js:336`<br>FastAPI: `backend/main.py:74` | **FAIL (Prod: 404 / localhost:8001)** |
| **Document Analyzer** | Google Gemini REST (`v1beta`) | `POST /api/analyze-document` | `GEMINI_API_KEY`, `GEMINI_MODELS`, `VITE_API_BASE_URL` | Frontend: `src/components/pages/DocumentAnalyzer.tsx:39`<br>Serverless: `api/analyze-document.js` (broken binary PDF/DOCX extraction)<br>Express: `backend/index.js:621`<br>FastAPI: **Not implemented** | **FAIL (Prod: 404 / localhost:8001; Serverless PDF parsing broken)** |
| **Document Summarizer** | Google Gemini REST (`v1beta`) | `POST /api/upload-and-summarize` | `GEMINI_API_KEY`, `GEMINI_MODELS` | Frontend: **No active caller found**<br>Serverless: `api/upload-and-summarize.js`<br>Express: `backend/index.js:585`<br>FastAPI: `backend/main.py:96` | **FAIL / ORPHANED (No frontend caller; serverless PDF parsing broken)** |
| **Recent Verdicts** | Google Gemini REST (`v1beta`, Search grounding) | `GET /api/recent-verdicts` | `GEMINI_API_KEY`, `GEMINI_MODELS`, `VITE_API_BASE_URL` | Frontend: `src/components/pages/RecentVerdicts.tsx:18` (falls back to `MOCK_VERDICTS`)<br>Serverless: `api/recent-verdicts.js`<br>Express: `backend/index.js:549`<br>FastAPI: `backend/main.py:182` (contract mismatch: returns `{text}`, not `{verdicts}`) | **FAIL (Prod: 404; falls back silently to mock verdicts)** |
| **Advocate Finder** | External S3WaaS PDF (Express) / Mock (Serverless) | `GET /api/advocates` | `ADVOCATES_PDF_URL`, `VITE_API_BASE_URL` | Frontend: `src/components/pages/AdvocateFinder.tsx:23`, `src/components/features/AdvocateFinder.tsx:23`<br>Serverless: `api/advocates.js` (always serves `MOCK_ADVOCATES`)<br>Express: `backend/index.js:303` | **FAIL in Prod (404); PASS locally on Express (serves mock fallback when PDF fails)** |
| **Case Law DB (SQL)** | Local MySQL (`nyay_saathi_db`) | `GET /api/cases/:crimeType` | `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` | Frontend: `src/components/pages/CaseLawDatabase.tsx:31`<br>Serverless: `api/cases/[crimeType].js` (stub returning `[]`)<br>Express: `backend/index.js:324` (`CALL GetCasesByCrime(?)`) | **FAIL in Prod (404 / stub); PASS locally with MySQL** |
| **Court-to-Citizen Sync** | Custom Backend (Missing) | `POST /api/sync/court-to-citizen` | `VITE_API_BASE_URL` | Frontend: `src/services/bidirectionalSync.ts:60,111,164,213`<br>Backend: **Not implemented** | **NOT IMPLEMENTED** |
| **Notifications / SMS / Email** | Custom Backend (Missing) | `POST /api/notifications/send`, `/api/sms/send`, `/api/email/send` | `VITE_API_BASE_URL` | Frontend: `src/services/bidirectionalSync.ts:294,320,332`<br>Backend: **Not implemented** | **NOT IMPLEMENTED** |
| **Client IP Lookup** | ipify.org | `GET https://api.ipify.org?format=json` | None | Frontend: `src/utils/security.ts:192` (`getClientIP`) | **Implemented (Utility; not wired to backend `/api/security/log`)** |
| **Firebase Auth & Firestore** | Google Firebase | Firebase SDK (`auth`, `firestore`) | `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`, `VITE_FIREBASE_MEASUREMENT_ID` | Frontend: `src/firebase.ts`, `src/config/env.ts`, `src/contexts/AuthContext.tsx`, `src/contexts/CasesContext.tsx`, `src/services/casesService.ts`, pages | **BLOCKED (Requires valid `.env.local`/Vercel `VITE_FIREBASE_*` & unified Firestore rules)** |
| **Voice Recognition & TTS** | Browser Web Speech API | `SpeechRecognition` / `speechSynthesis` | None | `src/components/pages/MultiLanguageVoice.tsx`, `CasePredictor.tsx`, `DocumentGenerator.tsx`, `DocumentAnalyzer.tsx`, `CaseOutcomePredictor.tsx` | **PASS (Client-only browser API; no Whisper backend)** |

---

## 3. Environment Variable Inventory (Names Only)

All configuration templates and modules have now been created in Phase 1:

- **Frontend (`.env.example` -> `.env.local`, read via `src/config/env.ts`):**
  - `VITE_API_BASE_URL` (Optional; empty for same-origin `/api/*` or Vite dev proxy)
  - `VITE_FIREBASE_API_KEY` (Required)
  - `VITE_FIREBASE_AUTH_DOMAIN` (Required)
  - `VITE_FIREBASE_PROJECT_ID` (Required)
  - `VITE_FIREBASE_STORAGE_BUCKET` (Required)
  - `VITE_FIREBASE_MESSAGING_SENDER_ID` (Required)
  - `VITE_FIREBASE_APP_ID` (Required)
  - `VITE_FIREBASE_MEASUREMENT_ID` (Optional)
  - `VITE_DEV_API_PROXY` (Optional local Vite dev proxy target, defaults to `http://localhost:8001`)
- **Backend / Serverless (`backend/.env.example` -> `backend/.env` or Vercel Env Vars, read via `api/_lib/config.js`, `backend/config/env.js`, `backend/config.py`):**
  - `GEMINI_API_KEY` (Required for all AI endpoints; Secret)
  - `GEMINI_MODELS` (Optional override for model fallback order)
  - `PORT` (Optional; Express default `8001`)
  - `CORS_ALLOWED_ORIGINS` (Optional; recommended for production)
  - `ADVOCATES_PDF_URL` (Optional; defaults to S3WaaS PDF URL)
  - `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` (Optional; Express local MySQL only; `MYSQL_PASSWORD` is Secret)

---

## 4. Broken API Integrations & Exact Root Causes

### 4.1 `[CRITICAL]` Live Production Serves a Pre-`0e09fff` Build Calling `http://localhost:8001`
- **Evidence:**  
  - Live `GET https://citizen-legal-buddy.vercel.app/` serves `/assets/index-Bm8fitfI.js` and `<link rel="icon" href="/favicon.ico" />` (which was replaced with `/logo.png` in commit `0e09fff`).
  - Searching `index-Bm8fitfI.js` shows every API call hardcoded to `http://localhost:8001/api/advocates`, `http://localhost:8001/api/analyze-document`, `http://localhost:8001/api/cases/...`, `http://localhost:8001/api/generate-document`, `http://localhost:8001/api/predict-case`, `http://localhost:8001/api/predict-outcome`, `http://localhost:8001/api/recent-verdicts`, and `http://localhost:8001/api/smart-chat`.
  - Probing every `/api/*` endpoint on `https://citizen-legal-buddy.vercel.app/` (`GET /api/advocates`, `GET /api/recent-verdicts`, `POST /api/smart-chat`, `POST /api/predict-case`, `POST /api/predict-outcome`, `POST /api/generate-document`, `GET /api/cases/Theft`) returned **`404 Not Found` (`X-Vercel-Error: NOT_FOUND`)**.
- **Root Cause:** Vercel failed to deploy commits `0e09fff` and `897a677`, most directly because `vercel.json:18-20` contains `"env": { "GEMINI_API_KEY": "@gemini_api_key" }` (legacy Vercel Secret reference). When `@gemini_api_key` is not defined as a legacy Vercel Secret, Vercel aborts deployment and keeps the old `localhost:8001` build live—so changing `GEMINI_API_KEY` in Vercel Project Settings has **zero effect**.

### 4.2 `[CRITICAL]` CommonJS vs ES Module Conflict in Vercel Serverless Functions (`api/*.js`)
- **Evidence:**  
  - Root `package.json:5` specifies `"type": "module"`.
  - Every serverless file (`api/_lib/gemini.js`, `api/smart-chat.js`, `api/predict-case.js`, `api/predict-outcome.js`, `api/analyze-document.js`, `api/generate-document.js`, `api/upload-and-summarize.js`, `api/recent-verdicts.js`, `api/advocates.js`, `api/cases/[crimeType].js`) uses `require(...)` and `module.exports = ...`.
  - Running `node -e "import('./api/smart-chat.js')"` locally fails with `Cannot find module './_lib/gemini'`.
- **Root Cause:** Without `api/package.json` (`{"type":"commonjs"}`) or converting `api/*.js` to ESM (`import`/`export`), Vercel's Node runtime treats `api/*.js` as ESM and crashes on invocation.

### 4.3 `[HIGH]` Broken `vercel.json` Rewrites & Missing API Key Propagation
- **Evidence:** `vercel.json:6-17` enumerates 9 `/api/*` self-rewrites before `/(.*) -> /index.html`.
- **Root Cause:** Once `api/` functions are recognized, a negative-lookahead SPA rewrite (`"/((?!api/).*)"`) is cleaner and avoids catching unenumerated `/api/*` routes in `index.html`. Additionally, `"env": { "GEMINI_API_KEY": "@gemini_api_key" }` must be removed so Vercel reads `GEMINI_API_KEY` directly from Project Environment Variables.

### 4.4 `[HIGH]` Broken PDF/DOCX Text Extraction in Serverless (`api/analyze-document.js`, `api/upload-and-summarize.js`) & `pdf-parse` v2 Mismatch in Express (`backend/index.js`)
- **Evidence:**
  - `api/analyze-document.js:16-25` and `api/upload-and-summarize.js:64-66` convert binary PDF/DOCX buffers directly with `buffer.toString('utf8')` instead of `pdf-parse` or `mammoth`.
  - Live local Express test of `GET /api/advocates` logged: `[Server] PDF parse warning: pdf is not a function`, because `backend/package.json` uses `"pdf-parse": "^2.4.5"` (v2 export mismatch with `const pdf = require('pdf-parse'); await pdf(buffer)` in `backend/index.js:6,171,596,636`).
- **Root Cause:** Most PDFs use compressed `FlateDecode` streams, and `.docx` files are ZIP archives. `buffer.toString('utf8')` produces garbled or `<50` printable characters, causing `400 Document is too short or could not be read`. Also, `api/analyze-document.js:28-54` parses `multipart/form-data` with `.toString('binary')` string splitting instead of `busboy`/`formidable`. Meanwhile, Express fails PDF parsing due to `pdf-parse` v2 API incompatibility.

### 4.5 `[HIGH]` Silent HTTP 200 Error Responses from `callGeminiAPI`
- **Evidence:** `api/_lib/gemini.js:9-16,78-81` and `backend/index.js:209,295-298` return `{ text: "⚠️ Gemini API Key issue detected...", sources: [] }` with HTTP **200 OK** when `GEMINI_API_KEY` is missing or rejected.
- **Root Cause:** Frontends (`SmartLegalChat.tsx`, `CaseOutcomePredictor.tsx`, `DocumentGenerator.tsx`) treat HTTP 200 as success, save error banners into Firestore user query history, and in `RecentVerdicts.tsx:23-38`, JSON parsing fails silently and falls back to `MOCK_VERDICTS`. Furthermore, `candidateModels` starts with `gemini-1.5-flash` (retired/404 on newer Google AI Studio keys), wasting latency on 404s before reaching `gemini-2.0-flash` / `gemini-2.5-flash` (Note: centralized configs now prioritize `gemini-2.5-flash`, `gemini-2.0-flash` first).

### 4.6 `[HIGH]` Unimplemented Bidirectional Sync & Notification Endpoints
- **Evidence:** `src/services/bidirectionalSync.ts` calls `POST /api/sync/court-to-citizen` (lines 60, 111, 164, 213), `POST /api/notifications/send` (line 294), `POST /api/sms/send` (line 320), and `POST /api/email/send` (line 332).
- **Root Cause:** None of these 4 routes exist in `api/`, `backend/index.js`, or `backend/main.py`. All sync/notification calls fail silently with `catch` logs.

### 4.7 `[MEDIUM]` Duplicate/Divergent Backend Implementations & Contract Mismatches
- **Evidence:**
  - `backend/main.py` (FastAPI) only implements 4 endpoints, returns `{ text }` instead of `{ verdicts }` on `/api/recent-verdicts`, and instructs Gemini to generate *fictional* verdicts (`backend/main.py:188`).
  - `CaseLawDatabase.tsx:31-42` expects an array (`sqlData.map(...)`) from `GET /api/cases/:crimeType`, while `api/cases/[crimeType].js:10-14` returns an object `{ message, cases: [], crimeType }`—causing `sqlData.map is not a function` if `useFirestore` is toggled off in cloud mode!
  - `DocumentGenerator.tsx:136` does `const { text } = await response.json()` without checking `response.ok`.
  - `CasePredictor.tsx:39-40` does not check `response.ok` or guard `data.text` before writing to Firestore.

---

## 5. Production Deployment Issues Summary

1. **Stale Vercel Deployment:** `https://citizen-legal-buddy.vercel.app/` serves an outdated build calling `http://localhost:8001` and returns 404 for all `/api/*` routes.
2. **Broken `vercel.json` Secret Reference:** `@gemini_api_key` blocks Vercel builds/deployments when the legacy secret is absent.
3. **Node ESM/CJS Conflict in `api/`:** Root `"type": "module"` breaks CommonJS `api/*.js` functions.
4. **No `env` Files Tracked / Configured:** Neither `.env.local` nor `backend/.env` existed on disk prior to Phase 1 `.env.example` creation.
5. **Local Vite Dev Missing Proxy (Fixed in Phase 1):** `vite.config.ts` previously lacked a `/api` dev proxy, causing local `/api/*` calls on port `5173` to hit Vite instead of Express (`8001`).

---

## 6. Firebase & Database Audit

### 6.1 Initialization & Configuration
- **Before Phase 1:** `src/firebase.ts:7` fell back to a hardcoded Firebase Web API key split across two strings (`["AIzaSy", ...].join("")`) and hardcoded `citizen-legal-buddy` project identifiers.
- **Phase 1 Change:** Replaced with centralized `src/config/env.ts` (`VITE_FIREBASE_*`) with startup validation and actionable error logging.

### 6.2 Authentication & Role Management Issues
- **`[HIGH]` Split Role Authority (`AuthContext.tsx` vs `CourtAuthContext.tsx`):**
  - `src/contexts/AuthContext.tsx:45-63` reads `role` (`'citizen' | 'court'`) from Firestore `users/{uid}` and defaults new users to `'citizen'`.
  - `src/contexts/CourtAuthContext.tsx:41-58` ignores Firestore `users/{uid}` and **hardcodes a mock `CourtUser` with `role: 'judge'` and `ROLE_PERMISSIONS.judge`** for any authenticated user!
- **`[MEDIUM]` Unimplemented Forgot Password Flow:** `AuthPage.tsx:88-95` shows a mock `alert('Password reset link sent...')` instead of calling Firebase `sendPasswordResetEmail(auth, forgotEmail)`.
- **`[MEDIUM]` Early Unauthenticated Firestore Listener:** `src/main.tsx:22-26` wraps `AuthProvider` inside `CasesProvider`, so `CasesContext.tsx:25` subscribes to the `cases` collection *before* Firebase Auth finishes resolving, producing initial `permission-denied` errors.

### 6.3 Firestore Security Rules Discrepancies (`[HIGH]`)
Three incompatible rule sets exist in the repo, and none cover all collections used by the frontend:
- `FIRESTORE_RULES.txt` covers `users`, `users/*/bookmarks`, `users/*/progress`, `history/*/queries`, `forum_posts`, `forum_posts/*/comments`, and `leaderboards/nyayVidya/scores`—**but omits `cases`, `hearings`, and `notices`** (blocking Court Portal and `CasesContext` via default deny).
- `FIRESTORE_RULES_FIX.md` covers `users`, `cases`, `hearings`, `notices`—**but omits `history`, `forum_posts`, `leaderboards`, `bookmarks`, `progress`** AND checks `request.auth.token.role == 'court'` (Firebase Auth Custom Claims), which is never minted anywhere in the codebase (`AuthContext` stores `role` in `users/{uid}` instead).
- `FIRESTORE_RULES_COPY_PASTE.md` suggests temporary `allow read, write: if request.auth.uid != null` on `{document=**}`, or production rules that allow *any* authenticated user to create/update/delete `cases`, `hearings`, and `notices`.

### 6.4 MySQL & SQLite Connectivity
- Local Express (`backend/index.js` + `backend/db.js`) successfully connected to local MySQL `nyay_saathi_db` during testing (`GET /api/cases/Theft` returned real rows like `CASE1030`).
- **Production Gap:** Vercel serverless functions cannot reach `localhost` MySQL; `api/cases/[crimeType].js` is a stub, and `api/predict-outcome.js` does not query Firestore `cases` either.
- `backend/uploaded_docs.db` (SQLite) is only used by `backend/main.py` helper functions `save_document`/`load_document`, which are never even called by any FastAPI endpoint!

---

## 7. Machine-Learning Integration Audit

- **Actual Implementation:** **NOT IMPLEMENTED as an ML model.** Despite `AI_CASE_PREDICTION_STRATEGY.md` outlining `InLegalBERT` (`AutoModelForSequenceClassification`) + FastAPI `POST /predict-outcome`, no `.pkl`, `.joblib`, `.pt`, `.onnx`, `.faiss`, or HuggingFace/PyTorch model exists in the repository (`backend/requirements.txt` contains only `fastapi`, `uvicorn`, `python-multipart`, `python-dotenv`, `PyPDF2`, `python-docx`, `google-generativeai`).
- **Actual Prediction Behavior:**
  - `POST /api/predict-case` (`CasePredictor.tsx`) calls Gemini with Google Search grounding.
  - `POST /api/predict-outcome` (`CaseOutcomePredictor.tsx`) calls Gemini with structured markdown headings and extracts `prediction` / `confidence` via regex (`outcomeMatch`, `confidenceMatch`) on the LLM text. Express enriches the prompt with up to 10 MySQL `LIKE` matches; Vercel serverless sends 0 similar cases.
- **Deployment Compatibility:** Because there are no large ML weights, Vercel bundle size is unaffected by ML artifacts—**however**, `public/downloads/nyay-saathi.apk` (`63.6 MB`) is tracked in Git and served from `public/`, which adds deployment overhead.

---

## 8. Security Audit

| Severity | Finding | Location | Remediation |
|---|---|---|---|
| **CRITICAL** | **Hardcoded MySQL Root Password Committed to Git** | `backend/db.js:8` (prior to Phase 1 fix) | **Fixed in Phase 1:** Moved to `MYSQL_PASSWORD` via `backend/config/env.js`. **Action Required:** Rotate the local/host MySQL `root` password and purge/BFG Git history if repository is public. |
| **CRITICAL** | **Historical Leaked API Keys in Git History** | Git commits `e851f87`, `bfcbfcb`, `4201765`, `897a677` (`AIzaSy...` matches in history) | Rotate any Gemini API key ever committed, and scrub Git history with `git filter-repo` or BFG Repo-Cleaner. |
| **HIGH** | **Hardcoded Firebase Web API Key Fallback** | `src/firebase.ts:7` (split string fallback prior to Phase 1 fix) | **Fixed in Phase 1:** Removed hardcoded fallback; reads strictly from `VITE_FIREBASE_*` via `src/config/env.ts`. |
| **HIGH** | **Unauthenticated API Endpoints & No Rate Limiting** | All `api/*.js`, `backend/index.js`, `backend/main.py` | Anyone can call Gemini-backed endpoints without a Firebase ID token (`Authorization: Bearer <token>`), risking quota exhaustion and abuse. Add Firebase Admin token verification & rate limiting in Phase 2. |
| **HIGH** | **Overly Permissive CORS (`*`) & Missing Authorization Checks** | `api/*.js`, `backend/index.js:43`, `backend/main.py:55`, `CourtAuthContext.tsx:43-58` | Any origin can invoke APIs; `CourtAuthContext` grants `judge` permissions client-side without verifying Firestore/Custom Claims. Phase 1 added `CORS_ALLOWED_ORIGINS` support to `backend/index.js` and `backend/main.py`. |
| **MEDIUM** | **Partial API Key Prefix Logged on Failure** | `backend/index.js:273,276` (prior to Phase 1 fix) | **Fixed in Phase 1:** Replaced `currentKey.slice(0, 8)` with `Key #${index + 1}`. |
| **MEDIUM** | **Self-Role Escalation Risk / Weak Production Rules** | `FIRESTORE_RULES.txt` vs `FIRESTORE_RULES_FIX.md` vs `AuthContext.tsx` | Ensure Firestore `users/{uid}` prevents users from updating their own `role` field to `'court'`/`'admin'`, and enforce court-staff claims/roles server-side for `cases`, `hearings`, `notices`. |
| **LOW** | **Client-Side Encryption Key Handling & Unsanitized HTML** | `src/utils/security.ts:61` | Client-side AES-GCM key padding is not suitable for multi-party confidentiality; keep sensitive operations server-side. |

---

## 9. Existing Working Features

Based on direct code inspection and local checks:
1. **Frontend Build & TypeScript Compilation:** `npm run build` (`vite build`) and `npx tsc --noEmit` both succeed cleanly (`exit 0`).
2. **Static Legal Reference Tools (Client-Side JSON):**
   - `IPCLookup.tsx` (`src/data/ipc.json`, `src/data/fir-ipc.json`)
   - `PenaltyCalculator.tsx` (`src/data/penalties.json`)
   - `ConstitutionalRights.tsx` (`src/data/constitutional-rights.json`)
   - `LegalLiteracy.tsx` (`LEARNING_MODULES` in `src/utils/constants.ts`)
3. **Client-Side PDF Generation (`jspdf`) & Browser Speech Synthesis / Recognition:** Works in browser without backend dependencies (`DocumentGenerator.tsx`, `DocumentAnalyzer.tsx`, `CasePredictor.tsx`, `CaseOutcomePredictor.tsx`, `MultiLanguageVoice.tsx`).
4. **Local Express Backend (`backend/index.js`) Non-AI Endpoints:**
   - `GET http://localhost:8001/api/advocates` returned `200 OK` (18 advocates from fallback dataset).
   - `GET http://localhost:8001/api/cases/Theft` returned `200 OK` from local MySQL `nyay_saathi_db`.
5. **Production Static Frontend Serving:** `GET https://citizen-legal-buddy.vercel.app/` returns `200 OK` and serves the React SPA shell (though from an outdated commit).

---

## 10. Feature Verification Matrix

| Feature | Frontend | Backend | Provider | Local Test | Production Test | Status |
|---|---|---|---|---|---|---|
| **Frontend App Shell & Routing** | `App.tsx` | N/A | Vercel Static | **PASS** (`vite build` & `tsc` exit 0) | **PASS** (`GET /` 200 OK, stale bundle) | **PASS** (stale prod build) |
| **Smart Legal Chat** | `SmartLegalChat.tsx` | `api/smart-chat.js`, `backend/index.js` | Google Gemini | **BLOCKED** (Express returns missing-key error; no `GEMINI_API_KEY` locally) | **FAIL** (`POST /api/smart-chat` -> 404; live bundle calls `localhost:8001`) | **FAIL** |
| **Case Predictor** | `CasePredictor.tsx` | `api/predict-case.js`, `backend/index.js`, `main.py` | Google Gemini | **BLOCKED** (Requires `GEMINI_API_KEY`) | **FAIL** (`POST /api/predict-case` -> 404) | **FAIL** |
| **Case Outcome Predictor (AI)** | `CaseOutcomePredictor.tsx` | `api/predict-outcome.js`, `backend/index.js` | Google Gemini + MySQL (local) | **BLOCKED** (Requires `GEMINI_API_KEY`) | **FAIL** (`POST /api/predict-outcome` -> 404) | **FAIL** |
| **ML Outcome Model (`InLegalBERT`)** | None | None | PyTorch / HuggingFace | **NOT IMPLEMENTED** | **NOT IMPLEMENTED** | **NOT IMPLEMENTED** |
| **Document Generator** | `DocumentGenerator.tsx` | `api/generate-document.js`, `backend/index.js`, `main.py` | Google Gemini | **BLOCKED** (Requires `GEMINI_API_KEY`) | **FAIL** (`POST /api/generate-document` -> 404) | **FAIL** |
| **Document Analyzer** | `DocumentAnalyzer.tsx` | `api/analyze-document.js`, `backend/index.js` | Google Gemini | **BLOCKED** (Requires `GEMINI_API_KEY`) | **FAIL** (`POST /api/analyze-document` -> 404; serverless PDF parse broken) | **FAIL** |
| **Document Summarizer** | None (orphaned) | `api/upload-and-summarize.js`, `backend/index.js`, `main.py` | Google Gemini | **BLOCKED** (No UI caller; requires `GEMINI_API_KEY`) | **FAIL** | **FAIL** |
| **Recent Verdicts** | `RecentVerdicts.tsx` | `api/recent-verdicts.js`, `backend/index.js`, `main.py` | Google Gemini | **BLOCKED** (Requires `GEMINI_API_KEY`) | **FAIL** (`GET /api/recent-verdicts` -> 404; shows `MOCK_VERDICTS`) | **FAIL** |
| **Advocate Finder** | `AdvocateFinder.tsx` | `api/advocates.js`, `backend/index.js` | S3WaaS PDF / Mock | **PASS** (Express `/api/advocates` 200 OK mock fallback) | **FAIL** (`GET /api/advocates` -> 404) | **FAIL** |
| **Case Law SQL Lookup** | `CaseLawDatabase.tsx` | `api/cases/[crimeType].js` (stub), `backend/index.js` | Local MySQL | **PASS** (Express `/api/cases/Theft` 200 OK) | **FAIL** (`GET /api/cases/Theft` -> 404; contract mismatch) | **FAIL** |
| **Firebase Auth & Firestore Sync** | `AuthContext.tsx`, `CasesContext.tsx`, `casesService.ts` | Firebase Client SDK | Firebase | **BLOCKED** (Requires `.env.local` `VITE_FIREBASE_*` & live Firebase credentials) | **BLOCKED** (Cannot verify authenticated Firestore writes without login credentials; rules inconsistent) | **BLOCKED** |
| **Bidirectional Court Sync / SMS / Email** | `bidirectionalSync.ts` | None | None | **NOT IMPLEMENTED** | **NOT IMPLEMENTED** | **NOT IMPLEMENTED** |
| **Voice Assistant (Speech-to-Text)** | `MultiLanguageVoice.tsx` | None (Browser Web Speech) | Browser API | **PASS** (Code verified; Whisper not implemented) | **BLOCKED** (Requires browser mic session) | **PASS** (Browser API only) |
| **Static Legal Reference Tools** | `IPCLookup`, `PenaltyCalculator`, `ConstitutionalRights`, `LegalLiteracy` | None | Local JSON | **PASS** (`tsc` & `vite build` pass) | **PASS** (Static bundle) | **PASS** |

---

## 11. Prioritized Repair Roadmap (Phase 2)

1. **`CRITICAL` — Fix Vercel Deployment & Serverless Runtime *(Code fixed in Phase 2A; live Vercel deploy pending)*:**
   - Removed `"env": { "GEMINI_API_KEY": "@gemini_api_key" }` from `vercel.json` and updated `rewrites` to `[{ "source": "/((?!api/|assets/|downloads/|logo\\.png|robots\\.txt).*)", "destination": "/index.html" }]`.
   - Added `api/package.json` with `{"type": "commonjs"}` so Node executes `/api/*` CommonJS functions cleanly under root ESM `package.json`.
   - **Remaining Action:** Configure `GEMINI_API_KEY` and all `VITE_FIREBASE_*` variables in Vercel Project Settings across Production/Preview/Development and deploy `main`.
2. **`CRITICAL` — Rotate Exposed Credentials & Clean Secrets:**
   - Rotate the MySQL password previously hardcoded in `backend/db.js` and any `GEMINI_API_KEY` ever committed to Git history (`4201765`, `e851f87`, etc.).
3. **`HIGH` — Fix Serverless File Parsing & API Error Handling *(Error handling fixed in Phase 2A; PDF/DOCX parser pending Phase 2B)*:**
   - Fixed in Phase 2A: `callGeminiAPI` now enforces timeouts (`GEMINI_TIMEOUT_MS`) and returns structured `{ ok: false, status, error }` HTTP `429`/`502`/`503`/`504` responses; frontends (`SmartLegalChat`, `CasePredictor`, `DocumentGenerator`, `CaseOutcomePredictor`, `DocumentAnalyzer`) check `response.ok` and avoid saving error strings to Firestore; `api/cases/[crimeType].js` returns HTTP `501` cleanly.
   - Pending next phase: Add `pdf-parse` / `mammoth` and proper multipart parsing (`busboy` or `formidable`) to `api/analyze-document.js` and `api/upload-and-summarize.js` (and fix `pdf-parse` v2 API in `backend/index.js`).
4. **`HIGH` — Unify Firestore Rules, Roles & Auth Sequencing:**
   - Consolidate Firestore rules into a single `firestore.rules` covering `users`, `bookmarks`, `progress`, `history`, `forum_posts`, `comments`, `leaderboards`, `cases`, `hearings`, and `notices`.
   - Replace hardcoded mock judge role in `CourtAuthContext.tsx` with real Firestore `users/{uid}` role validation (and/or Firebase Custom Claims).
   - Move `CasesProvider` inside authenticated state (or wait for `currentUser` before subscribing) to eliminate unauthenticated `permission-denied` console errors.
   - Wire `AuthPage.tsx` forgot-password modal to Firebase `sendPasswordResetEmail`.
5. **`HIGH` — Secure API Endpoints:**
   - Verify Firebase ID tokens (`firebase-admin`) on AI/sync routes, enforce `CORS_ALLOWED_ORIGINS` in production, and add rate limiting.
6. **`MEDIUM` — Consolidate Backend Architecture & Decide on ML / Sync:**
   - Decide whether `backend/main.py` (FastAPI) is retained for future ML (`InLegalBERT`) or retired; if retained, align its endpoints and response schemas with Express/`api/` and remove fictional verdict prompts.
   - Either implement `/api/sync/court-to-citizen`, `/api/notifications/send`, `/api/sms/send`, `/api/email/send` (via Firestore + email/SMS provider) or remove dead calls from `bidirectionalSync.ts`.
   - Implement real `POST /api/predict-outcome` similar-case lookup using Firestore `cases` in serverless mode when MySQL is absent.
