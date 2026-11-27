# Giai đoạn 6 — Hoàn thiện: báo cáo & cổng duyệt cuối

## Đã làm

| Hạng mục | Chi tiết |
| --- | --- |
| **Tìm kiếm toàn hệ thống** (`/tim-kiem`, 🔍 trên thanh bên và thanh trên điện thoại) | Tìm trong hồ sơ, giao dịch, hóa đơn, mua sắm, album, hành trình của bé, lịch, công việc, sức khỏe, giấy tờ, nhà cửa, công thức, ghi chú, inbox; **gõ không dấu** vẫn ra; tô sáng chỗ khớp; theo đúng quyền của người tìm |
| **Phân quyền chỉnh tay** (`/phan-quyen`) | Bảng vai trò × module × hành động. Chỉ chủ hệ thống (2 lớp) bật/tắt; quản trị khác chỉ xem. Giới hạn cứng chống cấp nhầm; mọi thay đổi ghi nhật ký và báo quản trị. **Không có quyền nào tự cấp** |
| **Tình trạng hệ thống** (`/tinh-trang`) | Một trang kiểm tra: sao lưu đã khôi phục thử, dung lượng database / tệp so với gói Free, khóa mã hóa, việc tự động, thông báo đẩy, 2 lớp của quản trị, quản trị dự phòng, nhật ký toàn vẹn, chi phí AI |
| Thanh điều hướng | 5 nhóm: Hằng ngày · Tiền bạc · Gia đình · Kỷ niệm · Hệ thống (máy tính và trang Menu điện thoại) |
| Tốc độ | Mỗi trang chỉ tải khi mở (chia nhỏ mã) — điện thoại mở ứng dụng nhanh hơn |
| Tài liệu | Hướng dẫn sử dụng cho cả nhà; SETUP có lối tắt cài mới đủ 6 giai đoạn |
| **Nhập sao kê ngân hàng** (Tài chính → tab “Nhập sao kê”) | Đọc tệp CSV ngay trên máy, **tự nhận cột** của các mẫu phổ biến (ghi nợ / ghi có, hoặc một cột số tiền có dấu; tên cột tiếng Việt hoặc tiếng Anh), chọn tay được nếu ngân hàng đặt tên lạ; xem trước tổng vào / ra; bỏ dòng tổng và số dư; **nhập lại không bị trùng** (theo số tham chiếu, hoặc mã băm của dòng); tự gợi ý danh mục theo các lần ghi trước (so khớp không dấu: “PHO BO” → Ăn uống); lịch sử các lần nhập. Không kết nối ngân hàng, không hỏi mật khẩu / PIN / OTP |

## 18 module — trạng thái cuối

| # | Module | Giai đoạn | Đường dẫn |
| --- | --- | --- | --- |
| 01 | Hồ sơ thành viên | 1 | `/thanh-vien` |
| 02 | Tài chính gia đình | 2 | `/tai-chinh` |
| 03 | Hóa đơn sinh hoạt | 2 | `/hoa-don` |
| 04 | Album và kỷ niệm | 3 | `/album` |
| 05 | Hành trình của bé | 3 | `/hanh-trinh-cua-be` |
| 06 | Sức khỏe gia đình | 4 | `/suc-khoe` |
| 07 | Lịch và kế hoạch | 4 | `/lich` |
| 08 | Nhà cửa và tài sản | 4 | `/nha-cua` |
| 09 | Family Inbox | 5 | `/hop-thu` |
| 10 | Trung tâm thông báo | 1–2 | `/thong-bao` |
| 11 | Giấy tờ và tài liệu | 4 | `/giay-to` |
| 12 | Family Vault | 4 | `/kho-bao-mat` |
| 13 | Công việc gia đình | 4 | `/cong-viec` |
| 14 | Danh sách mua sắm | 2 | `/mua-sam` |
| 15 | Thực đơn và sổ tay | 4 | `/so-tay` |
| 16 | Cây gia đình nội ngoại | 3 | `/cay-gia-dinh` |
| 17 | Hộp thời gian | 3 | `/hop-thoi-gian` |
| 18 | Trợ lý AI | 5 | `/tro-ly` |

