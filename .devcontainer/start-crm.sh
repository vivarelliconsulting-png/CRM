#!/usr/bin/env bash
# Starts the CRM inside the codespace: dependencies (first time or after a change), fresh build, server on port 3100.
# Log: /tmp/crm.log  ·  Restart by hand:  bash .devcontainer/start-crm.sh
set -e
cd "$(dirname "$0")/.."
if [ ! -d node_modules ] || [ package-lock.json -nt node_modules ]; then npm ci; fi
npm run build
pkill -f "node server/main.ts" 2>/dev/null || true
# setsid + nohup: the server keeps running after this start-up command ends.
setsid nohup node server/main.ts > /tmp/crm.log 2>&1 < /dev/null &
for _ in $(seq 1 30); do
  if curl -s -o /dev/null http://localhost:3100/; then echo "CRM avviato sulla porta 3100 (log: /tmp/crm.log)"; exit 0; fi
  sleep 1
done
echo "Il CRM non risponde: guarda /tmp/crm.log"; exit 1
