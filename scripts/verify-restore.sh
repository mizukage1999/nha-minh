#!/usr/bin/env bash
# Dump dữ liệu ứng dụng (core, people) + danh sách tài khoản từ NGUỒN, khôi phục vào Postgres TẠM,
# so khớp số dòng từng bảng và kiểm tra chuỗi băm nhật ký.
# Dùng: scripts/verify-restore.sh <url-nguồn> <url-postgres-tạm> <thư-mục-xuất>
# In ra "OK <số dòng>" nếu khớp; thoát mã ≠ 0 nếu không.
set -euo pipefail
SRC=$1; DST=$2; OUT=$3
ROOT=$(cd "$(dirname "$0")/.." && pwd)
mkdir -p "$OUT"
SCHEMAS=$(cat "$ROOT/scripts/app-schemas.txt")   # danh sách schema ứng dụng — thêm module mới thì thêm vào tệp này
IN_LIST=$(printf "'%s'," $SCHEMAS); IN_LIST=${IN_LIST%,}
pg_dump "$SRC" -Fc $(printf -- "-n %s " $SCHEMAS) --no-owner --no-privileges -f "$OUT/app.dump"
psql "$SRC" -X -v ON_ERROR_STOP=1 -q -c "\copy (select id, email from auth.users order by id) to '$OUT/users.csv' csv"
COUNT_SQL="select string_agg(format('%s.%s=%s', schemaname, relname, n), ',' order by schemaname, relname) from (
  select schemaname, relname, (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', schemaname, relname), false, true, '')))[1]::text::bigint n
  from pg_stat_user_tables where schemaname in ($IN_LIST)) t"
SRC_COUNTS=$(psql "$SRC" -X -At -c "$COUNT_SQL")
psql "$DST" -X -v ON_ERROR_STOP=1 -q -f "$ROOT/tests/db/00_supabase_stub.sql" >/dev/null 2>&1
psql "$DST" -X -v ON_ERROR_STOP=1 -q -c "\copy auth.users (id, email) from '$OUT/users.csv' csv"
pg_restore --no-owner --no-privileges --disable-triggers -d "$DST" "$OUT/app.dump" 2>&1 | grep -v "pg_cron\|cron\." >&2 || true
DST_COUNTS=$(psql "$DST" -X -At -c "$COUNT_SQL")
if [ "$SRC_COUNTS" != "$DST_COUNTS" ]; then
  echo "KHÔNG KHỚP. Nguồn: $SRC_COUNTS | Khôi phục: $DST_COUNTS"; exit 1
fi
CHAIN=$(psql "$DST" -X -At -c "select coalesce(core.verify_activity_chain()::text, 'ok')")
if [ "$CHAIN" != "ok" ]; then echo "Chuỗi băm nhật ký lỗi ở dòng $CHAIN"; exit 1; fi
echo "OK $SRC_COUNTS"
