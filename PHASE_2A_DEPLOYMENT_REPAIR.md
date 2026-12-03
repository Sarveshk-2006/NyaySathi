# NyaySathi — Phase 2A: Production Deployment & API Connectivity Repair Report

**Date:** 2026-12-03  
**Repository:** `d:\Nyay-Sathi\citizen-legal-buddy-main` (`https://github.com/Sarveshk-2006/NyaySathi`)  
**Target Production URL:** `https://citizen-legal-buddy.vercel.app/`  
**Status:** Local code, serverless runtime, configuration, and bundle verification **PASS**; live Vercel deployment **PENDING** user credential configuration & deployment trigger.

---

## 1. Every File Created or Modified in Phase 2A

### Created
- `api/package.json` — Isolates `/api/*` directory as `"type": "commonjs"` under root ESM `package.json`.
- `api/_lib/http.js` — Centralized origin-validated CORS (`applyCors`), HTTP method/preflight handling (`handlePreflightAndMethod`), and strict JSON body parsing (`parseJsonBody`).
- `PHASE_2A_DEPLOYMENT_REPAIR.md` — This Phase 2A repair and verification report.

### Modified
- `vercel.json` — Removed deprecated `"env": { "GEMINI_API_KEY": "@gemini_api_key" }`; replaced redundant self-rewrites with negative-lookahead SPA fallback `/((?!api/|assets/|downloads/|logo\\.png|robots\\.txt).*)` -> `/index.html`.
- `api/_lib/config.js` — Added `nodeEnv`, `vercelUrl`, and `gemini.timeoutMs` (`GEMINI_TIMEOUT_MS`, default `9000`).
- `api/_lib/gemini.js` — Added `AbortController` timeouts, structured `{ ok, status, error }` return values (`503` missing key, `429` rate limit, `502` upstream/auth error, `504` timeout), key-safe logging (no partial keys), and multi-part candidate text assembly.
- `api/smart-chat.js` — Added `handlePreflightAndMethod`, `parseJsonBody`, input validation (`400`), and proper HTTP error propagation (`4xx`/`5xx`).
- `api/predict-case.js` — Added `handlePreflightAndMethod`, `parseJsonBody`, input validation (`400`), and proper HTTP error propagation.
- `api/predict-outcome.js` — Added `handlePreflightAndMethod`, `parseJsonBody`, input validation (`400`), and proper HTTP error propagation.
- `api/generate-document.js` — Added `handlePreflightAndMethod`, `parseJsonBody`, strict `docType`/`formData` validation (`400`), and proper HTTP error propagation.
- `api/recent-verdicts.js` — Added `handlePreflightAndMethod`, proper HTTP error propagation, and HTTP `502` on malformed AI JSON instead of returning fabricated fallback verdict objects with `200 OK`.
- `api/analyze-document.js` — Added `handlePreflightAndMethod`, 4.5 MB Vercel payload limit guard (`413`), and proper HTTP error propagation (preserving existing basic extraction for Phase 2B).
- `api/upload-and-summarize.js` — Added `handlePreflightAndMethod`, 4.5 MB payload limit guard (`413`), and proper HTTP error propagation.
- `api/advocates.js` — Migrated to `handlePreflightAndMethod` (origin-checked CORS); remains independent of `GEMINI_API_KEY`.
- `api/cases/[crimeType].js` — Migrated to `handlePreflightAndMethod`; returns HTTP `501` (`{ error, cases: [], crimeType }`) so `CaseLawDatabase.tsx` handles cloud MySQL unavailability cleanly instead of crashing on `.map()`.
- `src/components/pages/SmartLegalChat.tsx` — Added `!response.ok` handling to display `{ error }` and avoid persisting failed responses to Firestore history.
- `src/components/pages/CasePredictor.tsx` — Added `!response.ok || !data?.text` error check before updating UI/Firestore.
- `src/components/pages/DocumentGenerator.tsx` — Added `!response.ok || !data?.text` error check before updating UI/Firestore.
- `src/components/pages/CaseOutcomePredictor.tsx` — Surfaced server `{ error }` message on `!response.ok`.
- `src/components/pages/DocumentAnalyzer.tsx` — Surfaced server `{ error }` message on `!response.ok`.
- `backend/.env.example`, `ENVIRONMENT_SETUP.md`, `NYAYSATHI_API_PRODUCTION_AUDIT.md` — Updated documentation for `GEMINI_TIMEOUT_MS` and Phase 2A status.

*(Note: Frontend `apiUrl(...)` centralization in `src/config/env.ts` and `vite.config.ts` `/api` dev proxy were established in Phase 1 and verified in Phase 2A.)*

---

## 2. Every Deployment Issue Fixed

