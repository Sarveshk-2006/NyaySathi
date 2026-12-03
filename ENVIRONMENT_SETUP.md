# NyaySathi (Citizen Legal Buddy) — Environment Setup Guide

This guide documents all environment variables used across the NyaySathi frontend, Vercel serverless API routes, Express backend, and FastAPI backend, along with local and production configuration steps.

> **Security Rule:** Never commit real `.env`, `.env.local`, or `backend/.env` files to Git, and never place private server keys (`GEMINI_API_KEY`, `MYSQL_PASSWORD`) in `VITE_*` variables.

---

## 1. Environment File Locations

| Scope | Template File (Tracked in Git) | Local Runtime File (Gitignored) | Centralized Config Module |
|---|---|---|---|
| **Frontend (Vite + React + Firebase)** | `.env.example` | `.env.local` (or `.env`) | `src/config/env.ts` |
| **Vercel Serverless Functions (`/api/*`)** | `backend/.env.example` | Vercel Project Environment Variables (or root `.env` with `vercel dev`) | `api/_lib/config.js` |
| **Express Backend (`backend/index.js`)** | `backend/.env.example` | `backend/.env` | `backend/config/env.js` |
| **FastAPI Backend (`backend/main.py`)** | `backend/.env.example` | `backend/.env` | `backend/config.py` |

---

## 2. Complete Environment Variable Inventory

### 2.1 Frontend Variables (`VITE_*` — Public Client Bundle)

> Note: Vite embeds `VITE_*` variables into the static browser bundle **at build time**. Any change to `VITE_*` variables requires rebuilding/redeploying the frontend.

| Variable Name | Provider / Service | Scope | Required / Optional | Dependent Features | Where to Obtain | Visibility | Production Hosting Location |
|---|---|---|---|---|---|---|---|
| `VITE_API_BASE_URL` | Backend API | Frontend | Optional | All `/api/*` calls when backend is hosted separately from frontend; leave empty for same-origin Vercel `/api/*` or Vite dev proxy | Your deployed backend URL (or blank for same-origin) | Public | Vercel -> Project Settings -> Environment Variables |
| `VITE_FIREBASE_API_KEY` | Firebase | Frontend | **Required** | Auth (Email/Google/GitHub) & Firestore initialization | Firebase Console -> Project Settings -> General -> Web App Config | Public (Web client identifier) | Vercel -> Project Settings -> Environment Variables |
| `VITE_FIREBASE_AUTH_DOMAIN` | Firebase | Frontend | **Required** | Firebase Auth & OAuth popup redirects | Firebase Console -> Project Settings | Public | Vercel -> Project Settings -> Environment Variables |
| `VITE_FIREBASE_PROJECT_ID` | Firebase | Frontend | **Required** | Firestore & Auth project routing | Firebase Console -> Project Settings | Public | Vercel -> Project Settings -> Environment Variables |
| `VITE_FIREBASE_STORAGE_BUCKET` | Firebase | Frontend | **Required** | Firebase Storage / app config | Firebase Console -> Project Settings | Public | Vercel -> Project Settings -> Environment Variables |
| `VITE_FIREBASE_MESSAGING_SENDER_ID` | Firebase | Frontend | **Required** | Firebase app config | Firebase Console -> Project Settings | Public | Vercel -> Project Settings -> Environment Variables |
| `VITE_FIREBASE_APP_ID` | Firebase | Frontend | **Required** | Firebase SDK initialization | Firebase Console -> Project Settings | Public | Vercel -> Project Settings -> Environment Variables |
| `VITE_FIREBASE_MEASUREMENT_ID` | Firebase Analytics | Frontend | Optional | Google Analytics for Firebase | Firebase Console -> Project Settings | Public | Vercel -> Project Settings -> Environment Variables |
| `VITE_DEV_API_PROXY` | Vite Dev Server | Local Dev Only | Optional | Proxies `/api/*` during `npm run dev` (defaults to `http://localhost:8001`) | Local backend port | Public (local) | Not used in production |

### 2.2 Backend / Serverless Variables (Server-Side Only — Never `VITE_*`)

