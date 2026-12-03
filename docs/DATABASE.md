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

## Schema `finance` — Module 02 Tài chính (Giai đoạn 2)

Tiền lưu bằng **số nguyên đồng** (`bigint`), không dùng số thực nên không sai lệch làm tròn.

| Bảng | Vai trò |
| --- | --- |
| `accounts` | Ví/tài khoản: tiền mặt, ngân hàng, ví điện tử, thẻ tín dụng, tiết kiệm; số dư đầu kỳ |
| `categories` | Danh mục thu/chi; bộ mặc định tạo sẵn khi lập gia đình (`system_key`), thêm/sửa được |
| `transactions` | Thu, chi, chuyển khoản; `client_op_id` duy nhất chống ghi trùng khi gửi lại lúc mất mạng; `external_id` dành cho nhập sao kê sau này |
| `budgets` | Ngân sách tháng theo danh mục hoặc tổng |
| `recurring` | Khoản định kỳ (tiền nhà, học phí…): **chỉ tạo nhắc, chờ bạn bấm Ghi** — không tự ghi tiền |
| `savings_goals`, `goal_entries` | Mục tiêu tiết kiệm và các lần góp |
| `debts`, `debt_payments` | Cho vay / đi vay, các lần trả |
| `assets` | Tài sản (nhà, xe, vàng…) để tính tài sản ròng |
| `bank_connections` | Chỗ dành sẵn cho liên kết ngân hàng **chỉ đọc**; cột `read_only` luôn `true` (ràng buộc CHECK). Chưa kết nối ngân hàng nào |

Hàm: `account_balances`, `summary` (thu/chi theo ngày/tuần/tháng/năm), `by_category`, `month_compare` (cảnh báo tăng > 30% và ≥ 200.000 đ so với trung bình 3 tháng), `budget_status`, `suggest_category` (gợi ý danh mục theo các lần ghi trước — **không dùng AI**), `net_worth`, `record_debt_payment`, `confirm_recurring`.

## Schema `bills` — Module 03 Hóa đơn sinh hoạt

| Bảng | Vai trò |
| --- | --- |
| `utility_accounts` | Khoản hóa đơn: điện, nước, internet, gas, điện thoại…; nhà cung cấp, mã khách hàng, hạn trả hằng tháng |
| `periods` | Từng kỳ (mỗi tháng một dòng): số tiền, chỉ số tiêu thụ, ảnh hóa đơn (giữ bản gốc), trạng thái, giao dịch đã trả |

Hàm: `mark_paid` (đánh dấu trả **và** ghi một khoản chi vào Tài chính trong cùng giao dịch database), `period_trends`.

## Schema `shopping` — Module 04 Mua sắm

| Bảng | Vai trò |
| --- | --- |
| `lists` | Danh sách mua (đi chợ, đồ cho bé…), chia sẻ cho cả nhà hoặc riêng |
| `items` | Món cần mua: số lượng, đơn vị, giá dự kiến, giá thực tế, người mua, ngày mua |

Hàm: `mark_bought` (đánh dấu đã mua nhiều món + ghi **một** khoản chi vào Tài chính), `price_history` (giá từng lần mua, rẻ nhất/đắt nhất).

## Thông báo đẩy (trong `core`, Giai đoạn 2)

| Bảng | Vai trò |
| --- | --- |
| `push_subscriptions` | Thiết bị đã bật nhận thông báo (endpoint + khóa của trình duyệt). Không có dữ liệu cá nhân khác |
| `notification_prefs` | Mỗi người chọn loại thông báo muốn nhận và giờ yên lặng |
| `notification_deliveries` | Lịch sử gửi từng thiết bị (thành công / lỗi) |
| `trash_children` | Quan hệ xóa kèm (xóa tài khoản → xóa kèm giao dịch…), khôi phục cùng nhóm |

## Giai đoạn 3 — Kỷ niệm

