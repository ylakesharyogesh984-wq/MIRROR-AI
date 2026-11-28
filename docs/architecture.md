# MIRROR AI — Architecture & Setup Notes

## Overview
MIRROR AI is a visual intelligence and personal AI assistant built for Android using React Native (Expo, JavaScript) and a Python FastAPI backend backed by SQLite and Google Gemini (`google-genai`).

## Current Scope (Step 1: Foundation)
- Monorepo layout (`frontend/`, `backend/`, `docs/`, `scripts/`)
- FastAPI service with SQLite persistence and `/health` check endpoint
- Expo React Native (JavaScript) app wired to query backend `/health`
- Environment configuration, `.gitignore`, and lifecycle scripts (`scripts/start.sh`, `scripts/stop.sh`)