## Kiểm thử tổng (chạy lại toàn bộ ở cuối)

| Bộ | Kết quả |
| --- | --- |
| Database + phân quyền (Postgres thật, 12 migration) | **349/349 đạt** |
| Đơn vị giao diện | **52/52** (tuổi & âm lịch, mã khôi phục, ZIP, tiền tệ, EXIF, mã hóa Family Vault, phân loại Inbox, đọc sao kê) |
| Bộ chuyển nhà cung cấp AI | **6/6** |
| Diễn tập sao lưu → khôi phục | Đạt — **71 bảng** khớp số dòng, chuỗi băm nhật ký toàn vẹn |
| Chạy thử trong Chrome | Mọi trang của 6 giai đoạn × máy tính + điện thoại, 100+ kiểm tra thao tác: không lỗi |

**Cần chạy trên GitHub khi đẩy mã** (máy làm việc của Claude không có mạng để cài thư viện): `npm run typecheck`, `npm test`, `npm run build` — workflow **Kiểm thử** tự chạy.

## Chi phí vận hành

| Hạng mục | Chi phí |
| --- | --- |
| Supabase Free · Cloudflare Pages · GitHub · Web Push · nhận dạng giọng nói của trình duyệt | **0 đồng** |
| Trợ lý AI | **0 đồng khi tắt (mặc định)**. Bật thì không vượt ngân sách tháng chủ hệ thống tự đặt, mỗi lần đều xác nhận |
| Khi kho tệp vượt 1 GB | Chỉ khi bạn đồng ý — xem phương án ở [GIAI-DOAN-3.md](GIAI-DOAN-3.md#dung-luong) |

## Việc còn lại có chủ đích (cần quyết định / dữ liệu của bạn)

| Việc | Cần gì |
| --- | --- |
| Tên miền riêng + email nhắc việc / nhận email vào Inbox | Bạn mua tên miền khi hệ thống ổn định |
| Kho tệp lớn 200 GB → 1 TB+ | Bạn chọn Supabase Pro hoặc R2 / B2 và đồng ý chi phí |
| Liên kết ngân hàng tự động | Khi có kênh chỉ-đọc an toàn, miễn phí cho ngân hàng Việt Nam |
| Nhận diện khuôn mặt trong Album | Bạn yêu cầu riêng (dữ liệu sinh trắc + tốn phí AI) |

## Danh sách kiểm tra cổng cuối {#danh-sach-kiem-tra-cong}

- [ ] Hoàn tất cổng Giai đoạn 1 → 5 (mỗi tệp `GIAI-DOAN-*.md`)
- [ ] SETUP bước 19; **Tình trạng hệ thống** toàn ● xanh (hoặc đã hiểu từng ▲)
- [ ] Tìm “may lanh”, “pho” (không dấu) → ra đúng mục; tài khoản Con không tìm ra tài chính / giấy tờ
- [ ] Phân quyền: thử cấp “Album – Xem” cho Khách → tài khoản khách thấy album → bỏ lại → không thấy; Nhật ký có 2 dòng grant / revoke
- [ ] Chỉ định một **quản trị viên dự phòng** (Tài khoản & vai trò) — người này phải bật 2 lớp
- [ ] Cất ở cùng một chỗ an toàn: khóa sao lưu `age`, `column_key`, 10 mã khôi phục 2 lớp, mã khôi phục Family Vault (mỗi người)
- [ ] Tải sao kê tháng trước của ngân hàng bạn dạng CSV → Tài chính → Nhập sao kê → kiểm tra cột tự nhận đúng → Nhập → nhập lại lần 2 báo “trùng”, không sinh giao dịch mới
- [ ] Sao lưu `manual` xanh + tải một bản `.age` về máy, giải mã thử được
