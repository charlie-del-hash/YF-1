#!/usr/bin/env bash
# Writes .env.local from the running local Supabase stack (pnpm db:start).
# The keys printed by the local stack are the well-known development defaults,
# not secrets — but .env.local is git-ignored all the same.
set -euo pipefail
cd "$(dirname "$0")/.."
STATUS="$(pnpm exec supabase status -o env 2>/dev/null)"
get() { echo "$STATUS" | grep -E "^$1=" | head -1 | cut -d= -f2- | tr -d '"'; }
cat > .env.local <<ENV
NEXT_PUBLIC_SUPABASE_URL=$(get API_URL)
NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$(get PUBLISHABLE_KEY)
SUPABASE_SECRET_KEY=$(get SECRET_KEY)
NEXT_PUBLIC_SITE_URL=http://localhost:3000
NEXT_PUBLIC_AUTH_GOOGLE_ENABLED=false
BORGIO_RATE_LIMIT_SALT=local-dev-salt
# Mailpit catches every email the local stack sends:
MAILPIT_URL=$(get MAILPIT_URL)
ENV
echo "wrote .env.local"
