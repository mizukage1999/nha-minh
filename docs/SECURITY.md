# Bảo mật & phân quyền

## Nguyên tắc

1. **Quyền kiểm tra ở database** (Row Level Security + hàm có kiểm tra). Giao diện ẩn nút chỉ để dễ dùng — gọi API trực tiếp cũng bị chặn y như vậy.
2. **Mặc định đóng**: thông tin cá nhân mặc định riêng tư; không bảng nào có quyền DELETE từ giao diện; bảng nhạy cảm không có policy đọc.
3. **Quyền quản trị chỉ có hiệu lực khi phiên đã xác thực 2 lớp** (`aal2`). Đăng nhập chỉ bằng mật khẩu = quyền thường.
4. **Không tự cấp quyền**: lời mời không bao giờ cấp quyền quản trị; chỉ chủ hệ thống cấp, người nhận phải bật 2 lớp trước.

## Vai trò

| Vai trò | Quyền |
| --- | --- |
| Chủ hệ thống | Toàn quyền. Một người duy nhất (ràng buộc database). Chỉ đổi qua bàn giao |
| Quản trị viên | Quản lý thành viên, dữ liệu chung, xóa vĩnh viễn, xem nhật ký mọi người. Không cấp/thu quyền quản trị |
| Quản trị dự phòng | Như người lớn + gửi yêu cầu khôi phục khẩn cấp |
| Người lớn | Xem/thêm/sửa/xóa (vào thùng rác) dữ liệu chung |
| Con | Chỉ xem dữ liệu chung |
| Khách | Chỉ xem bản ghi được chia sẻ riêng |

Hồ sơ/thông tin **riêng tư**: chỉ người tạo và chính người trong hồ sơ xem được — **kể cả quản trị viên cũng không**.

## Các lớp bảo vệ đã có (Giai đoạn 1)

| Lớp | Cách làm | Kiểm thử |
| --- | --- | --- |
| Đăng nhập | Không cho tự đăng ký; mật khẩu ≥ 10 ký tự, chữ + số; Supabase lưu bcrypt | Cấu hình Auth |
| 2 lớp | TOTP; bắt buộc với chủ hệ thống, quản trị, quản trị dự phòng | `tests/db/11_accounts.sql` |
| Mã khôi phục | 10 mã dùng một lần, lưu bcrypt, chặn dò mã (5 lần sai/giờ) | có |
| Mất thiết bị 2 lớp | Đăng nhập mật khẩu + 1 mã khôi phục → gỡ yếu tố cũ → bắt bật lại | có |
| Mất cả mã khôi phục | Quản trị dự phòng gửi yêu cầu → chủ tài khoản được báo, 48 giờ để hủy → hệ thống gỡ 2 lớp và gửi email đặt lại mật khẩu tới **chính email chủ tài khoản** | có |
| Bàn giao chủ hệ thống | Chủ khởi động → người nhận chấp nhận (2 lớp) → chờ 72 giờ, hai bên hủy được → hoán đổi vai trò | có |
| Phiên & thiết bị | Danh sách phiên, đăng xuất từ xa, cảnh báo thiết bị mới, tự khóa sau N phút | có |
| Thao tác nguy hiểm | Xóa vĩnh viễn: quản trị + 2 lớp + gõ “XOA VINH VIEN”; xóa > 20 mục: gõ “XOA HANG LOAT” + báo quản trị | có |
| Nhật ký | Chỉ ghi thêm; chặn sửa/xóa kể cả quyền database; chuỗi băm phát hiện can thiệp; thông tin cá nhân chỉ ghi **tên trường**, không ghi giá trị | có |
| Tệp | Bucket riêng tư; chỉ tải lên đường dẫn đã xin; xem bằng URL ký tạm 1 giờ; hạn mức dung lượng | có |
| Mã hóa | HTTPS; database & Storage mã hóa khi lưu (Supabase); bản sao lưu mã hóa age, khóa chỉ chủ giữ | — |
| Trình duyệt | CSP, chống nhúng khung, HSTS (`public/_headers`); service worker không bao giờ lưu đệm dữ liệu | — |
| Khóa bí mật | `service_role` chỉ ở GitHub Secrets / Edge Functions; giao diện chỉ có khóa anon công khai | — |

Kết quả Giai đoạn 1: **129 kiểm thử database đạt**, gồm kiểm thử từng vai trò cố làm việc không được phép.

## Thêm ở Giai đoạn 2

