#!/usr/bin/env bash
# 임시 Postgres를 띄워 마이그레이션과 RLS를 검증한다. root로는 실행할 수 없다.
set -euo pipefail
cd "$(dirname "$0")/.."
BIN=${PG_BIN:-/usr/lib/postgresql/16/bin}
DIR=$(mktemp -d)
trap '"$BIN/pg_ctl" -D "$DIR/data" stop -m immediate >/dev/null 2>&1 || true; rm -rf "$DIR"' EXIT
"$BIN/initdb" -D "$DIR/data" -U postgres -E UTF8 --locale=C.UTF-8 >/dev/null 2>&1
"$BIN/pg_ctl" -D "$DIR/data" -o "-k $DIR -c listen_addresses=''" -l "$DIR/log" start >/dev/null
run() { psql -h "$DIR" -U postgres -q -t -v ON_ERROR_STOP=1 -f "$1"; }
run tests/local_stub.sql
for f in migrations/*.sql; do run "$f"; done
run tests/schema_test.sql
