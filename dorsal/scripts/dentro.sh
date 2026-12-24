#!/usr/bin/env bash
# The signed-in browser suite, against a real Supabase in Docker.
#
#   ./scripts/dentro.sh                 everything
#   ./scripts/dentro.sh chat.spec.ts    arguments go to Playwright
#
# Starts the local stack if it is not running (migrations and seed included),
# brings an old one up to date, builds the app against it and runs the tests.
# It only ever talks to 127.0.0.1, and refuses anything else.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."

export SUPABASE_TELEMETRY_DISABLED=1 DO_NOT_TRACK=1 NEXT_TELEMETRY_DISABLED=1
supabase() { npx --yes supabase@3.8.0 "$@"; }

supabase start -x studio,logflare,vector,edge-runtime,imgproxy,postgres-meta,supavisor >/dev/null
supabase migration up --local >/dev/null

eval "$(supabase status -o env 2>/dev/null | grep -E '^(API_URL|PUBLISHABLE_KEY|DB_URL|MAILPIT_URL)=')"
case "$API_URL $DB_URL" in
  http://127.0.0.1:*" "postgresql://*@127.0.0.1:*) ;;
  *) echo "not a local project: $API_URL" >&2; exit 1 ;;
esac

export NEXT_PUBLIC_SUPABASE_URL="$API_URL" NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY="$PUBLISHABLE_KEY"
export DENTRO_DB_URL="$DB_URL" DENTRO_MAIL_URL="$MAILPIT_URL"

pnpm build
exec pnpm exec playwright test -c playwright.dentro.config.ts "$@"
