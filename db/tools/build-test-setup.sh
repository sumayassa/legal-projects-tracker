#!/usr/bin/env bash
# Regenerates db/tracker-test-setup.sql from the backend migrations + seed + db/n8n-direct-functions.sql.
# Needs a scratch PostgreSQL. Usage: PGURL_ADMIN="postgresql://postgres@localhost:5432/postgres" db/tools/build-test-setup.sh
set -euo pipefail
cd "$(dirname "$0")/../.."
ADMIN=${PGURL_ADMIN:?set PGURL_ADMIN}
SCRATCH_DB=tracker_setup_build
psql "$ADMIN" -qc "DROP DATABASE IF EXISTS $SCRATCH_DB" -c "CREATE DATABASE $SCRATCH_DB"
SCRATCH_URL=$(python3 -c "import sys,urllib.parse as u;p=u.urlsplit(sys.argv[1]);print(u.urlunsplit(p._replace(path='/$SCRATCH_DB')))" "$ADMIN")
(cd backend && DATABASE_URL="$SCRATCH_URL" npx prisma migrate deploy >/dev/null && DATABASE_URL="$SCRATCH_URL" npm run -s db:seed)
{
  cat <<'HDR'
-- Legal projects tracker: full database setup in one script (tables, workbook lists, response-time
-- targets, the mailbox agent's account) plus the test-mode functions for n8n.
-- Run it ONCE in an EMPTY database, for example one created with:  CREATE DATABASE legal_tracker;
-- Works from psql, pgAdmin, DBeaver, or an n8n Postgres node ("Execute a SQL query").
-- Generated from the backend's migrations (db/tools/build-test-setup.sh), so the backend can later
-- use this same database: it will see its migrations as already applied.

HDR
  pg_dump --no-owner --no-privileges --inserts "$SCRATCH_URL" \
    | grep -v -E "^\\\\(un)?restrict |set_config\('search_path'" \
    | sed '0,/^SET /s//SET search_path = public;\nSET /'
  echo
  cat db/n8n-direct-functions.sql
} > db/tracker-test-setup.sql
psql "$ADMIN" -qc "DROP DATABASE $SCRATCH_DB"
echo "wrote db/tracker-test-setup.sql"
