#!/usr/bin/env bash
set -e

# Start bgutil PO Token HTTP server in the background on 127.0.0.1:4416
if [ -f /opt/bgutil-pot/server/build/main.js ]; then
  echo "[Startup] Starting bgutil PO Token provider on 127.0.0.1:4416..."
  node /opt/bgutil-pot/server/build/main.js &
  sleep 1
fi

# Start Live Video Downloader server
exec node server.js
