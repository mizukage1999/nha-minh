#!/usr/bin/env bash
# Chạy toàn bộ migration + kiểm thử trên một Postgres sạch.
# Dùng: PGHOST=... PGPORT=... PGUSER=postgres scripts/db-test.sh
set -euo pipefail
DB=${TEST_DB:-nha_minh_test}
cd "$(dirname "$0")/.."
psql -v ON_ERROR_STOP=1 -q -d postgres -c "drop database if exists $DB" -c "create database $DB"
psql -v ON_ERROR_STOP=1 -q -d "$DB" -f tests/db/00_supabase_stub.sql
for f in supabase/migrations/*.sql; do
  echo "→ migration $(basename "$f")"
  psql -v ON_ERROR_STOP=1 -q -d "$DB" -f "$f"
done
for f in tests/db/[1-9]*.sql; do
  echo "→ test $(basename "$f")"
  set +e
  out=$(psql -X -v ON_ERROR_STOP=1 -q -t -A -d "$DB" -f "$f" 2>&1); rc=$?
  set -e
  echo "$out" | grep -E "HỎNG|ERROR|FATAL|đạt" | sed 's/^psql:[^ ]* NOTICE:  /   /' || true
  if [ "$rc" != "0" ]; then echo "KIỂM THỬ THẤT BẠI ở $f"; exit 1; fi
done
echo "TẤT CẢ KIỂM THỬ DATABASE ĐẠT"
