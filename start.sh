#!/usr/bin/env bash
# ============================================================
#  Voltcast – one-click launcher
#  Starts the Express backend (which also serves the dashboard)
# ============================================================
set -e
ROOT="$(cd "$(dirname "$0")" && pwd)"
cd "$ROOT/backend"

if [ ! -d node_modules ]; then
  echo ">>> Installing backend dependencies..."
  npm install
fi

PORT="${PORT:-3001}"
echo ">>> Starting Voltcast on http://localhost:${PORT}"
echo "    API  : http://localhost:${PORT}/api"
echo "    UI   : http://localhost:${PORT}/"
echo
PORT="$PORT" node server.js
