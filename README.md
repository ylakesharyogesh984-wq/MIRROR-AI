# MIRROR AI

MIRROR AI is an Android visual intelligence and personal AI assistant built with React Native (Expo, JavaScript), Python FastAPI, SQLite, and the official Google Gemini (`google-genai`) Python SDK.

## Project Structure

```text
MIRROR-AI/
  frontend/       # React Native (Expo, JavaScript) mobile app + EAS config
  backend/        # Python FastAPI service, SQLite database, Gemini SDK config
  docs/           # Architecture & development documentation
  scripts/        # start.sh and stop.sh service lifecycle scripts
  README.md
```

## Prerequisites

- **Node.js** (v20+ recommended; tested on v24.12.0) & **npm**
- **Python** (3.11+ recommended; tested on 3.14.5)
- **Git**

## Setup

### 1. Backend (FastAPI + SQLite)

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
cp .env.example .env   # Add GEMINI_API_KEY when ready
```

### 2. Frontend (Expo React Native)

```bash
cd frontend
npm install
cp .env.example .env
```

> **Networking note:**
> - Web / iOS simulator: `EXPO_PUBLIC_API_URL=http://localhost:8000`
> - Android emulator: `http://10.0.2.2:8000` (auto-mapped when `localhost` is used on Android)
> - Physical Android device: `http://<YOUR_LOCAL_LAN_IP>:8000`

## Running Both Services

From `MIRROR-AI/`:

```bash
./scripts/start.sh
```

Stop both services:

```bash
./scripts/stop.sh
```

## Health Check API

`GET http://localhost:8000/health`

Verifies:
- FastAPI service status
- SQLite connectivity and version
- `google-genai` SDK and API key configuration state

## Testing

Backend unit tests:

```bash
cd backend
.venv/bin/pytest -v
```

## Android APK Builds (Expo EAS)

`frontend/eas.json` includes a `preview` profile configured to output an Android `.apk` (`"buildType": "apk"`).

```bash
cd frontend
npx eas-cli build -p android --profile preview
```