| Schema.bảng | Vai trò |
| --- | --- |
| `album.albums` | Album theo dịp (thôi nôi, Tết, du lịch…), ảnh bìa, mức hiển thị riêng |
| `album.items` | Một ảnh/video: `file_id` = **bản gốc** (trigger chặn thay đè), `preview_file_id` 1600px / ảnh bìa video, `thumb_file_id` 400px, ngày chụp (đọc EXIF), chú thích, nơi chụp, yêu thích |
| `album.item_people` | Ai có trong ảnh (gắn với `people.persons`) |
| `baby.milestones` | Cột mốc của bé (biết cười, lẫy, bước đi, mọc răng…), gắn được một ảnh trong album |
| `baby.growth` | Cân nặng / chiều cao / vòng đầu — chỉ ghi và vẽ biểu đồ, **không đánh giá, không chẩn đoán** |
| `baby.diary` | Nhật ký hằng ngày, tâm trạng |
| `time_capsule.capsules` | Hộp thời gian: ngày mở, người nhận, thời điểm niêm phong |
| `time_capsule.entries` | Thư / ghi âm / ảnh trong hộp. Đọc được chỉ khi: chưa niêm phong và là thư của mình, **hoặc** đã niêm phong + tới ngày mở + là người nhận |
| `core.file_access_rules`, `core.file_lock_rules` | Điểm mở rộng quyền đọc tệp: hộp thời gian đã mở → người nhận đọc được tệp riêng tư; đã niêm phong → khóa cả người tải lên |

Cây gia đình (Module 16) dùng `people.persons` + `people.relationships`; thêm trigger **chặn vòng lặp** cha–con và hàm `people.tree_data()`.

Hàm: `core.my_permissions`, `album.album_summary`, `album.on_this_day`, `album.set_people`, `baby.timeline`, `time_capsule.list`, `time_capsule.seal`, `time_capsule.queue_openings` (cron 08:00).

## Giai đoạn 4 — Cuộc sống hằng ngày

Mọi bảng mới dùng `core.setup_std_table()`: trigger phiên bản + nhật ký, thùng rác, RLS theo `owner_id`/`visibility`, kiểm tra `person_id` và `file_ids` cùng gia đình.

| Schema.bảng | Vai trò |
| --- | --- |
| `health.records` (+ view `records_v`) | Lần khám, xét nghiệm, dị ứng, bệnh mạn tính… Ghi chú **mã hóa** (`notes_enc`). Mặc định riêng tư |
| `health.medications` | Thuốc theo đơn: liều là chữ người dùng chép, giờ nhắc `times` (HH:MM) |
| `health.vaccinations` | Mũi đã tiêm, hẹn mũi tiếp (nhắc trước 7 và 1 ngày) |
| `calendar.events` | Sự kiện, lặp ngày/tuần/tháng/năm, nhắc trước 0–10080 phút; `calendar.agenda()` gộp mọi nguồn có ngày |
| `home.items` · `home.maintenance` · `home.service_log` | Đồ dùng + bảo hành, lịch bảo dưỡng, lịch sử sửa chữa (`home.record_service()` dời hạn + tùy chọn ghi chi) |
| `documents.documents` (+ view `documents_v`) | Giấy tờ: số **mã hóa** (`number_enc`), chỉ giữ 4 số cuối; `documents.reveal_number()` ghi nhật ký mỗi lần xem. Mặc định riêng tư + được bảo vệ |
| `family_vault.keys` · `family_vault.items` | Family Vault — chỉ chứa khóa đã bọc và dữ liệu đã mã hóa trên thiết bị; RLS chỉ chủ kho (không có nhánh quản trị) |
| `tasks.tasks` | Việc gia đình: giao người, hạn, lặp lại (xong → tự tạo kỳ sau), điểm thưởng; `tasks.points_board()` |
| `notebook.recipes` · `meal_plans` · `notes` | Công thức, thực đơn tuần, ghi chú; `notebook.add_to_shopping()` đưa nguyên liệu vào Mua sắm |

Mã hóa cột: `core.enc()` / `core.dec()` dùng pgcrypto AES-256 với khóa `column_key` trong Supabase Vault.

## Giai đoạn 5 — Family Inbox & Trợ lý AI

