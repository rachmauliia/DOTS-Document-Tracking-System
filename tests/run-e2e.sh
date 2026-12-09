#!/usr/bin/env bash
# Runs the full e2e suite locally against a PRODUCTION build:
#   real PostgreSQL (DATABASE_URL) + real send-sms Edge Function (Deno) + mock Supabase Auth/PostgREST + mock Telegram.
# Requirements: DATABASE_URL pointing at a disposable database already migrated & seeded; `deno` on PATH (or $DENO).
set -euo pipefail
cd "$(dirname "$0")/.."
: "${DATABASE_URL:?set DATABASE_URL to a disposable test database}"
DENO="${DENO:-deno}"
export NODE_ENV=production
export TELEGRAM_BOT_TOKEN="123456789:TEST_$(openssl rand -hex 16)"
export TELEGRAM_WEBHOOK_SECRET="$(openssl rand -hex 32)"
export TELEGRAM_BOT_USERNAME=DOTS_Verification_Bot
export TELEGRAM_API_BASE=http://127.0.0.1:54322
# Fixed, obviously-fake mock keys: NEXT_PUBLIC_* values are inlined at build time, so they must be stable for SKIP_BUILD=1.
export MOCK_ANON_KEY="test-anon-key-not-a-secret" MOCK_SERVICE_KEY="test-service-key-not-a-secret"
export NEXT_PUBLIC_SUPABASE_URL=http://127.0.0.1:54321 NEXT_PUBLIC_SUPABASE_ANON_KEY="$MOCK_ANON_KEY" SUPABASE_SERVICE_ROLE_KEY="$MOCK_SERVICE_KEY"
export SEND_SMS_HOOK_SECRET="v1,whsec_$(openssl rand -base64 32)"
export SEND_SMS_HOOK_URL=http://127.0.0.1:8000
export COOKIE_SECURE=false
PIDS=()
cleanup() { for p in "${PIDS[@]}"; do kill "$p" 2>/dev/null || true; done; }
trap cleanup EXIT

if [ "${SKIP_BUILD:-0}" != "1" ]; then npm run build >/tmp/dots-e2e-build.log 2>&1 || { tail -40 /tmp/dots-e2e-build.log; exit 1; }; fi
node tests/mock-services.mjs & PIDS+=($!)
SUPABASE_URL=http://127.0.0.1:54321 SUPABASE_SERVICE_ROLE_KEY="$MOCK_SERVICE_KEY" \
  "$DENO" run --quiet --allow-net --allow-env supabase/functions/send-sms/index.ts & PIDS+=($!)
if curl -s -o /dev/null http://127.0.0.1:3100/; then echo "port 3100 already in use (stale server?)"; exit 1; fi
node node_modules/next/dist/bin/next start -p 3100 -H 127.0.0.1 >/tmp/dots-e2e-server.log 2>&1 & PIDS+=($!)
for i in $(seq 1 60); do curl -sf -o /dev/null http://127.0.0.1:3100/login && break; sleep 1; done
node tests/e2e.mjs
if [ "${RUN_BROWSER:-0}" = "1" ]; then mkdir -p "${SHOT_DIR:=/tmp/dots-shots}"; SHOT_DIR="$SHOT_DIR" node tests/browser-csp.mjs; fi
