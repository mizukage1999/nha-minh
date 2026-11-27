# Sao lưu & khôi phục

## Hệ thống sao lưu (0 đồng)

| Bản | Gồm | Khi nào | Ở đâu | Giữ |
| --- | --- | --- | --- | --- |
| Hằng đêm | Toàn bộ database (roles + schema + data) + dữ liệu ứng dụng dạng `app.dump` + mọi tệp trong Storage | 02:30 | Kho GitHub riêng `nha-minh-backup` (Releases), **mã hóa age** | 30 bản gần nhất + bản đầu mỗi tháng trong 12 tháng |
| Trước nâng cấp | Như trên | Mỗi lần chạy workflow deploy-db | Như trên | 90 ngày |
| Tại nhà | ZIP xuất từ ứng dụng (trang Sao lưu → Xuất ZIP) | Mỗi tháng, bạn tự tải | Ổ cứng / USB của bạn | Do bạn giữ |

`app.dump` gồm mọi schema ứng dụng liệt kê trong `scripts/app-schemas.txt` (Giai đoạn 5: 71 bảng). Thêm module mới thì thêm schema vào tệp đó — sao lưu, khôi phục thử và tài liệu cột tự theo.

**Một bản sao lưu chỉ được tính là thành công khi đã khôi phục thử được.** Mỗi đêm job dựng một Postgres tạm, khôi phục `app.dump`, so khớp số dòng **từng bảng** với database thật và kiểm tra chuỗi băm nhật ký. Không khớp → ghi *failure* và thông báo cho quản trị viên.

Khóa bí mật để mở bản sao lưu **không nằm trên GitHub** — chỉ bạn giữ (USB + giấy). Ai lấy được kho sao lưu cũng không đọc được dữ liệu.

## Mở một bản sao lưu

```bash
# 1. Tải tệp .tar.gz.age từ kho nha-minh-backup → Releases
# 2. Giải mã bằng khóa bí mật của bạn
age -d -i nha-minh-backup-key.txt -o backup.tar.gz nha-minh-nightly-20261126-193000.tar.gz.age
# 3. Giải nén
tar -xzf backup.tar.gz
```

Bên trong: `roles.sql`, `schema.sql`, `data.sql` (khôi phục toàn hệ thống), `app.dump` + `users.csv` (dữ liệu ứng dụng), `storage/` (tệp gốc), `manifest.json` (số dòng từng bảng lúc sao lưu).

## Khôi phục theo mức độ

### 1. Một bản ghi / một tệp — ngay trong ứng dụng
- Sửa nhầm → hồ sơ → tab **Lịch sử chỉnh sửa** → Khôi phục (giữ 30 ngày).
- Xóa nhầm → **Thùng rác** → chọn → Khôi phục (giữ 90 ngày). Khôi phục một hồ sơ sẽ khôi phục luôn quan hệ, ngày kỷ niệm, thông tin cá nhân bị xóa cùng lúc.

### 2. Một nhóm dữ liệu / một module — từ bản sao lưu
Dùng khi dữ liệu đã bị xóa vĩnh viễn. Khôi phục vào database tạm, đối chiếu, rồi chép phần cần lấy về:

```bash
createdb tam && psql -d tam -f tests/db/00_supabase_stub.sql
psql -d tam -c "\copy auth.users (id, email) from 'users.csv' csv"
pg_restore --no-owner --no-privileges --disable-triggers -d tam app.dump
# Xem dữ liệu cần lấy, ví dụ một hồ sơ:
psql -d tam -c "select * from people.persons where full_name ilike '%Bảy%'"
```

Sau đó nhờ Claude viết câu lệnh chép đúng các dòng cần thiết sang dự án thật. Luôn chạy sao lưu `manual` trước khi chép.

### 3. Toàn bộ hệ thống — dự án Supabase mới
Dùng khi mất dự án / tài khoản Supabase.

1. Tạo dự án Supabase mới (SETUP bước 2–3), lấy chuỗi kết nối Session pooler.
2. Khôi phục database (theo hướng dẫn chính thức của Supabase):
   ```bash
   psql --single-transaction --variable ON_ERROR_STOP=1 \
     --file roles.sql --file schema.sql \
     --command 'SET session_replication_role = replica' \
     --file data.sql --dbname "$CHUOI_KET_NOI_MOI"
   ```
3. Khôi phục tệp: `SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/restore-storage.mjs ./storage`
4. Cập nhật biến môi trường trên Cloudflare Pages và secrets GitHub sang dự án mới; triển khai lại Edge Functions (SETUP bước 8).
5. Đăng nhập kiểm tra; vào **Nhật ký → Kiểm tra toàn vẹn**.

## Khóa cần giữ ngoài hệ thống

| Khóa | Dùng để | Mất thì |
| --- | --- | --- |
| Khóa bí mật `age` (bước 7) | Mở bản sao lưu | Không mở được mọi bản sao lưu |
| `column_key` (bước 15) | Giải mã số giấy tờ, ghi chú khám | Hai cột này không đọc được; dữ liệu khác vẫn đủ |
| Mã khôi phục 2 lớp | Đăng nhập khi mất điện thoại | Phải nhờ quản trị dự phòng (chờ 48 giờ) |
| Mật khẩu kho + mã khôi phục 24 tiếng (mỗi người) | Mở Family Vault của người đó | **Mất vĩnh viễn** nội dung kho — không ai, kể cả quản trị, lấy lại được |

**Khôi phục sang dự án Supabase mới:** trước khi chạy ứng dụng, tạo lại `column_key` **đúng giá trị cũ** bằng `select vault.create_secret('…', 'column_key');`. Family Vault khôi phục nguyên vẹn (dữ liệu đã mã hóa nằm trong bản sao lưu; mỗi người mở bằng mật khẩu kho của mình như cũ).

## Diễn tập (bắt buộc)

| Khi nào | Việc |
| --- | --- |
| Mỗi đêm (tự động) | Khôi phục thử `app.dump` vào Postgres tạm, so khớp số dòng + chuỗi băm |
| Mỗi lần đẩy mã (CI) | Diễn tập sao lưu → khôi phục trên dữ liệu kiểm thử |
| Mỗi quý (bạn làm, ~20 phút) | Tải một bản `.age`, giải mã bằng khóa của bạn, giải nén, mở `manifest.json` — xác nhận khóa vẫn dùng được |
| Mỗi năm | Diễn tập mức 3 trên một dự án Supabase thử (gói Free cho phép 2 dự án) |

## Khi sao lưu báo lỗi

Ứng dụng gửi thông báo “Sao lưu chưa thành công”. Mở kho `nha-minh` → Actions → lần chạy bị đỏ → xem bước lỗi. Lỗi thường gặp: mật khẩu database đổi (cập nhật `SUPABASE_DB_URL`), token kho sao lưu hết hạn (tạo lại `BACKUP_REPO_TOKEN`), dự án Supabase bị tạm dừng (bấm Restore).