| Schema.bảng | Vai trò |
| --- | --- |
| `inbox.items` | Mục cần xử lý: nguồn (gõ tay, giọng nói, chia sẻ, tệp, đường dẫn), gợi ý loại + ngày (quy tắc, không AI), trạng thái, đã chuyển thành bản ghi nào (`converted_table`/`converted_id`, chỉ các bảng cho phép) |
| `ai.settings` | Cấu hình AI của gia đình: bật/tắt (mặc định tắt), nhà cung cấp, model, giá / 1 triệu token, ngân sách tháng, tối đa mỗi lần, lượt/người/ngày, vai trò được dùng, cho gửi ảnh. Chỉ sửa qua `ai.save_settings()` (chủ hệ thống + 2 lớp). **Không chứa khóa API** |
| `ai.usage` | Mỗi lần dùng: mức giữ chỗ, token thật, chi phí thật, trạng thái. Người dùng thấy của mình, quản trị thấy tất cả |

Hàm: `ai.status()`, `ai.reserve()` (khóa hàng cấu hình, kiểm tra mọi giới hạn **trước** khi gọi AI), `ai.finalize()` (chỉ máy chủ), `ai.expire_reservations()` (cron 10 phút), `inbox.counts()`.

## Giai đoạn 6 — Hoàn thiện

| Hàm | Việc |
| --- | --- |
| `core.search(family, từ khóa)` | Tìm trong 17 loại dữ liệu với quyền của người tìm (RLS), không dấu (`core.fold`). Không tìm trong Family Vault và các cột đã mã hóa |
| `core.permission_matrix()` · `core.set_role_permission()` | Bảng quyền vai trò × module; chỉ chủ hệ thống (2 lớp) đổi được, có giới hạn cứng, ghi nhật ký + báo quản trị |
| `core.system_health()` | Dung lượng database/tệp, sao lưu đã khôi phục thử, khóa mã hóa, pg_cron, thông báo đẩy, 2 lớp của quản trị, quản trị dự phòng, chuỗi băm nhật ký, AI |

## Nhập sao kê (migration 0012)

| Thành phần | Vai trò |
| --- | --- |
| `finance.imports` | Mỗi lần nhập: tệp, tài khoản, số dòng mới / trùng, khoảng ngày |
| `finance.transactions.import_id` | Giao dịch thuộc lần nhập nào; `external_id` + chỉ mục duy nhất theo tài khoản chống trùng |
| `finance.import_statement()` | Nhận các dòng đã tách trên máy (tối đa 3000/lần), kiểm quyền, gợi ý danh mục, ghi nhật ký |
| `finance.suggest_category()` | Nay so khớp không dấu và bỏ các từ chung của ngân hàng |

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
| `core.trash_rows()` | Xóa vào thùng rác cho mọi module mới (kèm bản ghi con) |
| `core.save_push_subscription()` · `core.remove_push_subscription()` · `core.set_notification_prefs()` | Thông báo đẩy |

Hàm **chỉ máy chủ** gọi được (giao diện bị chặn): `create_invitation`, `consume_recovery_code`, `claim_emergency_recovery`, `record_backup`, `purge_expired`, `queue_event_reminders`, `write_log`, `notify`, `finance.process_recurring`, `bills.queue_due_reminders`, `core.claim_push_batch`, `core.record_push_result`, `core.finish_push`.

## Việc định kỳ (pg_cron)

