# Cấu trúc database

Mỗi module có **schema riêng**; nền tảng dùng chung nằm trong schema `core`. Chi tiết từng cột: [DATABASE-COLUMNS.md](DATABASE-COLUMNS.md) (tự sinh từ migration).

## Cột chuẩn của mọi bảng nghiệp vụ

| Cột | Ý nghĩa |
| --- | --- |
| `id` (uuid), `family_id` | Định danh, thuộc gia đình nào |
| `owner_id`, `visibility` | Chủ sở hữu và mức hiển thị: `private` (chỉ chủ + chính người đó) · `admins` · `family` |
| `version`, `updated_at`, `updated_by` | Mỗi lần sửa: lưu bản cũ vào `core.record_versions`, tăng phiên bản |
| `deleted_at`, `deleted_by`, `delete_batch` | Xóa mềm vào thùng rác; xóa cùng lúc chung một `delete_batch` để khôi phục cả nhóm |
| `is_protected` | Kỷ niệm/tài liệu quan trọng: không bị tự dọn, không xóa được khi đang bật |
| `created_by`, `created_at` | Không đổi được sau khi tạo (trigger chặn) |

## Schema `core` — nền tảng

| Bảng | Vai trò |
| --- | --- |
| `installation` | Email chủ hệ thống khai báo lúc cài đặt (một dòng) |
| `families` | Gia đình, hạn mức dung lượng, thời gian tự khóa |
| `roles`, `role_permissions` | 6 vai trò × quyền theo module × hành động (view/create/edit/delete/download/share) |
| `memberships` | Tài khoản thuộc gia đình nào, vai trò, trạng thái. Chỉ một `owner` mỗi gia đình (chỉ mục duy nhất) |
| `modules` | **Module Registry**: đủ 18 module, `enabled` = đã triển khai |
| `record_shares` | Chia sẻ riêng một bản ghi cho một người, có hạn |
| `activity_log` | Nhật ký chỉ ghi thêm, **chuỗi băm SHA-256** chống sửa; `core.verify_activity_chain()` kiểm tra |
| `record_versions` | Lịch sử phiên bản mọi bảng |
| `retention_policies`, `trash_tables` | Thời hạn thùng rác theo loại dữ liệu; bảng nào có thùng rác |
| `files`, `file_links`, `storage_purge_queue` | Kho tệp tập trung (metadata + SHA-256 chống trùng), gắn tệp vào bản ghi bất kỳ |
| `notifications` | Thông báo trong ứng dụng (lõi Notification Hub), chống gửi trùng bằng `dedupe_key` |
| `backups` | Kết quả sao lưu hằng đêm + kết quả khôi phục thử |
| `owner_transfers` | Bàn giao chủ hệ thống (chờ 72 giờ) |
| `emergency_requests` | Khôi phục khẩn cấp (chờ 48 giờ, chủ tài khoản hủy được) |
| `recovery_codes` | 10 mã khôi phục 2 lớp, chỉ lưu bản băm bcrypt |
| `known_devices` | Thiết bị đã từng đăng nhập (cảnh báo thiết bị mới) |

## Schema `people` — Module 01 Hồ sơ thành viên

| Bảng | Vai trò |
| --- | --- |
| `persons` | Thông tin cơ bản (họ tên, tên gọi, ảnh, ngày sinh, giới tính, quê quán, quan hệ, bên nội/ngoại, đã mất) |
| `person_details` | Thông tin cá nhân (giờ/nơi sinh, điện thoại, email, địa chỉ, nghề, nơi làm việc, sở thích, ghi chú, trường tùy chỉnh). **Mặc định riêng tư**, mức hiển thị riêng với `persons` |
| `relationships` | Quan hệ giữa 2 người (cha/mẹ–con, vợ/chồng, anh/chị/em, khác) — nền cho cây gia đình (Module 16) |
| `person_events` | Sinh nhật (tự tạo), ngày cưới, ngày giỗ, kỷ niệm — dương hoặc **âm lịch** |
| `custom_fields` | Trường tùy chỉnh do quản trị định nghĩa (chữ, đoạn văn, số, ngày, danh sách) |

Âm lịch: `people.solar_to_lunar()`, `people.lunar_to_solar()` (thuật toán Hồ Ngọc Đức, múi giờ +7), đã kiểm thử với Tết 2025, 2026, 2027, Trung thu 2026, tháng 6 nhuận 2025.

## Hàm chính (gọi từ giao diện)

| Hàm | Việc |
| --- | --- |
| `core.whoami()` | Tôi là ai, vai trò, mức xác thực |
| `core.bootstrap_owner()` | Khởi tạo gia đình (chỉ email đã khai báo, chỉ một lần) |
| `core.accept_invitation()` · `core.set_member_role()` · `core.set_member_status()` | Thành viên & vai trò |
| `core.start/accept/cancel/complete_owner_transfer()` | Bàn giao chủ hệ thống |
| `core.request/cancel_emergency_recovery()` | Khôi phục khẩn cấp |
| `core.set_recovery_codes()` | Tạo 10 mã khôi phục (cần phiên 2 lớp) |
| `core.my_sessions()` · `core.revoke_session()` · `core.register_login()` | Thiết bị & phiên |
| `core.request_upload()` · `core.confirm_upload()` | Tải tệp: kiểm quyền, hạn mức, trùng lặp |
| `core.list_trash()` · `core.restore_from_trash()` · `core.purge_from_trash()` | Thùng rác |
| `core.restore_version()` | Khôi phục phiên bản cũ |
| `people.trash()` · `people.set_protected()` · `people.upcoming_events()` | Hồ sơ |

Hàm **chỉ máy chủ** gọi được (giao diện bị chặn): `create_invitation`, `consume_recovery_code`, `claim_emergency_recovery`, `record_backup`, `purge_expired`, `queue_event_reminders`, `write_log`, `notify`.

## Việc định kỳ (pg_cron)

| Lịch (giờ VN) | Việc |
| --- | --- |
| 02:15 hằng ngày | `core.purge_expired()` — dọn thùng rác quá hạn, phiên bản cũ > 30 ngày, nhật ký > 24 tháng (trừ mục được bảo vệ) |
| 07:00 hằng ngày | `people.queue_event_reminders()` — thông báo sinh nhật/giỗ/kỷ niệm, theo quyền xem của từng người |
| 02:30 hằng ngày (GitHub Actions) | Sao lưu + khôi phục thử + dọn tệp đã hết hạn |

## Thêm module mới (quy trình)

1. Tạo migration mới `supabase/migrations/<ngày>_<module>.sql` — chỉ thêm schema/bảng/cột.
2. Bảng dùng cột chuẩn; gắn trigger `core.touch_and_version` và `core.audit_row('<module>')`; đăng ký vào `core.trash_tables`.
3. Viết RLS dựa trên `core.can(family, '<module>', '<action>')`.
4. Thêm quyền vào `core.role_permissions`, bật `core.modules.enabled` khi đã duyệt.
5. Thêm kiểm thử vào `tests/db/` → CI phải xanh → chạy workflow **deploy-db** (tự sao lưu trước).
