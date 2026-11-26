#!/usr/bin/env bash
# Xóa trong Storage các tệp mà core.purge_expired() đã đưa vào hàng đợi (đã quá hạn thùng rác).
# Chỉ chạy SAU khi sao lưu đêm đó thành công.
set -euo pipefail
psql "$SUPABASE_DB_URL" -X -At -c "select bucket || '|' || object_path from core.storage_purge_queue order by queued_at limit 500" |
while IFS='|' read -r bucket path; do
  [ -z "$path" ] && continue
  code=$(curl -s -o /dev/null -w '%{http_code}' -X DELETE "$SUPABASE_URL/storage/v1/object/$bucket/$path" \
    -H "Authorization: Bearer $SUPABASE_SERVICE_ROLE_KEY" -H "apikey: $SUPABASE_SERVICE_ROLE_KEY")
  if [ "$code" = "200" ] || [ "$code" = "404" ] || [ "$code" = "400" ]; then
    psql "$SUPABASE_DB_URL" -X -q -v p="$path" -c "delete from core.storage_purge_queue where object_path = :'p'"
    echo "Đã xóa $path"
  else
    echo "::warning::Không xóa được $path (HTTP $code)"
  fi
done
