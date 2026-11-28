#!/usr/bin/env bash
set -euo pipefail
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
export PGSSLMODE=disable
AS=(); [[ $(id -u) -eq 0 ]] && AS=(setpriv --reuid=1000 --regid=1000 --clear-groups)
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR=/tmp/monthly-checkout-pg; PORT=55459
mkdir -p "$DIR"; chown 1000:1000 "$DIR"
[[ -d $DIR/data ]] || "${AS[@]}" initdb -D "$DIR/data" -U lovable -A trust >/dev/null
"${AS[@]}" pg_ctl -D "$DIR/data" status >/dev/null 2>&1 || "${AS[@]}" pg_ctl -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
DB="monthly_$(date +%s)_$$"
createdb -h "$DIR" -p "$PORT" -U lovable "$DB"
trap 'dropdb -h "$DIR" -p "$PORT" -U lovable "$DB"' EXIT
PSQL=(psql -X -h "$DIR" -p "$PORT" -U lovable -d "$DB" -v ON_ERROR_STOP=1)
"${PSQL[@]}" -q -f "$ROOT/tests/sql/monthly_checkout_fixture.sql"
SQL="${1:-$(ls "$ROOT"/drizzle/migrations/*monthly_checkout_period_guard.sql)}"
"${PSQL[@]}" -q -f "$SQL"
"${PSQL[@]}" -q -f "$ROOT/drizzle/migrations/0135_monthly_checkout_exception_audit_proof.sql"
"${PSQL[@]}" -q -f "$ROOT/tests/sql/monthly_checkout_regression.sql"
export MONTHLY_SOCKET="$DIR" MONTHLY_PORT="$PORT" MONTHLY_DB="$DB"
python3 "$ROOT/tests/sql/monthly_checkout_concurrency.py"
"${PSQL[@]}" -q -f "$ROOT/tests/sql/monthly_checkout_insert_fixture.sql"
