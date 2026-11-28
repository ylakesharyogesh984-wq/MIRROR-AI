# MIRROR AI — Production Backend Deployment & EAS APK Guide

## 1. Backend Architecture & Persistence Notes
- **Server**: FastAPI + Uvicorn (`uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000} --workers 1`).
  - Run with `--workers 1` so SQLite WAL writes and the in-memory sliding-window rate limiters remain consistent inside a single process.
- **Database**: SQLite stored at `DATABASE_PATH` (recommended: `/data/mirror_ai.db` on a mounted persistent volume). `init_db()` creates parent directories and all tables automatically at startup without deleting existing data.
- **Uploads**: Images (`<= 4 MB`) and PDFs (`<= 10 MB`) are validated and processed in memory; no temporary upload directories or raw uploaded files are left on disk.
- **Health Check**: `GET /health` returns service readiness, SQLite connectivity, and `gemini.api_key_configured` (never exposes `GEMINI_API_KEY` or server paths in `APP_ENV=production`).

## 2. Required Production Environment Variables
Configure these in your hosting provider's **Environment / Secret Manager** (never commit `.env`):

| Variable | Recommended Value | Notes |
| --- | --- | --- |
| `APP_ENV` | `production` | Disables `/docs` and redacts DB path in `/health` |
| `GEMINI_API_KEY` | *(secret)* | Obtain from Google AI Studio; store only as backend secret |
| `GEMINI_MODEL` | `gemini-2.5-flash` | Official `google-genai` model |
| `DATABASE_PATH` | `/data/mirror_ai.db` | Must reside on a mounted persistent volume |
| `CORS_ORIGINS` | `*` | Native Android requests do not require browser cookies |
| `VISION_RATE_LIMIT_PER_MINUTE` | `10` | Per-IP cost protection |
| `CHAT_RATE_LIMIT_PER_MINUTE` | `20` | Per-IP cost protection |
| `DOCUMENT_RATE_LIMIT_PER_MINUTE` | `10` | Per-IP cost protection |

## 3. Recommended Persistent-Disk Hosts (Low / Free Tier Friendly)
1. **Render (Web Service + Persistent Disk)** or **Railway (Service + Volume)** or **Fly.io (App + Volume)**:
   - Set the root/build directory to `backend/` (uses [Dockerfile](file:///Users/yogeshlakeshar/desktop/MIRROR-AI/backend/Dockerfile) or [Procfile](file:///Users/yogeshlakeshar/desktop/MIRROR-AI/backend/Procfile)).
   - Attach a persistent disk/volume mounted at `/data`.
   - Add `GEMINI_API_KEY` and the variables above in the platform's Secrets / Environment Variables UI.
   - Set Health Check Path to `/health`.
   - Verify after deploy: `curl https://<your-backend-host>/health` returns `"status": "ok"` and `"api_key_configured": true`.

## 4. Android EAS Preview APK Preparation
1. Open [frontend/eas.json](file:///Users/yogeshlakeshar/desktop/MIRROR-AI/frontend/eas.json) and replace `https://api.your-mirror-ai-host.com` under `build.preview.env.EXPO_PUBLIC_API_URL` (and `build.production.env`) with your deployed **HTTPS** backend URL.
2. Authenticate and initialize EAS (once per developer account):
   ```bash
   cd frontend
   npx eas-cli login
   npx eas-cli init
   ```
3. Build the installable Android APK (`buildType: "apk"` in `preview` profile):
   ```bash
   npx eas-cli build -p android --profile preview
   ```
4. Install the generated `.apk` on your Android phone from the Expo build page or QR code.