| Lịch (giờ VN) | Việc |
| --- | --- |
| 02:15 hằng ngày | `core.purge_expired()` — dọn thùng rác quá hạn, phiên bản cũ > 30 ngày, nhật ký > 24 tháng (trừ mục được bảo vệ) |
| 07:00 hằng ngày | `people.queue_event_reminders()` — thông báo sinh nhật/giỗ/kỷ niệm, theo quyền xem của từng người |
| 07:05 hằng ngày | `finance.process_recurring()` — nhắc khoản định kỳ đến hạn (chỉ nhắc, không tự ghi tiền) |
| 07:10 hằng ngày | `bills.queue_due_reminders()` — nhắc hóa đơn trước hạn 3 ngày, đúng hạn, quá hạn |
| 07:15 hằng ngày | `core.queue_life_reminders()` — giấy tờ hết hạn, lịch tiêm, bảo hành, bảo dưỡng, việc hôm nay |
| Mỗi 15 phút | `health.queue_med_reminders()` — nhắc giờ thuốc |
| Mỗi 5 phút | `calendar.queue_reminders()` — nhắc sự kiện trước giờ hẹn |
| 08:00 hằng ngày | `time_capsule.queue_openings()` — báo người nhận khi hộp thời gian tới ngày mở |
| Mỗi 10 phút | `ai.expire_reservations()` — lượt AI bỏ dở → hết hạn, không tính tiền |
| Mỗi 5 phút | `nha-minh-send-push` — gọi Edge Function `send-push` gửi thông báo đẩy (tôn trọng giờ yên lặng) |
| 02:30 hằng ngày (GitHub Actions) | Sao lưu + khôi phục thử + dọn tệp đã hết hạn |

## Thêm module mới (quy trình)

1. Tạo migration mới `supabase/migrations/<ngày>_<module>.sql` — chỉ thêm schema/bảng/cột.
2. Bảng dùng cột chuẩn; gắn trigger `core.touch_and_version` và `core.audit_row('<module>')`; đăng ký vào `core.trash_tables`.
3. Viết RLS dựa trên `core.can(family, '<module>', '<action>')`.
4. Thêm quyền vào `core.role_permissions`, bật `core.modules.enabled` khi đã duyệt.
5. Thêm kiểm thử vào `tests/db/` → CI phải xanh → chạy workflow **deploy-db** (tự sao lưu trước).

## Migration 0014 — phân quyền hiển thị

| Đối tượng | Vai trò |
|---|---|
| `core.member_permissions` | Quyền riêng từng thành viên: `allow` / `deny` theo module × hành động (thêm hành động `summary` = xem tổng quan) |
| `core.file_refs` | Cột nào của bảng nào chứa mã tệp — tệp đi theo quyền của bản ghi |
| `core.shareable_tables` | Bảng hỗ trợ chia sẻ riêng (module, cột tên, đường dẫn) |
| `core.can_user`, `core.can`, `core.child_locked`, `core.is_adult` | Kiểm tra quyền (vai trò + quyền riêng + khóa cứng trẻ em) |
| `core.member_access`, `core.permission_audit`, `core.list_shares` | Màn hình Phân quyền |
| `core.share_record`, `core.revoke_share`, `core.set_member_permission` | Thay đổi quyền (ghi nhật ký, báo người liên quan) |
| `core.recent_auth`, `core.log_reauth` | Xác thực lại trong 10 phút |
| `finance.overview` | Con số tổng tháng cho mức "Xem tổng quan" |
| Mức hiển thị `adults` | Thêm vào ràng buộc `visibility` của mọi bảng |

## Migration 0016–0017 — tốc độ RLS

| Thay đổi | Tác dụng |
|---|---|
| `core.file_ref_index` (tệp → bản ghi chứa nó), cập nhật bằng trigger `file_refs_sync` | Kiểm tra quyền tệp chỉ đọc đúng bản ghi chứa tệp, không dò 15 bảng |
| `core.file_locked` trả lời ngay cho tệp không thuộc giấy tờ / hộp thời gian | Bỏ 2 truy vấn mỗi tệp ảnh |
| `core.my_role`, `core.can`, `core.is_shared` nhớ kết quả trong **một giao dịch** (khóa = JWT claims + thế hệ quyền) | Bỏ ~10 truy vấn nhỏ mỗi dòng; thay đổi vai trò / quyền / chia sẻ / module tăng thế hệ → hết hiệu lực ngay |

Đo trên 3.000 ảnh album, người lớn xem: liệt kê tệp **4,0 s → 0,58 s**; lấy 50 tệp theo mã (một trang album) **90 ms → 12 ms**.
Kiểm thử `22_hardening.sql` chứng minh bộ nhớ tạm không trả kết quả cũ khi quyền đổi giữa chừng giao dịch.