| Lớp | Cách làm | Kiểm thử |
| --- | --- | --- |
| Quyền tài chính | Mặc định chỉ Người lớn, Quản trị dự phòng, Chủ/Quản trị (có 2 lớp) xem được Tài chính & Hóa đơn. **Trẻ em và Khách không thấy**; Trẻ em chỉ dùng được Mua sắm | `tests/db/14_finance.sql` |
| Riêng tư từng khoản | Tài khoản, giao dịch, mục tiêu, khoản nợ đều có `visibility`; khoản *riêng tư* chỉ người tạo thấy — **cả quản trị cũng không** | có |
| Không tự động tiêu tiền | Khoản định kỳ chỉ nhắc; hóa đơn chỉ ghi khi bạn bấm “Đã trả”; không có chức năng chuyển tiền | có |
| Ngân hàng | Không lưu mật khẩu Internet Banking, mã PIN, OTP. Bảng `bank_connections` buộc `read_only = true` | có (ràng buộc CHECK) |
| Ghi khi mất mạng | Hàng đợi trên máy chỉ chứa giao dịch đang chờ gửi; mỗi giao dịch có mã riêng nên gửi lại không bị ghi trùng | có |
| Thông báo đẩy | Chỉ gửi cho người **có quyền xem** bản ghi đó (kiểm tra lại quyền từng người trước khi xếp hàng); Edge Function `send-push` chỉ chạy khi có `CRON_SECRET` đúng (so sánh thời gian hằng); khóa riêng VAPID chỉ ở Supabase | có |

Tổng Giai đoạn 2: **179 kiểm thử database đạt**.

## Thêm ở Giai đoạn 3

| Lớp | Cách làm | Kiểm thử |
| --- | --- | --- |
| Quyền kỷ niệm | Người lớn / quản trị dự phòng: đầy đủ. **Trẻ em**: xem album, cây gia đình; viết thư vào hộp thời gian; không tải ảnh, không xem nhật ký của bé. **Khách**: không thấy gì (mặc định riêng tư) | `tests/db/15_memories.sql` |
| Bản gốc bất biến | Ảnh/video luôn trỏ tới tệp gốc; trigger chặn thay tệp gốc; bản xem chỉ là bản phụ | có |
| Ảnh riêng tư | Mỗi ảnh, album, cột mốc, nhật ký có mức hiển thị; riêng tư thì quản trị cũng không thấy; tệp tải lên mang cùng mức hiển thị | có |
| Hộp thời gian | Sau niêm phong: database **từ chối** đọc thư và tệp đính kèm với mọi tài khoản (kể cả người tạo, quản trị) cho tới ngày mở; không sửa ngày mở, không thêm thư; hộp tự được bảo vệ khỏi xóa nhầm | có |
| Giới hạn trung thực | Người nắm quyền quản trị **máy chủ database** (khóa `service_role`, mật khẩu database) về kỹ thuật vẫn đọc được dữ liệu. Hộp thời gian là khóa theo quyền, không phải mã hóa đầu cuối | — |

Tổng Giai đoạn 3: **230 kiểm thử database đạt**.

## Thêm ở Giai đoạn 4

| Lớp | Cách làm | Kiểm thử |
| --- | --- | --- |
| Mã hóa cột nhạy cảm | Số giấy tờ và ghi chú khám mã hóa AES-256 (pgcrypto) bằng khóa trong Supabase Vault; bản sao lưu chỉ chứa dữ liệu đã mã hóa; không có khóa thì **từ chối lưu** chứ không lưu chữ thường; nhật ký không ghi giá trị | `tests/db/16_life.sql` |
| Xem số giấy tờ | Chỉ hiện 4 số cuối; xem đủ phải bấm riêng, tự ẩn sau 30 giây, **mỗi lần xem ghi nhật ký** | có |
| Sức khỏe & giấy tờ riêng tư | Mặc định "Chỉ mình tôi" — quản trị cũng không thấy; trẻ em không có quyền module Sức khỏe, Giấy tờ | có |
| Không chẩn đoán | Ứng dụng chỉ ghi và nhắc; liều thuốc là chữ người dùng chép từ đơn; không có chức năng gợi ý, đổi liều, đánh giá | — |
| Family Vault | Mã hóa đầu cuối trên thiết bị (Web Crypto: PBKDF2-SHA256 600.000 vòng → bọc khóa AES-256-GCM); mã khôi phục 24 tiếng (192 bit); máy chủ không có mật khẩu/khóa; RLS chỉ chủ kho; sai 5 lần → khóa tạm tăng dần + báo chủ kho; tự khóa khi không dùng hoặc rời tab; chặn lưu PIN/OTP/mật khẩu Internet Banking; không có trong ZIP xuất | có (DB + đơn vị mã hóa) |
| Việc của trẻ em | Trẻ em xem/đánh dấu việc chung, tạo việc; không xóa | có |

