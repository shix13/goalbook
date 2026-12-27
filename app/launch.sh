#!/bin/bash
# Opens Goalbook, starting or updating its local server first.
#   --stop [installed app folder]   only stops that folder's server
set -euo pipefail
export PATH="/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin:$HOME/.local/bin:$PATH"
BASE="$(cd "$(dirname "$0")" && pwd)"
if [ "${1:-}" = "--stop" ] && [ -n "${2:-}" ]; then BASE="$2"; fi
DATA="$(dirname "$BASE")/data"
PORT=18727
URL="http://127.0.0.1:$PORT"
WANT="2.12"

health() { /usr/bin/curl --noproxy '*' --silent --fail --max-time 1 "$URL/api/health" || true; }
current() {
  local owner
  [ -r "$DATA/.instance" ] || return 1
  owner="$(cat "$DATA/.instance")"
  [ -n "$owner" ] || return 1
  # lsof shows only this account's processes, so a look-alike from another account fails here and never sees the PIN.
  [ -n "$(listeners)" ] || return 1
  # Right version AND this account's data. Another account's Goalbook must never be opened.
  case "$(health)" in
    *goal-tracker-2027*"\"$WANT\""*"\"$owner\""*) return 0 ;;
    *) return 1 ;;
  esac
}
listeners() { /usr/sbin/lsof -nP -t -iTCP:"$PORT" -sTCP:LISTEN 2>/dev/null || true; }
stop_ours() {
  local pid command
  for pid in $(listeners); do
    command="$(/bin/ps -ww -p "$pid" -o command= 2>/dev/null || true)"
    # Only ever stop the server that runs from this installed folder.
    case "$command" in
      *"$BASE/server.py"*)
        kill "$pid" 2>/dev/null || true
        for _ in $(seq 1 25); do
          kill -0 "$pid" 2>/dev/null || break
          sleep 0.2
        done ;;
    esac
  done
}

if [ "${1:-}" = "--stop" ]; then
  stop_ours
  exit 0
fi
mkdir -p "$DATA"
chmod 700 "$DATA"
if ! current; then
  stop_ours
  # lsof cannot see another account's processes, but an answer on the port still gives it away.
  if [ -n "$(listeners)" ] || [ -n "$(health)" ]; then
    echo "Port $PORT is in use by another program, another account's Goalbook, or a Goalbook started manually in Terminal. Stop it (Ctrl+C in that Terminal, or log that account out), then open Goalbook again."
    exit 1
  fi
  PYTHON="$(command -v python3 || true)"
  if [ -z "$PYTHON" ] || ! "$PYTHON" -c 'import sys; assert sys.version_info >= (3,8)' >/dev/null 2>&1; then
    echo "Python 3.8+ is required. Install Python 3 (for example with Homebrew: brew install python), then open Goalbook again."
    exit 1
  fi
  nohup "$PYTHON" "$BASE/server.py" --port "$PORT" --data "$DATA" > "$DATA/server.log" 2>&1 < /dev/null &
  SERVER=$!
  for _ in $(seq 1 75); do
    if current; then break; fi
    kill -0 "$SERVER" 2>/dev/null || break
    sleep 0.2
  done
fi
if ! current; then
  REASON="$(tail -n 1 "$DATA/server.log" 2>/dev/null || true)"
  echo "Goalbook could not start. $REASON Details: $DATA/server.log"
  exit 1
fi
/usr/bin/open "$URL/" || echo "Goalbook is running. Open $URL in your browser."
