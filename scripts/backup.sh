#!/usr/bin/env bash
# =====================================================================
# SAO LƯU ĐỘC LẬP — chạy trong GitHub Actions (.github/workflows/backup.yml)
#  1. Dump toàn bộ database bằng Supabase CLI (roles + schema + data) để khôi phục toàn hệ thống.
#  2. Dump riêng dữ liệu ứng dụng (các schema trong scripts/app-schemas.txt) + danh sách tài khoản, rồi KHÔI PHỤC THỬ vào một
#     Postgres tạm và so khớp số dòng từng bảng. Không khớp = sao lưu THẤT BẠI.
#  3. Tải toàn bộ tệp trong Supabase Storage (bucket family-files).
#  4. Đóng gói, mã hóa bằng age (khóa công khai; khóa bí mật chỉ chủ hệ thống giữ, KHÔNG nằm trên GitHub).
#  5. Đẩy lên kho GitHub riêng (Release), xoay vòng: 30 bản hằng ngày + 12 bản đầu tháng.
#  6. Ghi kết quả vào core.backups (hiện trên trang Sao lưu; lỗi → thông báo cho quản trị).
# Biến môi trường cần có: SUPABASE_DB_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
#   BACKUP_AGE_RECIPIENT, BACKUP_REPO (vd: tenban/nha-minh-backup), GH_TOKEN (quyền ghi kho đó),
#   VERIFY_DB_URL (Postgres tạm do workflow dựng), BACKUP_KIND (nightly | pre_upgrade | manual)
# =====================================================================
set -euo pipefail
KIND=${BACKUP_KIND:-nightly}
STARTED=$(date -u +%Y-%m-%dT%H:%M:%SZ)
STAMP=$(date -u +%Y%m%d-%H%M%S)
WORK=$(mktemp -d)
OUT="$WORK/nha-minh-$KIND-$STAMP"
mkdir -p "$OUT/storage"
ROOT=$(cd "$(dirname "$0")/.." && pwd)

record() {   # record <status> <verified> <location> <size> <checksum> <detail-json>
  psql "$SUPABASE_DB_URL" -v ON_ERROR_STOP=1 -q \
    -v kind="$KIND" -v started="$STARTED" -v status="$1" -v verified="$2" -v loc="$3" \
    -v size="${4:-}" -v sum="${5:-}" -v detail="$6" <<'SQL' || true
select core.record_backup(:'kind', :'started'::timestamptz, :'status', :'loc', nullif(:'size', '')::bigint,
                          nullif(:'sum', ''), :'verified'::boolean, :'detail'::jsonb);
SQL
}
fail() { echo "::error::$1"; record failure false "github:$BACKUP_REPO" "" "" "{\"error\": \"$1\"}"; exit 1; }
trap 'fail "Lỗi ở dòng $LINENO"' ERR

echo "== 1. Dump toàn bộ (Supabase CLI)"
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$OUT/roles.sql" --role-only
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$OUT/schema.sql"
supabase db dump --db-url "$SUPABASE_DB_URL" -f "$OUT/data.sql" --use-copy --data-only

echo "== 2. Dump dữ liệu ứng dụng + khôi phục thử"
RESULT=$("$ROOT/scripts/verify-restore.sh" "$SUPABASE_DB_URL" "$VERIFY_DB_URL" "$OUT") || fail "Khôi phục thử thất bại: $RESULT"
SRC_COUNTS=${RESULT#OK }
CHAIN=ok
echo "Khôi phục thử khớp: $SRC_COUNTS"

echo "== 3. Tải tệp trong Storage"
node "$ROOT/scripts/backup-storage.mjs" "$OUT/storage"

echo "== 4. Đóng gói + mã hóa"
cat > "$OUT/manifest.json" <<JSON
{"kind":"$KIND","started_at":"$STARTED","row_counts":"$SRC_COUNTS","activity_chain":"$CHAIN","files":$(find "$OUT/storage" -type f | wc -l)}
JSON
tar -C "$WORK" -czf "$WORK/backup.tar.gz" "$(basename "$OUT")"
age -r "$BACKUP_AGE_RECIPIENT" -o "$WORK/$(basename "$OUT").tar.gz.age" "$WORK/backup.tar.gz"
ENC="$WORK/$(basename "$OUT").tar.gz.age"
SIZE=$(stat -c %s "$ENC"); SUM=$(sha256sum "$ENC" | cut -d' ' -f1)

echo "== 5. Đẩy lên kho sao lưu $BACKUP_REPO"
TAG="$KIND-$STAMP"
gh release create "$TAG" "$ENC" --repo "$BACKUP_REPO" --title "$TAG" --notes "sha256: $SUM · $SRC_COUNTS"
# Xoay vòng: giữ 30 bản nightly gần nhất + bản đầu mỗi tháng trong 12 tháng; pre_upgrade giữ 90 ngày.
gh release list --repo "$BACKUP_REPO" --limit 400 --json tagName,createdAt | node "$ROOT/scripts/backup-rotate.mjs" | while read -r old; do
  gh release delete "$old" --repo "$BACKUP_REPO" --yes --cleanup-tag
done

trap - ERR
record success true "github:$BACKUP_REPO/releases/tag/$TAG" "$SIZE" "$SUM" "{\"row_counts\": \"$SRC_COUNTS\"}"
echo "SAO LƯU THÀNH CÔNG: $TAG ($SIZE byte)"
