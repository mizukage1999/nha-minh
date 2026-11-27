# Giai đoạn 3 — Kỷ niệm: báo cáo & cổng duyệt

Vẫn là ứng dụng web (PWA), vẫn 0 đồng.

## Đã làm (chạy thật, không giả lập)

### Module 04 — Album và kỷ niệm (`/album`)

| Chức năng | Chi tiết |
| --- | --- |
| Tải ảnh & video | Chọn nhiều tệp một lúc, có thanh tiến độ; tệp lỗi được liệt kê, không làm hỏng cả lượt |
| Giữ bản gốc | Bản gốc lưu nguyên vẹn, **tải về được** (nút “Tải bản gốc”). Thiết bị tự tạo bản xem 1600px + ô lưới 400px (WebP) để duyệt nhanh |
| Ngày chụp | Đọc từ EXIF của ảnh JPEG; không có thì lấy ngày của tệp |
| Video | MP4 / MOV / WebM; tự chụp ảnh bìa và đo thời lượng; phát ngay trong ứng dụng |
| Duyệt | Lưới theo tháng, “Xem thêm”, xem từng ảnh bằng phím ← → hoặc nút, Yêu thích |
| Album | Theo dịp (thôi nôi, Tết, du lịch); ảnh bìa tự chọn; xóa album → ảnh vào thùng rác cùng nhóm, khôi phục cùng nhau |
| Gắn tên | Ai có trong ảnh (từ Hồ sơ thành viên); ảnh có gắn tên bé tự hiện trong Hành trình của bé |
| Ngày này năm xưa | Ảnh/video cùng ngày ở các năm trước — trong Album và trên Tổng quan |
| Riêng tư | Mỗi ảnh/album: Cả nhà · Quản trị · Chỉ mình tôi |

### Module 05 — Hành trình của bé (`/hanh-trinh-cua-be`)

| Chức năng | Chi tiết |
| --- | --- |
| Chọn bé | Mặc định trẻ dưới 18 tuổi trong Hồ sơ; xem được mọi người |
| Dòng thời gian | Gộp cột mốc, nhật ký, số đo và ảnh có gắn tên bé; mỗi mục hiện “bé được mấy tháng mấy ngày tuổi” |
| Cột mốc | 12 loại có sẵn (biết cười, lẫy, ngồi, bò, bước đi, nói, mọc răng, ăn dặm, đi học…) + tự đặt; gắn một ảnh trong album |
| Nhật ký | Viết hằng ngày, chọn tâm trạng |
| Tăng trưởng | Cân nặng, chiều cao, vòng đầu; bảng + biểu đồ. **Không so chuẩn, không đánh giá, không chẩn đoán** — ghi rõ trên giao diện |

### Module 16 — Cây gia đình (`/cay-gia-dinh`)

Vẽ tự động từ Hồ sơ thành viên + quan hệ đã nhập ở Giai đoạn 1: xếp theo thế hệ, vợ chồng đứng cạnh nhau, con nối từ giữa cha mẹ; lọc **bên nội / bên ngoại**; phóng to – thu nhỏ; người đã mất viền nét đứt; bấm vào một người để mở hồ sơ. Người chưa có quan hệ được liệt kê riêng. Database **chặn vòng lặp** (con cháu không thể thành tổ tiên).

### Module 17 — Hộp thời gian (`/hop-thoi-gian`)

| Chức năng | Chi tiết |
| --- | --- |
| Tạo hộp | Tên, ngày mở (phải ở tương lai), gửi cho ai, cả nhà hay chỉ vài người |
| Viết | Thư chữ, **ghi âm bằng micro**, ảnh/video. Trước khi niêm phong mỗi người chỉ thấy thư của mình |
| Niêm phong | Chỉ người tạo; gõ “NIEM PHONG” để xác nhận. Sau đó **không ai đọc được** — kể cả người tạo và quản trị — database từ chối, không chỉ ẩn trên giao diện |
| Mở | Tới ngày: cả người nhận được báo (trong ứng dụng + đẩy lên điện thoại), đọc mọi thư, nghe ghi âm |

## Kiểm thử đã chạy

