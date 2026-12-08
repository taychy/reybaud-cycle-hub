#!/usr/bin/env bash
# PostgreSQL local y descartable; nunca se conecta a la base real.
set -euo pipefail
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
export PGSSLMODE=disable
AS=(); [[ $(id -u) -eq 0 ]] && AS=(setpriv --reuid=1000 --regid=1000 --clear-groups)
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR=/tmp/marketing-newsletter-pg; PORT=55461
mkdir -p "$DIR"; chown 1000:1000 "$DIR"
[[ -d $DIR/data ]] || "${AS[@]}" initdb -D "$DIR/data" -U lovable -A trust >/dev/null
"${AS[@]}" pg_ctl -D "$DIR/data" status >/dev/null 2>&1 || "${AS[@]}" pg_ctl -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
DB="newsletter_$(date +%s)_$$"; createdb -h "$DIR" -p "$PORT" -U lovable "$DB"
trap 'dropdb -h "$DIR" -p "$PORT" -U lovable "$DB"' EXIT
PSQL=(psql -X -h "$DIR" -p "$PORT" -U lovable -d "$DB" -v ON_ERROR_STOP=1)
MIG="$(ls "$ROOT"/drizzle/migrations/*_marketing_newsletter_signup.sql 2>/dev/null | head -1 || true)"
"${PSQL[@]}" -q -f "$ROOT/tests/sql/marketing_newsletter_fixture.sql"
"${PSQL[@]}" -q -f "${NEWSLETTER_SQL:-${MIG:-$ROOT/sql/pending/marketing_newsletter_signup.sql}}"
for f in "$ROOT"/drizzle/migrations/*_marketing_signup_events_tighten_grants.sql; do [[ -f $f ]] && "${PSQL[@]}" -q -f "$f"; done
"${PSQL[@]}" -f "$ROOT/tests/sql/marketing_newsletter_regression.sql" | tail -8
