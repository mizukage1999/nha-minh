# Giai đoạn 1 — Nền tảng: báo cáo & cổng duyệt

## Đã làm (chạy thật, không giả lập)

| Hạng mục | Kết quả |
| --- | --- |
| Kiến trúc module | Module Registry đủ 18 module; module chưa làm bị ẩn hoàn toàn |
| Tài khoản & phân quyền | 6 vai trò, quyền theo module × hành động, RLS mọi bảng, quyền quản trị cần 2 lớp |
| Khởi tạo an toàn | Chỉ email chủ hệ thống khai báo lúc cài mới khởi tạo được; một lần duy nhất |
| Mời thành viên | Edge Function gửi thư mời; người nhận đặt mật khẩu + tự chấp nhận |
| Xác thực 2 lớp | Bật/nhập mã TOTP, 10 mã khôi phục, dùng mã khôi phục khi mất điện thoại |
| Quản trị dự phòng & bàn giao | Khôi phục khẩn cấp (48 giờ), bàn giao chủ hệ thống (72 giờ) |
| Module 01 – Hồ sơ thành viên | Thông tin cơ bản + thông tin cá nhân riêng tư, ảnh đại diện (giữ bản gốc), tuổi/tháng/ngày tuổi, quan hệ, sinh nhật tự tạo, ngày giỗ/kỷ niệm âm lịch, trường tùy chỉnh, lịch sử sửa + khôi phục, bảo vệ lâu dài, phân quyền từng hồ sơ |
| Kho tệp | Bucket riêng tư, SHA-256 chống trùng, hạn mức dung lượng, URL tạm |
| Nhật ký hoạt động | Chuỗi băm chống sửa, bộ lọc theo người/hành động/ngày, nút kiểm tra toàn vẹn |
| Thùng rác | 90 ngày (đổi được), khôi phục theo nhóm, xóa vĩnh viễn có xác nhận, tự dọn hằng đêm |
| Thông báo | Trong ứng dụng: nhắc sinh nhật/giỗ, cảnh báo bảo mật, sao lưu lỗi |
| Sao lưu | Hằng đêm, mã hóa, kho riêng, **khôi phục thử tự động**, xoay vòng 30 ngày + 12 tháng |
| Xuất dữ liệu | ZIP (JSON + tệp gốc) ngay trên trình duyệt |
| PWA | Cài lên màn hình chính, mở khung ứng dụng khi mất mạng, giao diện riêng điện thoại/máy tính |
| Bảo mật trình duyệt | CSP, HSTS, tự khóa khi không dùng |

## Kiểm thử đã chạy

| Bộ | Kết quả |
| --- | --- |
| Database + phân quyền (Postgres thật) | **129/129 đạt** — `scripts/db-test.sh` |
| Diễn tập sao lưu → khôi phục | Đạt — số dòng 25 bảng khớp, chuỗi băm nhật ký toàn vẹn |
| Xoay vòng bản sao lưu | Đạt |
| Đơn vị giao diện (tuổi, ngày, mã khôi phục, ZIP) | 20/20 đạt |
| Chạy thử giao diện 11 trang × 2 cỡ màn hình | Không lỗi |

Quá trình kiểm thử đã phát hiện và sửa: 2 lỗi phân quyền (so sánh với NULL cho phép người ngoài lọt qua), lỗi tính tuổi với ngày 31, lỗi chuyển đổi âm lịch.

**Cần chạy thêm trên GitHub** (máy làm việc của Claude không có mạng để cài thư viện): `npm run typecheck`, `npm test`, `npm run build` — workflow **Kiểm thử** tự chạy khi đẩy mã.

## Chưa làm ở Giai đoạn 1 — và lý do

| Việc | Lý do | Làm ở |
| --- | --- | --- |
| Hàng đợi ghi khi mất mạng | Cần nhất cho nhập chi tiêu nhanh; làm cùng module Tài chính để kiểm thử đúng tình huống | Giai đoạn 2 |
| Thông báo đẩy (Push) & email nhắc việc | Kênh ngoài của Notification Hub; lõi trong ứng dụng đã có | Giai đoạn 2 |
| Kho ảnh/video lớn (> 1 GB), Album | Gói miễn phí chỉ 1 GB; phương án lưu bản gốc miễn phí sẽ chốt trước Giai đoạn 3 | Giai đoạn 3 |
| Cây gia đình dạng sơ đồ | Dữ liệu quan hệ đã có; phần vẽ cây thuộc Module 16 | Giai đoạn 3 |
| Family Vault, Giấy tờ, Sức khỏe | Theo lộ trình | Giai đoạn 4 |
| OCR, giọng nói, AI | AI tắt theo quyết định 0 đồng | Giai đoạn 5 |

## Danh sách kiểm tra cổng {#danh-sach-kiem-tra-cong}

Bạn tự làm trên hệ thống thật, đánh dấu từng mục:

- [ ] Workflow **Kiểm thử** trên GitHub xanh (database + giao diện)
- [ ] Đăng nhập, khởi tạo gia đình, bật 2 lớp, lưu 10 mã khôi phục
- [ ] Cài ứng dụng lên điện thoại; mở lại khi tắt mạng thấy khung ứng dụng
- [ ] Thêm 3–5 hồ sơ (có ảnh, ngày sinh, một ngày giỗ âm lịch); kiểm tra ngày âm hiển thị đúng
- [ ] Sửa một hồ sơ rồi khôi phục phiên bản cũ
- [ ] Xóa một hồ sơ → thấy trong Thùng rác → khôi phục → quan hệ & ngày giỗ trở lại
- [ ] Mời một người (vai trò Người lớn): họ nhận thư, đặt mật khẩu, tham gia được
- [ ] Đăng nhập bằng tài khoản Người lớn: **không thấy** thông tin cá nhân riêng tư của bạn, không thấy trang Cài đặt
- [ ] Đăng nhập một lần trên thiết bị khác → nhận cảnh báo “thiết bị mới” → đăng xuất từ xa thiết bị đó
- [ ] Đăng xuất, đăng nhập lại, chọn “Dùng mã khôi phục” với một mã → bật lại 2 lớp
- [ ] Sao lưu `manual` chạy xanh; trang Sao lưu hiện “Đã khôi phục thử ✓”
- [ ] Tải một bản `.age`, giải mã bằng khóa của bạn, mở được `manifest.json`
- [ ] Xuất ZIP từ trang Sao lưu, mở được trên máy
- [ ] Nhật ký → Kiểm tra toàn vẹn: báo toàn vẹn

Khi xong, báo Claude: **“Duyệt cổng Giai đoạn 1”** để bắt đầu Giai đoạn 2 (Tài chính & sinh hoạt).