Tổng Giai đoạn 4: **285 kiểm thử database** + 38 kiểm thử đơn vị.

## Thêm ở Giai đoạn 5

| Lớp | Cách làm | Kiểm thử |
| --- | --- | --- |
| AI tắt mặc định | Không có cấu hình = tắt; bật cần chủ hệ thống + 2 lớp + ngân sách > 0; mọi thay đổi ghi nhật ký | `tests/db/17_inbox_ai.sql` |
| Không phát sinh chi phí khi chưa đồng ý | Mỗi yêu cầu: ước tính → người dùng bấm “Đồng ý” với mức tối đa → database giữ chỗ (khóa hàng, kiểm tra ngân sách tháng tính cả lượt đang chạy, mức/lần, lượt/ngày, vai trò, ảnh) → mới gọi AI. Ước tính cao hơn mức đã đồng ý → bắt xác nhận lại | có |
| Khóa API | Chỉ trong Edge Function Secrets; không ở database, không ở giao diện; Gemini gửi khóa qua header (không lộ trên URL nhật ký) | có (bộ chuyển) |
| Dữ liệu gửi AI | Trợ lý không tự đọc dữ liệu gia đình; chỉ gửi đúng nội dung người dùng gõ / chọn. “Nhận xét thu chi” chỉ gửi số tổng theo danh mục | — |
| An toàn nội dung | Lời nhắc hệ thống bắt buộc: không chẩn đoán, không kê đơn, không đổi liều; không hỏi/ghi PIN, OTP, mật khẩu | có |
| Trẻ em & khách | Không bao giờ dùng được AI (không nằm trong danh sách vai trò cho phép) | có |
| Inbox | Không đọc tin nhắn Zalo / Messenger / email riêng. Chỉ nhận thứ người dùng tự gõ, nói, chọn tệp hoặc **chủ động bấm Chia sẻ**; nội dung chia sẻ chỉ cất tạm trên máy tới khi bấm Thêm | có |
| Giọng nói | Web Speech API của trình duyệt — trên Chrome, âm thanh do Google chuyển thành chữ (ghi rõ trên giao diện) | — |

Tổng Giai đoạn 5: **317 kiểm thử database** + 46 kiểm thử đơn vị + 6 kiểm thử bộ chuyển AI.

## Thêm ở Giai đoạn 6

| Lớp | Cách làm | Kiểm thử |
| --- | --- | --- |
| Phân quyền chỉnh tay | Chỉ chủ hệ thống + 2 lớp; không đổi quyền owner/admin; không cấp AI cho trẻ em/khách; không cấp xóa/chia sẻ cho khách; mỗi thay đổi ghi nhật ký **và** báo mọi quản trị viên | `tests/db/18_polish.sql` |
| Tìm kiếm | Chạy với quyền người tìm (RLS) — không lộ mục riêng tư, không tìm theo số giấy tờ / dữ liệu mã hóa / Family Vault | có |
| Tình trạng hệ thống | Chỉ quản trị; cảnh báo khi quản trị chưa 2 lớp, chưa có quản trị dự phòng, sao lưu chưa khôi phục thử > 36 giờ, nhật ký bị sửa | có |

Tổng cuối: **349 kiểm thử database** · 52 kiểm thử đơn vị · 6 kiểm thử bộ chuyển AI · chạy thử trong Chrome toàn bộ 30+ trang × 2 cỡ màn hình.

## Chưa có (đã lên lịch)

| Việc | Giai đoạn | Ghi chú |
| --- | --- | --- |
| Cảnh báo qua email | Khi có tên miền riêng đã xác minh | Đã có cảnh báo trong ứng dụng + thông báo đẩy |
| Passkey (vân tay/Face ID) | Sau khi Supabase hỗ trợ ổn định | |

## Lưu ý vận hành

- Đăng xuất từ xa thu hồi quyền làm mới phiên ngay; thiết bị đó tối đa 1 giờ sau mất truy cập (token hiện tại hết hạn).
- Supabase Free tự tạm dừng khi ít hoạt động: dữ liệu không mất, bấm Restore.
- Đổi mật khẩu database Supabase → nhớ cập nhật secret `SUPABASE_DB_URL`.
- Không bao giờ dán `service_role key` vào giao diện, tin nhắn hay email.