1. **Removed Blocking Legacy Vercel Secret Syntax:** Deleted `"env": { "GEMINI_API_KEY": "@gemini_api_key" }` from `vercel.json`, which prevented Vercel deployments when the legacy `@gemini_api_key` secret was absent and left the old `http://localhost:8001` build live.
2. **Resolved CommonJS / ESM Crash in `/api/*`:** Added `api/package.json` (`{"type":"commonjs"}`) so Node.js (`v22.20.0`) and Vercel `@vercel/node` cleanly execute CommonJS `api/*.js` handlers despite `"type": "module"` in root `package.json`.
3. **Fixed Route Interception & SPA Fallback in `vercel.json`:** Replaced self-referencing `/api/*` rewrites with a single negative-lookahead SPA rewrite excluding `/api/`, `/assets/`, `/downloads/`, `/logo.png`, and `/robots.txt`, ensuring API requests and static assets are never redirected to `/index.html`.
4. **Eliminated Silent `200 OK` AI Failures & Hanging Timeouts:** Replaced warning-string `200` payloads with explicit HTTP `429`/`502`/`503`/`504` responses, enforced a `9000ms` default upstream timeout (`GEMINI_TIMEOUT_MS`), and updated frontend callers to handle `!response.ok`.
5. **Removed Blind Wildcard CORS in Serverless Functions:** Replaced `Access-Control-Allow-Origin: *` across all 9 `api/*.js` handlers with `applyCors()` validating `CORS_ALLOWED_ORIGINS`, same-origin `Host`, `VERCEL_URL`, and local Vite dev origins.

---

## 3. Serverless API Routes & Status

| Route | Method | Auth/Key Required | Missing-Key / Invalid Input Status | Local Handler Test | Live Production Status |
|---|---|---|---|---|---|
| `/api/smart-chat` | `POST` | `GEMINI_API_KEY` | `405`, `400`, `503` | **PASS** | **PENDING DEPLOY** (currently `404` on stale prod) |
| `/api/predict-case` | `POST` | `GEMINI_API_KEY` | `405`, `400`, `503` | **PASS** | **PENDING DEPLOY** |
| `/api/predict-outcome` | `POST` | `GEMINI_API_KEY` | `405`, `400`, `503` | **PASS** | **PENDING DEPLOY** |
| `/api/generate-document` | `POST` | `GEMINI_API_KEY` | `405`, `400`, `503` | **PASS** | **PENDING DEPLOY** |
| `/api/analyze-document` | `POST` | `GEMINI_API_KEY` | `405`, `400`, `413`, `503` | **PASS** (Phase 2A contract; binary PDF parser is Phase 2B) | **PENDING DEPLOY** |
| `/api/upload-and-summarize` | `POST` | `GEMINI_API_KEY` | `405`, `400`, `413`, `503` | **PASS** (Phase 2A contract; binary PDF parser is Phase 2B) | **PENDING DEPLOY** |
| `/api/recent-verdicts` | `GET` | `GEMINI_API_KEY` | `405`, `503`, `502` | **PASS** | **PENDING DEPLOY** |
| `/api/advocates` | `GET` | None | `405`, `200` (18 advocates) | **PASS** | **PENDING DEPLOY** |
| `/api/cases/[crimeType]` | `GET` | None (MySQL N/A on Vercel) | `405`, `501` (`cases: []`) | **PASS** | **PENDING DEPLOY** |

*(Note: `/api/sync/court-to-citizen`, `/api/notifications/send`, `/api/sms/send`, `/api/email/send` in `src/services/bidirectionalSync.ts` remain unimplemented on both Express and Vercel and are outside Phase 2A scope.)*

---

## 4. Build and Test Results

| Check | Command / Method | Result | Observed Output |
|---|---|---|---|
| **TypeScript Check** | `npx tsc --noEmit` | **PASS** (`exit 0`) | 0 errors |
| **Production Vite Build** | `npm run build` | **PASS** (`exit 0`) | Built `dist/assets/index-sSWSkpRv.js` (2025 modules) |
| **Bundle URL & `localhost:8001` Scan** | Node scan of `dist/assets/*.js` | **PASS** | `hasLocalhost8001: false`; relative `/api/*` paths present (`/api/advocates`, `/api/analyze-document`, `/api/cases/`, `/api/generate-document`, `/api/predict-case`, `/api/predict-outcome`, `/api/recent-verdicts`, `/api/smart-chat`) |
| **Serverless CJS & ESM Import Check** | `require()` + dynamic `import()` on all 12 `api/**/*.js` files | **PASS** | `IMPORT_TEST_PASS: 12 files` |
| **Handler Contract, Missing-Key, CORS & Body Tests** | In-process Node test runner (`test_api_phase2a.cjs`) | **PASS** | All 9 endpoints verified (`405`, `400`, `503`, `200`, `501`), disallowed CORS origin blocked |
| **Gemini Upstream Error & Timeout Tests** | Mocked `fetch` (`test_gemini_mock.cjs`) | **PASS** | `403 -> 502`, `429 -> 429`, `AbortError -> 504`, `200 -> ok` |
| **`vercel.json` Rewrite Validation** | JSON parse + regex test | **PASS** | `/api/*`, `/assets/*`, `/downloads/*`, `/logo.png`, `/robots.txt` excluded from `/index.html`; SPA routes matched |
| **Live Production (`citizen-legal-buddy.vercel.app`)** | Not redeployed in Phase 2A | **PENDING** | Live site still serves pre-`0e09fff` build until changes are pushed/deployed to Vercel |

---

## 5. Remaining Blockers

