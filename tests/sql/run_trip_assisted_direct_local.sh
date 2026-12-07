#!/usr/bin/env bash
set -euo pipefail
unset PGHOST PGPORT PGUSER PGPASSWORD PGDATABASE
export PGSSLMODE=disable PGOPTIONS='-c timezone=America/Argentina/Buenos_Aires'
AS=(); [[ $(id -u) -eq 0 ]] && AS=(setpriv --reuid=1000 --regid=1000 --clear-groups)
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
DIR=/tmp/trip-assisted-direct-pg; PORT=55457
mkdir -p "$DIR"; chown 1000:1000 "$DIR"
[[ -d $DIR/data ]] || "${AS[@]}" initdb -D "$DIR/data" -U lovable -A trust >/dev/null
"${AS[@]}" pg_ctl -D "$DIR/data" status >/dev/null 2>&1 || "${AS[@]}" pg_ctl -D "$DIR/data" -o "-p $PORT -k $DIR -c listen_addresses=''" -l "$DIR/log" -w start >/dev/null
DB="direct_$(date +%s)_$$"; createdb -h "$DIR" -p "$PORT" -U lovable "$DB"
trap 'dropdb -h "$DIR" -p "$PORT" -U lovable "$DB"' EXIT
PSQL=(psql -X -h "$DIR" -p "$PORT" -U lovable -d "$DB" -v ON_ERROR_STOP=1)
for f in tests/sql/trip_capacity_fixture.sql drizzle/migrations/0129_trip_shared_capacity_holds.sql tests/sql/trip_native_fixture.sql tests/sql/trip_native_functions_fixture.sql drizzle/migrations/0130_trip_native_handoff_preparation.sql drizzle/migrations/0131_trip_native_links_explicit_privileges.sql drizzle/migrations/0132_trip_native_checkout_contract_guards.sql drizzle/migrations/0133_trip_native_checkout_disclosures_snapshot.sql tests/sql/trip_assisted_fixture.sql drizzle/migrations/0138_trip_assisted_sale.sql drizzle/migrations/0139_trip_assisted_state_integrity.sql tests/sql/trip_assisted_identity_fixture.sql drizzle/migrations/0141_trip_assisted_verified_student_identity.sql tests/sql/trip_assisted_step1_fixture.sql tests/sql/trip_assisted_step1_current_functions.sql tests/sql/trip_assisted_step1_current_triggers.sql; do "${PSQL[@]}" -q -f "$ROOT/$f"; done
"${PSQL[@]}" -q -c 'CREATE TRIGGER fixture_real_billing AFTER INSERT OR UPDATE ON public.reservation_payments FOR EACH ROW EXECUTE FUNCTION public.enqueue_reservation_payment_facturacion();'
MIG="$(ls "$ROOT"/drizzle/migrations/*_trip_assisted_reopen_expired.sql 2>/dev/null | head -1 || true)"; SRC="${REOPEN_SQL:-$MIG}"
# Solo la parte estructural: la sección de datos apunta a reservas reales y no se ejecuta aquí.
sed '/^-- >>> DATA/,$d' "$SRC" | "${PSQL[@]}" -q
"${PSQL[@]}" -q -f "$ROOT/tests/sql/trip_assisted_regression.sql"
"${PSQL[@]}" -q -f "$ROOT/tests/sql/trip_assisted_identity_regression.sql"
"${PSQL[@]}" -q -f "$ROOT/tests/sql/trip_assisted_reopen_regression.sql" >/dev/null
DMIG="$(ls "$ROOT"/drizzle/migrations/*_trip_assisted_direct_payment.sql 2>/dev/null | head -1 || true)"; DSRC="${DIRECT_SQL:-$DMIG}"
sed '/^-- >>> DATA/,$d' "$DSRC" | "${PSQL[@]}" -q
# Con la opción apagada, las regresiones anteriores deben seguir pasando sin cambios.
"${PSQL[@]}" -f "$ROOT/tests/sql/trip_assisted_reopen_regression.sql" | tail -3
"${PSQL[@]}" -f "$ROOT/tests/sql/trip_assisted_direct_regression.sql" | tail -3
