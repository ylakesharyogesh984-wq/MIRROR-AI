#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(cd "${SCRIPT_DIR}/.." && pwd)"
BACKEND_DIR="${PROJECT_ROOT}/backend"
FRONTEND_DIR="${PROJECT_ROOT}/frontend"
PID_DIR="${PROJECT_ROOT}/.pids"
LOG_DIR="${PROJECT_ROOT}/logs"

mkdir -p "${PID_DIR}" "${LOG_DIR}"

BACKEND_PID_FILE="${PID_DIR}/backend.pid"
FRONTEND_PID_FILE="${PID_DIR}/frontend.pid"

is_running() {
  local pid_file="$1"
  if [[ -f "${pid_file}" ]]; then
    local pid
    pid="$(cat "${pid_file}")"
    if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
      return 0
    fi
    rm -f "${pid_file}"
  fi
  return 1
}

if [[ ! -x "${BACKEND_DIR}/.venv/bin/uvicorn" ]]; then
  echo "Error: Python virtual environment not found at ${BACKEND_DIR}/.venv"
  echo "Run: python3 -m venv backend/.venv && backend/.venv/bin/pip install -r backend/requirements.txt"
  exit 1
fi

if [[ ! -d "${FRONTEND_DIR}/node_modules" ]]; then
  echo "Error: Frontend dependencies not found at ${FRONTEND_DIR}/node_modules"
  echo "Run: cd frontend && npm install"
  exit 1
fi

if is_running "${BACKEND_PID_FILE}"; then
  echo "Backend already running (PID $(cat "${BACKEND_PID_FILE}"))."
else
  echo "Starting MIRROR AI FastAPI backend..."
  (
    cd "${BACKEND_DIR}"
    nohup "${BACKEND_DIR}/.venv/bin/uvicorn" app.main:app --host 0.0.0.0 --port 8000 \
      > "${LOG_DIR}/backend.log" 2>&1 < /dev/null &
    echo $! > "${BACKEND_PID_FILE}"
  )

  # Wait up to 10 seconds for the backend health endpoint to respond.
  for _ in $(seq 1 20); do
    if curl --noproxy 127.0.0.1,localhost -fsS "http://127.0.0.1:8000/health" >/dev/null 2>&1; then
      break
    fi
    sleep 0.5
  done

  if curl --noproxy 127.0.0.1,localhost -fsS "http://127.0.0.1:8000/health" >/dev/null 2>&1; then
    echo "Backend healthy at http://127.0.0.1:8000 (PID $(cat "${BACKEND_PID_FILE}"))."
  else
    echo "Backend failed health check. Inspect ${LOG_DIR}/backend.log"
    exit 1
  fi
fi

if is_running "${FRONTEND_PID_FILE}"; then
  echo "Frontend already running (PID $(cat "${FRONTEND_PID_FILE}"))."
else
  echo "Starting MIRROR AI Expo frontend..."
  (
    cd "${FRONTEND_DIR}"
    nohup env EXPO_NO_TELEMETRY=1 "${FRONTEND_DIR}/node_modules/.bin/expo" start --port 8081 \
      > "${LOG_DIR}/frontend.log" 2>&1 < /dev/null &
    echo $! > "${FRONTEND_PID_FILE}"
  )
  sleep 2
  if is_running "${FRONTEND_PID_FILE}"; then
    echo "Frontend Metro bundler started on port 8081 (PID $(cat "${FRONTEND_PID_FILE}"))."
  else
    echo "Frontend failed to start. Inspect ${LOG_DIR}/frontend.log"
    exit 1
  fi
fi

echo ""
echo "Logs:"
echo "  Backend : ${LOG_DIR}/backend.log"
echo "  Frontend: ${LOG_DIR}/frontend.log"
echo "Stop services with: ./scripts/stop.sh"