## Phân quyền hiển thị theo thành viên (migration 0014)

Chi tiết đầy đủ: [PHAN-QUYEN.md](PHAN-QUYEN.md). Tóm tắt các lớp bảo vệ:

- `core.can()` = vai trò + quyền riêng từng thành viên (`core.member_permissions`, chặn thắng cho phép) + **khóa cứng** 6 module với trẻ em/khách (`core.child_locked`).
- Mức hiển thị bản ghi: `private` / `admins` / `adults` (mới) / `family`; `core.row_visible()` kiểm tra ở RLS.
- Tệp đính kèm: `core.files` chỉ đọc được khi đọc được **bản ghi chứa tệp** (`core.file_refs` + `core.file_ref_visible`, chạy với quyền người gọi). Vá lỗ cũ: tệp "Cả nhà" trước đây ai cũng liệt kê được qua API.
- Chia sẻ riêng: `core.share_record` / `core.revoke_share` — chỉ chủ bản ghi; không chia sẻ module khóa cứng cho trẻ em; kiểm tra lại cả lúc đọc (`core.share_ok`).
- Xác thực lại: `core.recent_auth(10)` đọc `amr` trong JWT do Supabase Auth ký. Bắt buộc cho `documents.reveal_number` và tệp của giấy tờ được bảo vệ (`documents.file_lock`).
- Thông báo đẩy: `core.claim_push_batch` thay nội dung các loại nhạy cảm (hóa đơn, khoản định kỳ, giấy tờ, thuốc, tiêm, chia sẻ) bằng câu chung; người dùng có thể ẩn nội dung mọi thông báo (`hide_preview`).
- Lịch sử: `core.permission_audit` (quản trị) — cấp/thu quyền, chia sẻ, xem số giấy tờ, mở Vault, xác thực lại. Tiêu đề giấy tờ người khác đã xem không hiện cho quản trị.
- Kiểm thử: `tests/db/21_privacy.sql` đóng vai quản trị / 2 người lớn / trẻ em / khách gọi thẳng bảng và hàm (74 kiểm tra).

## Rà soát bảo mật (migration 0015)

Vá 3 lỗ phát hiện khi rà soát, mỗi lỗ có kiểm thử chứng minh (`tests/db/22_hardening.sql`):

| Lỗ | Hậu quả trước khi vá | Cách vá |
|---|---|---|
| Người đăng nhập tự gọi `core.dec()` trên cột `number_enc` / `notes_enc` | Đọc được số giấy tờ, ghi chú khám **không cần xác thực lại, không ghi nhật ký** | Cột `*_enc` không SELECT được; `core.enc/dec` chỉ dùng nội bộ; ghi chú khám giải mã qua `health.record_notes(id)` có kiểm tra quyền |
| `people.person_by_id()` không kiểm tra quyền, ai cũng gọi được | Biết mã hồ sơ là đọc được hồ sơ, kể cả chưa đăng nhập | Chỉ trả hồ sơ người gọi được xem/sửa |
| `core.storage_used_bytes()` | Biết dung lượng của gia đình khác | Chỉ thành viên |

Ngoài ra:
- **Người chưa đăng nhập (anon)** không gọi được hàm nào và không vào được schema nào của ứng dụng.
- Lệnh `revoke … from authenticated` ở các migration cũ **không có tác dụng** vì PUBLIC vẫn được gọi; nay tác vụ định kỳ (nhắc thuốc, mở hộp thời gian, tạo danh mục mặc định) chỉ lịch hệ thống gọi được.
- **Hàm tạo mới sau 0015 mặc định không ai gọi được** — migration sau phải `grant execute … to authenticated` rõ ràng.
- Kiểm thử lint chạy mỗi lần CI: mọi bảng bật RLS, anon không có quyền gì, mọi hàm SECURITY DEFINER cố định `search_path`, không đọc được cột mã hóa.

## Liên kết tài khoản ↔ hồ sơ (migration 0018)

Vá: người có quyền sửa hồ sơ tự gán `persons.user_id` = mình để thành "chính chủ" và đọc thông tin chi tiết riêng tư
của người khác. Nay trigger `people.guard_user_link` chỉ cho **quản trị viên đăng nhập 2 lớp** liên kết / đổi liên kết
(với tài khoản trong gia đình); mỗi người chỉ tự tạo hồ sơ của chính mình hoặc tự gỡ liên kết của mình. Ghi nhật ký
`link_account`, báo cho người được liên kết. Giao diện: Hồ sơ thành viên → Thông tin chung → **Tài khoản đăng nhập**.