| Variable Name | Provider / Service | Scope | Required / Optional | Dependent Features | Where to Obtain | Visibility | Production Hosting Location |
|---|---|---|---|---|---|---|---|
| `GEMINI_API_KEY` | Google Gemini API (`generativelanguage.googleapis.com`) | Backend / Vercel Serverless | **Required** (for AI features) | Smart Chat, Case Predictor, Case Outcome Predictor, Document Generator, Document Analyzer, Document Summarizer, Recent Verdicts | [Google AI Studio](https://aistudio.google.com/app/apikey) | **SECRET** | Vercel Server Env Vars (Production, Preview, Development) and/or external backend host (Render/Railway/Cloud Run) |
| `GEMINI_MODELS` | Google Gemini API | Backend / Vercel Serverless | Optional | Overrides default fallback model list (`gemini-2.5-flash,gemini-2.0-flash,gemini-1.5-flash,gemini-1.5-pro`) | Supported models in Google AI Studio | Non-secret config | Vercel / Backend Host |
| `GEMINI_TIMEOUT_MS` | Google Gemini API | Vercel Serverless | Optional | Upstream fetch timeout per Gemini request in ms (defaults to `9000` to fit Vercel 10s Hobby limit) | Tune per hosting plan | Non-secret config | Vercel |
| `PORT` | Express (`backend/index.js`) | Backend | Optional | HTTP listen port for Express server (defaults to `8001`) | Hosting platform (`PORT` auto-injected on Render/Railway) | Non-secret config | External Backend Host |
| `CORS_ALLOWED_ORIGINS` | Express / FastAPI / Serverless | Backend | Optional (Recommended in Prod) | Restricts `Access-Control-Allow-Origin` to trusted frontend origins (comma-separated) | Your frontend domain(s), e.g. `https://citizen-legal-buddy.vercel.app` | Non-secret config | Vercel / External Backend Host |
| `ADVOCATES_PDF_URL` | Govt/Bar PDF Source | Backend / Vercel Serverless | Optional | Source PDF URL for `/api/advocates` (defaults to S3WaaS PDF URL) | Official advocate directory PDF URL | Non-secret config | Vercel / External Backend Host |
| `MYSQL_HOST` | MySQL (`mysql2`) | Express Backend | Optional | `/api/cases/:crimeType` and historical case lookup in `/api/predict-outcome` | Local MySQL or managed MySQL host | Config | External Backend Host (not available on Vercel serverless without cloud MySQL) |
| `MYSQL_PORT` | MySQL (`mysql2`) | Express Backend | Optional | MySQL TCP port (defaults to `3306`) | MySQL server | Config | External Backend Host |
| `MYSQL_USER` | MySQL (`mysql2`) | Express Backend | Optional | MySQL database username | MySQL server | Config / Credential | External Backend Host |
| `MYSQL_PASSWORD` | MySQL (`mysql2`) | Express Backend | Optional | MySQL database password | MySQL server | **SECRET** | External Backend Host |
| `MYSQL_DATABASE` | MySQL (`mysql2`) | Express Backend | Optional | MySQL schema name (defaults to `nyay_saathi_db`) | MySQL server | Config | External Backend Host |

---

## 3. Local Development Setup

### Step 1: Create Local Environment Files

1. **Frontend (`.env.local` in project root):**
   ```powershell
   Copy-Item .env.example .env.local
   ```
   Fill in your `VITE_FIREBASE_*` values from the Firebase Console. Leave `VITE_API_BASE_URL=` empty so Vite proxies `/api/*` to the local Express backend on port `8001`.

2. **Backend (`backend/.env`):**
   ```powershell
   Copy-Item backend\.env.example backend\.env
   ```
   Set `GEMINI_API_KEY=<your-google-ai-studio-key>`.
   If you use the local MySQL case database (`nyay_saathi_db`), also set `MYSQL_HOST`, `MYSQL_USER`, `MYSQL_PASSWORD`, and `MYSQL_DATABASE`. If not configured, the Express backend will still start and serve all AI and mock-advocate endpoints without crashing.

### Step 2: Run Frontend and Backend Locally

**Terminal 1 — Express Backend (Recommended local backend, port `8001`):**
```powershell
cd backend
npm install
node index.js
```

*(Alternative: Python FastAPI backend for subset endpoints on port `8000`)*:
```powershell
cd backend
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn main:app --reload --host 0.0.0.0 --port 8000
```
*(If running FastAPI on port `8000`, set `VITE_DEV_API_PROXY=http://localhost:8000` or `VITE_API_BASE_URL=http://localhost:8000`.)*

**Terminal 2 — Frontend (Vite dev server, port `5173`):**
```powershell
npm install
npm run dev
```

---

## 4. Production Configuration

### 4.1 Vercel (Frontend + `/api/*` Serverless Functions)

1. Open **Vercel Dashboard -> Project (`citizen-legal-buddy`) -> Settings -> Environment Variables**.
2. Add **Server-side** variables (enable for **Production**, **Preview**, and **Development**):
   - `GEMINI_API_KEY` (Secret — your valid Google AI Studio API key; comma-separated for rotation)
   - `GEMINI_MODELS` (Optional — e.g. `gemini-2.5-flash,gemini-2.0-flash`)
   - `CORS_ALLOWED_ORIGINS` (Optional — e.g. `https://citizen-legal-buddy.vercel.app`)
   - `ADVOCATES_PDF_URL` (Optional)
3. Add **Frontend (`VITE_*`)** variables (enable for **Production**, **Preview**, and **Development**):
   - `VITE_FIREBASE_API_KEY`
   - `VITE_FIREBASE_AUTH_DOMAIN`
   - `VITE_FIREBASE_PROJECT_ID`
   - `VITE_FIREBASE_STORAGE_BUCKET`
   - `VITE_FIREBASE_MESSAGING_SENDER_ID`
   - `VITE_FIREBASE_APP_ID`
   - `VITE_FIREBASE_MEASUREMENT_ID` (optional)
   - `VITE_API_BASE_URL` (leave unset/empty when using Vercel `/api/*` serverless functions; set to external backend URL only if routing API calls outside Vercel)
4. **Deployment Compatibility (Completed in Phase 2A):** The legacy `"env": { "GEMINI_API_KEY": "@gemini_api_key" }` block in `vercel.json` has been removed and `api/package.json` (`{"type":"commonjs"}`) has been added. Ensure all required variables above are saved in Vercel Project Settings, then push/deploy to Vercel.

### 4.2 External Backend Hosting (If deploying `backend/` separately on Render / Railway / Cloud Run)

1. Configure `GEMINI_API_KEY`, `PORT`, `CORS_ALLOWED_ORIGINS=https://citizen-legal-buddy.vercel.app`, and (if using MySQL) `MYSQL_HOST`, `MYSQL_PORT`, `MYSQL_USER`, `MYSQL_PASSWORD`, `MYSQL_DATABASE` in the backend host's Secret/Environment settings.
2. Set `VITE_API_BASE_URL=https://<your-backend-domain>` in Vercel Environment Variables and trigger a Vercel rebuild.

---

## 5. Which Changes Require a Redeployment or Restart?

| Variable Type | Local Change Effect | Production Change Effect |
|---|---|---|
| `VITE_*` (Frontend) | Restart `npm run dev` (or Vite reloads `.env.local`) | **Requires full Vercel rebuild & redeploy** (values are baked into `dist/assets/*.js` at build time) |
| `GEMINI_API_KEY` / Server Vars on Vercel | Restart `node index.js` / `uvicorn` | **Requires Vercel redeploy** for serverless functions to receive updated environment snapshots |
| `GEMINI_API_KEY` / MySQL Vars on External Host | Restart Express / FastAPI process | Restart / redeploy backend service on Render / Railway / Cloud Run |

---

## 6. Troubleshooting Missing Configuration

- **Browser console shows `[Config] Missing required Firebase environment variable(s)`**:
  Ensure `.env.local` exists in the project root locally, or all `VITE_FIREBASE_*` keys are configured in Vercel for the active environment (`Production` / `Preview`) and redeployed.
- **API returns `Server is not configured with a GEMINI_API_KEY`**:
  Ensure `GEMINI_API_KEY` is set in `backend/.env` locally or in Vercel Project Settings (without `VITE_` prefix).
- **Frontend calls `http://localhost:8001` on the live site**:
  Your Vercel deployment is serving a stale build prior to commit `0e09fff` (likely blocked by `vercel.json` secret reference `@gemini_api_key`). Fix `vercel.json` and trigger a fresh Vercel deployment.
- **API calls return `404` on `http://localhost:5173/api/*`**:
  Ensure `backend/index.js` is running on port `8001` and `vite.config.ts` dev proxy is active.