1. **Vercel Deployment & Secrets Configuration Required:** Live `https://citizen-legal-buddy.vercel.app/` has not yet been redeployed with these fixes, and `GEMINI_API_KEY` + `VITE_FIREBASE_*` must be present in Vercel Project Environment Variables before testing live AI/Auth features.
2. **Live Gemini Provider Key Unavailable Locally:** End-to-end live Gemini API calls could not be executed locally because no valid `GEMINI_API_KEY` was supplied in `backend/.env` (upstream behavior was verified with mocked `fetch`).
3. **Out-of-Scope Items Reserved for Next Phases:**
   - Binary PDF/DOCX parsing in serverless (`api/analyze-document.js`, `api/upload-and-summarize.js`) and `pdf-parse` v2 fix in `backend/index.js`.
   - Unified Firestore security rules, `CourtAuthContext` real role checks, and `CasesContext` auth gating.
   - Missing `/api/sync/*`, `/api/notifications/send`, `/api/sms/send`, `/api/email/send` endpoints.

---

## 6. Exact Vercel Environment Variables Required

Configure in **Vercel Dashboard -> Project Settings -> Environment Variables** (enable for **Production**, **Preview**, and **Development**):

| Variable | Scope | Required | Notes |
|---|---|---|---|
| `GEMINI_API_KEY` | Server-side only | **Required** | Valid Google AI Studio key (supports comma-separated keys) |
| `VITE_FIREBASE_API_KEY` | Frontend (build-time) | **Required** | Firebase Web App API Key |
| `VITE_FIREBASE_AUTH_DOMAIN` | Frontend (build-time) | **Required** | e.g. `citizen-legal-buddy.firebaseapp.com` |
| `VITE_FIREBASE_PROJECT_ID` | Frontend (build-time) | **Required** | e.g. `citizen-legal-buddy` |
| `VITE_FIREBASE_STORAGE_BUCKET` | Frontend (build-time) | **Required** | e.g. `citizen-legal-buddy.firebasestorage.app` |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Frontend (build-time) | **Required** | Firebase Sender ID |
| `VITE_FIREBASE_APP_ID` | Frontend (build-time) | **Required** | Firebase App ID |
| `VITE_FIREBASE_MEASUREMENT_ID` | Frontend (build-time) | Optional | Firebase Analytics ID |
| `VITE_API_BASE_URL` | Frontend (build-time) | Optional | **Leave empty** for same-origin Vercel `/api/*` |
| `CORS_ALLOWED_ORIGINS` | Server-side only | Optional | e.g. `https://citizen-legal-buddy.vercel.app` |
| `GEMINI_MODELS` | Server-side only | Optional | Default: `gemini-2.5-flash,gemini-2.0-flash,gemini-1.5-flash,gemini-1.5-pro` |
| `GEMINI_TIMEOUT_MS` | Server-side only | Optional | Default: `9000` |
| `ADVOCATES_PDF_URL` | Server-side only | Optional | Source PDF URL for `/api/advocates` |

---

## 7. Deployment Instructions

1. Ensure none of `.env`, `.env.local`, or `backend/.env` are staged (`git status` shows only `.env.example` and code/doc files).
2. Commit and push the Phase 2A changes to GitHub (`main` branch), or trigger a deployment via `vercel --prod` after confirming environment variables are saved in Vercel Project Settings.
3. Wait for the Vercel build to finish with status **Ready** (confirming `dist/` and all `/api/*` serverless functions built without errors).

---

## 8. Production Verification Checklist

After Vercel deployment completes:
- [ ] `GET https://citizen-legal-buddy.vercel.app/` returns `200 OK` and serves the new bundle (no `localhost:8001` references).
- [ ] `GET https://citizen-legal-buddy.vercel.app/api/advocates` returns `200 OK` with `{ advocates: [...] }`.
- [ ] `GET https://citizen-legal-buddy.vercel.app/api/cases/Theft` returns `501` JSON (not HTML `index.html` and not `404 NOT_FOUND`).
- [ ] `POST https://citizen-legal-buddy.vercel.app/api/smart-chat` with `{ "message": "What is an FIR?" }` returns `200 OK` with `{ text, sources }`.
- [ ] `POST https://citizen-legal-buddy.vercel.app/api/predict-case` returns `200 OK` with `{ text, sources }`.
- [ ] `POST https://citizen-legal-buddy.vercel.app/api/predict-outcome` returns `200 OK` with `{ prediction, confidence, analysis }`.
- [ ] `POST https://citizen-legal-buddy.vercel.app/api/generate-document` returns `200 OK` with `{ text }`.
- [ ] `GET https://citizen-legal-buddy.vercel.app/api/recent-verdicts` returns `200 OK` with `{ verdicts: [...] }`.
- [ ] `POST https://citizen-legal-buddy.vercel.app/api/analyze-document` with a `.txt` upload returns `200 OK` with `{ text, fileName }`.
- [ ] `GET https://citizen-legal-buddy.vercel.app/logo.png` and `/robots.txt` return `200 OK` with their respective static content types.
- [ ] Firebase Authentication (Email/Google/GitHub) signs in cleanly on production.