| Bộ | Kết quả |
| --- | --- |
| Database + phân quyền | **230/230 đạt** (51 mới): con xem được ảnh chung nhưng không tải lên, khách không thấy gì, ảnh riêng tư quản trị không thấy, không thay đè tệp gốc, xóa/khôi phục album cùng nhóm, ngày này năm xưa, dòng thời gian tôn trọng quyền riêng tư, chặn vòng lặp cây, niêm phong khóa cả thư lẫn tệp ghi âm (kể cả người tải lên), tới ngày mở người nhận đọc được, báo một lần |
| Diễn tập sao lưu → khôi phục | Đạt — **54 bảng** khớp |
| Đơn vị giao diện | 33/33 (thêm đọc ngày chụp EXIF) |
| Chạy thử trong Chrome | 16 kiểm tra × 2 cỡ màn hình + toàn bộ trang Giai đoạn 1–2: không lỗi |

## Dung lượng {#dung-luong}

Gói Supabase Free: **1 GB tệp**, mỗi tệp tối đa **50 MB**. Ứng dụng đặt hạn mức 900 MB và báo khi đầy — **không tự nâng cấp gói trả phí**.

Khi cần chứa 200 GB → 1 TB+ (đúng yêu cầu ban đầu), có 2 hướng, chỉ làm khi bạn đồng ý:

| Hướng | Chi phí tham khảo | Ghi chú |
| --- | --- | --- |
| Supabase Pro | 25 USD/tháng, gồm 100 GB tệp, thêm 0,021 USD/GB (1 TB ≈ 25 + 19 = 44 USD/tháng) | Không đổi mã, chỉ nâng gói; có sao lưu hằng ngày của Supabase |
| Kho tệp riêng (Cloudflare R2 / Backblaze B2) | R2: 10 GB miễn phí rồi 0,015 USD/GB, tải xuống miễn phí. B2: 10 GB miễn phí rồi 6,95 USD/TB, tải xuống miễn phí tới 3 lần dung lượng lưu (1 TB ≈ 7 USD/tháng) | Rẻ hơn nhiều khi lớn; cần thêm một bộ chuyển kho tệp (cột `bucket` trong `core.files` đã chừa sẵn) |

Giá tra cứu tháng 11/2026 trên trang Supabase, Cloudflare, Backblaze; có thể thay đổi — kiểm tra lại trước khi quyết.

## Chưa làm ở Giai đoạn 3 — và lý do

| Việc | Lý do |
| --- | --- |
| Nén video trên máy | Trình duyệt chưa có cách nén video nhanh, ổn định trên mọi điện thoại; hiện giữ bản gốc ≤ 50 MB |
| Nhận diện khuôn mặt tự gắn tên | Cần AI (tốn phí) và là dữ liệu sinh trắc nhạy cảm — để Giai đoạn 5, chỉ khi bạn bật |
| Nhập sao kê ngân hàng | Vẫn chờ tệp sao kê mẫu đã che số của bạn |

## Danh sách kiểm tra cổng {#danh-sach-kiem-tra-cong}

- [ ] Làm xong SETUP bước 13; workflow Kiểm thử và Nâng cấp database xanh
- [ ] Tải 10 ảnh từ điện thoại (có ảnh HEIC của iPhone) + 1 video ngắn → hiện trong lưới, đúng tháng chụp
- [ ] Mở một ảnh → “Tải bản gốc” → tệp tải về đúng dung lượng gốc
- [ ] Tạo album “Thôi nôi”, chuyển ảnh vào; gắn tên bé trong 2 ảnh
- [ ] Hành trình của bé: thêm 1 cột mốc kèm ảnh, 1 nhật ký, 2 lần cân đo → thấy trên dòng thời gian và biểu đồ
- [ ] Cây gia đình: nhập đủ ông bà – bố mẹ – con trong Hồ sơ → cây vẽ đúng thế hệ; lọc bên nội / ngoại
- [ ] Hộp thời gian: tạo hộp mở sau 1–2 ngày, viết thư + ghi âm, nhờ một người lớn viết thêm → niêm phong → không ai đọc được → tới ngày nhận thông báo, đọc được cả hai thư
- [ ] Đăng nhập tài khoản Trẻ em: xem album chung, không thấy nút tải ảnh, không thấy ảnh “Chỉ mình tôi” của bạn
- [ ] Xóa album → Thùng rác → khôi phục → ảnh trở lại
- [ ] Sao lưu `manual` xanh, trang Sao lưu hiện “Đã khôi phục thử ✓”
