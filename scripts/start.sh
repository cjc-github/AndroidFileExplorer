#!/usr/bin/env bash
# Start both services in the foreground and wait until they answer.
#
#   ./scripts/start.sh                                   # backend :8010 + frontend :10012
#   ./scripts/start.sh --backend 18010 --frontend 11012  # use other ports
#   ./scripts/start.sh stop                              # stop both
#
# Logs go to <project>/backend/logs/ and <project>/frontend/logs/.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")/.." && pwd)"
BACKEND_LOG_DIR="${ROOT_DIR}/backend/logs"
FRONTEND_LOG_DIR="${ROOT_DIR}/frontend/logs"
VENV_DIR="${ROOT_DIR}/backend/.venv"
VENV_PY="${VENV_DIR}/bin/python"
BACKEND_PORT="${SERVER_PORT:-8010}"
FRONTEND_PORT="${FRONTEND_PORT:-10012}"
BIND_HOST="${BIND_HOST:-0.0.0.0}"
ACTION="start"

usage() {
  cat <<EOF
用法: $0 [start|stop] [--backend <port>] [--frontend <port>]

  start              前台启动前后端（默认）
  stop               停止前后端
  --backend <port>   后端端口（默认 8010，也可用环境变量 SERVER_PORT）
  --frontend <port>  前端端口（默认 10012，也可用环境变量 FRONTEND_PORT）
  -h, --help         显示帮助

示例:
  $0
  $0 --backend 18010 --frontend 11012
  $0 stop
EOF
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    start|stop)
      ACTION="$1"
      shift
      ;;
    --backend)
      if [[ $# -lt 2 || "$2" == -* ]]; then
        echo "[error] --backend 需要端口参数" >&2
        usage >&2
        exit 2
      fi
      BACKEND_PORT="$2"
      shift 2
      ;;
    --backend=*)
      BACKEND_PORT="${1#*=}"
      shift
      ;;
    --frontend)
      if [[ $# -lt 2 || "$2" == -* ]]; then
        echo "[error] --frontend 需要端口参数" >&2
        usage >&2
        exit 2
      fi
      FRONTEND_PORT="$2"
      shift 2
      ;;
    --frontend=*)
      FRONTEND_PORT="${1#*=}"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "[error] 未知参数: $1" >&2
      usage >&2
      exit 2
      ;;
  esac
done

validate_port() {
  local label="$1" value="$2"
  if [[ ! "${value}" =~ ^[0-9]{1,5}$ ]] || (( 10#${value} < 1 || 10#${value} > 65535 )); then
    echo "[error] ${label}端口无效: ${value}（需为 1-65535 的整数）" >&2
    exit 2
  fi
}

validate_port "后端" "${BACKEND_PORT}"
validate_port "前端" "${FRONTEND_PORT}"
BACKEND_PORT=$((10#${BACKEND_PORT}))
FRONTEND_PORT=$((10#${FRONTEND_PORT}))
if (( BACKEND_PORT == FRONTEND_PORT )); then
  echo "[error] 前后端端口不能相同: ${BACKEND_PORT}" >&2
  exit 2
fi

mkdir -p "${BACKEND_LOG_DIR}" "${FRONTEND_LOG_DIR}"

activate_venv() {
  if [[ ! -x "${VENV_PY}" ]]; then
    echo "[error] 缺少本地虚拟环境：${VENV_PY}" >&2
    return 1
  fi
  # Don't source .venv/bin/activate: its absolute VIRTUAL_ENV path goes stale
  # when the project directory moves.  Exports here stay inside this script and
  # its child processes, never touching the caller's system environment.
  export VIRTUAL_ENV="${VENV_DIR}"
  case ":${PATH}:" in
    *":${VENV_DIR}/bin:"*) ;;
    *) export PATH="${VENV_DIR}/bin:${PATH}" ;;
  esac
  unset PYTHONHOME PYTHONPATH PYTHONSTARTUP PYTHONUSERBASE
  export PYTHONNOUSERSITE=1
}

port_in_use() {
  local port="$1" probe=""
  if [[ -x "${VENV_PY}" ]]; then
    probe="${VENV_PY}"
  elif command -v python3 >/dev/null 2>&1; then
    probe="python3"
  elif command -v python >/dev/null 2>&1; then
    probe="python"
  fi
  if [[ -n "${probe}" ]]; then
    "${probe}" - "${port}" <<'PY'
import socket
import sys

sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
sock.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
try:
    sock.bind(("127.0.0.1", int(sys.argv[1])))
except OSError:
    raise SystemExit(0)
finally:
    sock.close()
raise SystemExit(1)
PY
    return $?
  fi
  (exec 3<>"/dev/tcp/127.0.0.1/${port}") 2>/dev/null
}

next_free_port() {
  local start_port="$1"
  shift
  local candidate=$((start_port + 1))
  local reserved clash
  while (( candidate <= 65535 )); do
    if ! port_in_use "${candidate}"; then
      clash=0
      for reserved in "$@"; do
        if (( candidate == reserved )); then
          clash=1
          break
        fi
      done
      if (( clash == 0 )); then
        echo "${candidate}"
        return 0
      fi
    fi
    ((candidate++))
  done
  return 1
}

ensure_ports_available() {
  local conflicts=()
  if port_in_use "${BACKEND_PORT}"; then
    conflicts+=("后端 ${BACKEND_PORT}")
  fi
  if port_in_use "${FRONTEND_PORT}"; then
    conflicts+=("前端 ${FRONTEND_PORT}")
  fi
  if (( ${#conflicts[@]} == 0 )); then
    return 0
  fi

  local hint_backend="${BACKEND_PORT}"
  local hint_frontend="${FRONTEND_PORT}"
  if port_in_use "${BACKEND_PORT}"; then
    hint_backend="$(next_free_port "${BACKEND_PORT}" "${FRONTEND_PORT}" || echo "<port>")"
  fi
  if port_in_use "${FRONTEND_PORT}"; then
    hint_frontend="$(next_free_port "${FRONTEND_PORT}" "${BACKEND_PORT}" "${hint_backend}" || echo "<port>")"
  fi

  echo "[error] 端口被占用: ${conflicts[*]}" >&2
  echo "        请关闭占用端口的进程，或改用其他端口启动，例如：" >&2
  echo "        $0 --frontend ${hint_frontend} --backend ${hint_backend}" >&2
  for port in "${BACKEND_PORT}" "${FRONTEND_PORT}"; do
    if port_in_use "${port}"; then
      echo "        查看端口占用: ss -ltnp | grep :${port}  或  lsof -iTCP:${port} -sTCP:LISTEN" >&2
    fi
  done
  return 1
}

stop_services() {
  local pidfile pid
  for pidfile in "${BACKEND_LOG_DIR}/backend.pid" "${FRONTEND_LOG_DIR}/frontend.pid"; do
    if [[ -f "${pidfile}" ]]; then
      pid="$(cat "${pidfile}" 2>/dev/null || true)"
      if [[ "${pid}" =~ ^[0-9]+$ ]] && kill -0 "${pid}" 2>/dev/null; then
        kill "${pid}" 2>/dev/null || true
      fi
      rm -f "${pidfile}"
    fi
  done
  pkill -f "${ROOT_DIR}/backend/.venv/bin/python -m app.main" 2>/dev/null || true
  pkill -f "${ROOT_DIR}/frontend/node_modules/.bin/vite" 2>/dev/null || true
  sleep 1
  if [[ "${ACTION}" == "stop" ]]; then
    echo "[stop] 服务已停止"
  fi
}

if [[ "${ACTION}" == "stop" ]]; then
  stop_services
  exit 0
fi

if ! bash "${ROOT_DIR}/scripts/check-env.sh" > "${BACKEND_LOG_DIR}/check-env.log" 2>&1; then
  echo "[error] 环境自检未通过，日志：${BACKEND_LOG_DIR}/check-env.log" >&2
  exit 1
fi

stop_services

if ! ensure_ports_available; then
  exit 1
fi

BACKEND_PID=""
FRONTEND_PID=""
cleanup_services() {
  trap - EXIT INT TERM
  local pid
  for pid in "${FRONTEND_PID:-}" "${BACKEND_PID:-}"; do
    if [[ -n "${pid}" ]] && kill -0 "${pid}" 2>/dev/null; then
      pkill -TERM -P "${pid}" 2>/dev/null || true
      kill "${pid}" 2>/dev/null || true
    fi
  done
  rm -f "${BACKEND_LOG_DIR}/backend.pid" "${FRONTEND_LOG_DIR}/frontend.pid"
  wait 2>/dev/null || true
}
trap cleanup_services EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

# --- backend -------------------------------------------------------------
(
  cd "${ROOT_DIR}/backend"
  activate_venv
  SERVER_HOST="${BIND_HOST}" SERVER_PORT="${BACKEND_PORT}" exec "${VENV_PY}" -m app.main
) > "${BACKEND_LOG_DIR}/backend.log" 2>&1 &
BACKEND_PID=$!
echo "${BACKEND_PID}" > "${BACKEND_LOG_DIR}/backend.pid"

# --- frontend ------------------------------------------------------------
(
  cd "${ROOT_DIR}/frontend"
  export NVM_DIR="${HOME}/.nvm"
  # shellcheck disable=SC1091
  [[ -s "${NVM_DIR}/nvm.sh" ]] && source "${NVM_DIR}/nvm.sh" && nvm use 22 >/dev/null 2>&1 || true
  AFE_BACKEND_PORT="${BACKEND_PORT}" exec npm run dev -- --port "${FRONTEND_PORT}" --host "${BIND_HOST}" --strictPort
) > "${FRONTEND_LOG_DIR}/frontend.log" 2>&1 &
FRONTEND_PID=$!
echo "${FRONTEND_PID}" > "${FRONTEND_LOG_DIR}/frontend.pid"

wait_for_port() {
  local port="$1" pid="$2" tries=120
  while (( tries-- > 0 )); do
    if ! kill -0 "${pid}" 2>/dev/null; then
      return 1
    fi
    if port_in_use "${port}"; then
      return 0
    fi
    sleep 0.5
  done
  return 1
}

if ! wait_for_port "${BACKEND_PORT}" "${BACKEND_PID}"; then
  echo "[error] 后端未能在 ${BACKEND_PORT} 端口启动，日志：${BACKEND_LOG_DIR}/backend.log" >&2
  exit 1
fi

if ! wait_for_port "${FRONTEND_PORT}" "${FRONTEND_PID}"; then
  echo "[error] 前端未能在 ${FRONTEND_PORT} 端口启动，日志：${FRONTEND_LOG_DIR}/frontend.log" >&2
  exit 1
fi

DISPLAY_HOST="${BIND_HOST}"
if [[ -z "${DISPLAY_HOST}" || "${DISPLAY_HOST}" == "0.0.0.0" ]]; then
  DISPLAY_HOST="127.0.0.1"
fi
printf '页面地址: http://%s:%s/\n' "${DISPLAY_HOST}" "${FRONTEND_PORT}"
printf '后端接口: http://%s:%s/docs\n' "${DISPLAY_HOST}" "${BACKEND_PORT}"

wait -n "${BACKEND_PID}" "${FRONTEND_PID}"
