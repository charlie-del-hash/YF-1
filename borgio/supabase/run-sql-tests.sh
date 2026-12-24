#!/usr/bin/env bash
# Runs every supabase/tests/*.test.sql against a database that already has the
# migrations applied. Each test file rolls itself back.
#
#   bash supabase/run-sql-tests.sh                 # local stack (pnpm db:start)
#   DB_URL=postgresql://... bash supabase/run-sql-tests.sh
#
# Never point DB_URL at production: the tests insert (and roll back) rows in
# auth.users.
set -euo pipefail
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
DB_URL="${DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"

status=0
for f in "$DIR"/tests/*.test.sql; do
  echo "-- $(basename "$f")"
  if ! psql "$DB_URL" -v ON_ERROR_STOP=1 -q -X -f "$f"; then
    status=1
    echo "FAILED: $(basename "$f")"
  fi
done
[ "$status" -eq 0 ] && echo "all sql tests passed"
exit "$status"
