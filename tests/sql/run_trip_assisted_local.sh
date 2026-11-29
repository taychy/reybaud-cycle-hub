#!/usr/bin/env bash
set -euo pipefail
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
export PGSSLMODE=disable
export PGOPTIONS='-c timezone=America/Argentina/Buenos_Aires'
AS=(); [[ $(id -u) -eq 0 ]] && AS=(setpriv --reuid=1000 --regid=1000 --clear-groups)
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR=/tmp/trip-assisted-pg; PORT=55454
mkdir -p "$DIR"; chown 1000:1000 "$DIR"
[[ -d $DIR/data ]] || "${AS[@]}" initdb -D "$DIR/data" -U lovable -A trust >/dev/null
"${AS[@]}" pg_ctl -D "$DIR/data" status >/dev/null 2>&1 || "${AS[@]}" pg_ctl -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
DB="assisted_$(date +%s)_$$"; createdb -h "$DIR" -p "$PORT" -U lovable "$DB"
trap 'dropdb -h "$DIR" -p "$PORT" -U lovable "$DB"' EXIT
PSQL=(psql -X -h "$DIR" -p "$PORT" -U lovable -d "$DB" -v ON_ERROR_STOP=1)
for f in tests/sql/trip_capacity_fixture.sql drizzle/migrations/0129_trip_shared_capacity_holds.sql tests/sql/trip_native_fixture.sql tests/sql/trip_native_functions_fixture.sql drizzle/migrations/0130_trip_native_handoff_preparation.sql drizzle/migrations/0131_trip_native_links_explicit_privileges.sql drizzle/migrations/0132_trip_native_checkout_contract_guards.sql drizzle/migrations/0133_trip_native_checkout_disclosures_snapshot.sql; do "${PSQL[@]}" -q -f "$ROOT/$f"; done
"${PSQL[@]}" -q -f "${2:-$ROOT/tests/sql/trip_assisted_fixture.sql}"
"${PSQL[@]}" -q -f "${1:-$(ls "$ROOT"/drizzle/migrations/*trip_assisted_sale.sql)}"
"${PSQL[@]}" -q -f "$ROOT/drizzle/migrations/0139_trip_assisted_state_integrity.sql"
if [[ -n ${3:-} ]]; then
  "${PSQL[@]}" -q -f "$ROOT/tests/sql/trip_assisted_identity_fixture.sql"
  "${PSQL[@]}" -q -f "$3"
fi
"${PSQL[@]}" -q -f "$ROOT/tests/sql/trip_assisted_regression.sql"
if [[ -n ${3:-} ]]; then
  "${PSQL[@]}" -q -f "$ROOT/tests/sql/trip_assisted_identity_regression.sql"
fi
if [[ -n ${4:-} ]]; then
  "${PSQL[@]}" -q -f "$ROOT/tests/sql/trip_rooming_access_fixture.sql"
  "${PSQL[@]}" -q -f "$ROOT/drizzle/migrations/0088_controlled_pool_shared_room_compatibility.sql"
  "${PSQL[@]}" -q -f "$4"
  "${PSQL[@]}" -q -f "$ROOT/tests/sql/trip_rooming_access_regression.sql"
fi
export CAPACITY_LOCAL_SOCKET="$DIR" CAPACITY_LOCAL_PORT="$PORT" CAPACITY_LOCAL_DB="$DB"
if [[ -n ${4:-} ]]; then python3 "$ROOT/tests/sql/trip_rooming_concurrency.py"; fi
python3 "$ROOT/tests/sql/trip_assisted_concurrency.py"
