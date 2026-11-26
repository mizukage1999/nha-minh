# Giai đoạn 2 — Tài chính & sinh hoạt: báo cáo & cổng duyệt

Vẫn là **ứng dụng web** (PWA): mở bằng trình duyệt, cài lên màn hình chính điện thoại. Vẫn **0 đồng**: chỉ dùng gói Free của Supabase, Cloudflare Pages, GitHub; thông báo đẩy dùng Web Push chuẩn của trình duyệt (miễn phí, không qua dịch vụ trả phí).

## Đã làm (chạy thật, không giả lập)

### Module 02 — Tài chính gia đình (`/tai-chinh`)

| Chức năng | Chi tiết |
| --- | --- |
| Ghi thu chi nhanh | Nút **+ Ghi thu chi** (điện thoại: nút tròn góc dưới). Gõ tắt số tiền: `45k`, `1tr2`, `1,5 triệu`, `45000` → hiện ngay `45.000 đ`. Chọn Chi / Thu / Chuyển giữa 2 tài khoản |
| Gợi ý danh mục | Theo những lần ghi trước của gia đình (gõ “phở” → Ăn uống lên đầu). **Không dùng AI, không tốn phí** |
| Ghi khi mất mạng | Mất mạng vẫn bấm Ghi được: giao dịch nằm chờ trên máy, có mạng tự gửi; gửi lại nhiều lần cũng **không bị ghi trùng** |
| Đính kèm | Ảnh hóa đơn/biên lai: giữ **bản gốc** + bản xem nhanh 1600px |
| Tài khoản | Tiền mặt, ngân hàng, ví điện tử, thẻ tín dụng, tiết kiệm; số dư tính từ giao dịch |
| Danh mục | Bộ mặc định tiếng Việt (Ăn uống, Đi chợ, Cho bé, Điện nước, Học phí, Hiếu hỉ…), thêm/sửa/ẩn được |
| Tổng quan tháng | Thu – Chi – Còn lại, chi theo danh mục, số dư từng tài khoản, ngân sách, giao dịch gần đây |
| Báo cáo | Theo ngày / tuần / tháng / năm; biểu đồ thu–chi; so sánh từng danh mục với trung bình 3 tháng trước, **cảnh báo ⚠ khi tăng > 30% và ≥ 200.000 đ**; xuất CSV (mở bằng Excel) |
| Ngân sách | Theo danh mục hoặc tổng tháng; thanh tiến độ, báo “Vượt x%” |
| Khoản định kỳ | Tiền nhà, học phí, trả góp…: đến hạn thì **nhắc và chờ bạn bấm Ghi / Bỏ qua** — hệ thống không tự ghi tiền |
| Tiết kiệm, nợ, tài sản | Mục tiêu tiết kiệm + các lần góp; cho vay/đi vay + các lần trả (tự ghi giao dịch nếu chọn tài khoản); tài sản; **tài sản ròng** |
| Riêng tư | Mỗi tài khoản/giao dịch chọn: Riêng tôi · Quản trị · Cả nhà. Khoản riêng tư quản trị cũng không thấy |
| Lịch sử & thùng rác | Sửa có lịch sử phiên bản; xóa vào Thùng rác, khôi phục được (xóa tài khoản → giao dịch đi kèm vào thùng rác cùng nhóm) |
| Liên kết ngân hàng | **Chưa kết nối.** Database đã có chỗ dành cho liên kết **chỉ đọc**; không lưu mật khẩu, PIN, OTP; không có chức năng chuyển tiền |

### Module 03 — Hóa đơn sinh hoạt (`/hoa-don`)

| Chức năng | Chi tiết |
| --- | --- |
| Khoản hóa đơn | Điện, nước, internet, gas, điện thoại, truyền hình…: nhà cung cấp, mã khách hàng, hạn trả hằng tháng |
| Từng kỳ | Số tiền, chỉ số (kWh, m³), ảnh hóa đơn gốc; mỗi tháng một kỳ (chặn nhập trùng) |
| Đánh dấu đã trả | Chọn tài khoản trả → **tự ghi một khoản chi** vào Tài chính (cùng lúc, không lệch số) |
| Nhắc hạn | Trước hạn (mặc định 3 ngày, đổi được 0–30), đúng hạn, quá hạn 1 ngày và 7 ngày — trong ứng dụng và đẩy lên điện thoại |
| So sánh | Biểu đồ 3/6/12 tháng; mỗi kỳ so với kỳ trước; **cảnh báo khi tăng bất thường** so với trung bình 3 kỳ |

### Module 04 — Mua sắm (`/mua-sam`)

| Chức năng | Chi tiết |
| --- | --- |
| Danh sách | Nhiều danh sách (Đi chợ, Đồ cho bé…), chia sẻ cả nhà hoặc riêng |
| Thêm nhanh | Gõ một dòng: `Tã Bobby 2 bịch 600k` → tên, số lượng, đơn vị, giá tự tách |
| Đã mua | Chọn nhiều món → nhập giá thực tế → **ghi một khoản chi** vào Tài chính (tùy chọn) |
| Lịch sử giá | Mỗi món xem giá các lần mua trước, rẻ nhất / đắt nhất |
| Trẻ em | Dùng được Mua sắm (thêm món, đánh dấu), **không thấy** Tài chính và Hóa đơn |

### Notification Hub — thông báo đẩy (`/thong-bao`)

| Chức năng | Chi tiết |
| --- | --- |
| Bật trên từng thiết bị | Điện thoại / máy tính; tắt được từng thiết bị |
| Chọn loại | Sinh nhật/giỗ/kỷ niệm, hóa đơn, khoản định kỳ, bảo mật, sao lưu lỗi, xóa hàng loạt |
| Giờ yên lặng | Mặc định 22:00–06:30, đổi được: thông báo trong giờ này chờ tới sáng mới đẩy (vẫn hiện ngay trong ứng dụng) |
| Gửi | Database xếp hàng → mỗi 5 phút Edge Function `send-push` gửi; thiết bị hết hạn tự gỡ; lưu lịch sử gửi |

### Tổng quan (`/`)

Thêm khối: Chi tháng này, Hóa đơn chưa trả, Cần mua.

## Kiểm thử đã chạy

| Bộ | Kết quả |
| --- | --- |
| Database + phân quyền (Postgres thật) | **179/179 đạt** (129 cũ + 50 mới) — gồm: trẻ em/khách không xem được tài chính, người lớn không xem được khoản riêng tư của người khác, quản trị chưa bật 2 lớp bị chặn, ghi trùng `client_op_id` bị chặn, trả hóa đơn tạo đúng 1 giao dịch, định kỳ không tự ghi tiền, giờ yên lặng |
| Diễn tập sao lưu → khôi phục | Đạt — số dòng **44 bảng** khớp (thêm finance, bills, shopping), chuỗi băm nhật ký toàn vẹn |
| Đơn vị giao diện | 29/29 đạt (thêm đọc số tiền gõ tắt) |
| Chạy thử giao diện trong Chrome | 18 kiểm tra × 2 cỡ màn hình (máy tính, điện thoại) + 11 trang cũ: **không lỗi** |

Lỗi tìm ra và đã sửa trong Giai đoạn 2: hàm trả nợ thiếu giá trị mặc định ngày trả; biểu đồ hóa đơn chừa cột “thu” trống; khoảng cách thẻ trong lưới.

**Cần chạy thêm trên GitHub** (máy làm việc của Claude không có mạng để cài thư viện): `npm run typecheck`, `npm test`, `npm run build` — workflow **Kiểm thử** tự chạy khi đẩy mã.

## Chưa làm ở Giai đoạn 2 — và lý do

| Việc | Lý do | Làm ở |
| --- | --- | --- |
| Email nhắc việc | Gửi email ổn định cần tên miền riêng đã xác minh (tốn phí); hiện dùng thông báo trong ứng dụng + đẩy lên điện thoại | Khi bạn có tên miền |
| Nhập sao kê ngân hàng từ CSV/Excel | Mỗi ngân hàng một mẫu; cần mẫu sao kê thật của bạn để làm đúng. Database đã có `external_id` chống nhập trùng | Giai đoạn 3 (gửi Claude 1 tệp mẫu đã che số) |
| Liên kết ngân hàng tự động | Chưa có kênh chỉ-đọc miễn phí, an toàn cho ngân hàng Việt Nam | Khi có, và chỉ khi bạn đồng ý |
| Đọc hóa đơn bằng ảnh (OCR), nhập bằng giọng nói | Thuộc nhóm AI, tắt theo quyết định 0 đồng | Giai đoạn 5 |

## Danh sách kiểm tra cổng {#danh-sach-kiem-tra-cong}

Làm xong [SETUP.md bước 11](SETUP.md#bước-11--giai-đoạn-2-tài-chính-hóa-đơn-mua-sắm-thông-báo-đẩy), rồi tự kiểm tra trên hệ thống thật:

- [ ] Workflow **Kiểm thử** trên GitHub xanh
- [ ] Workflow **Nâng cấp database** xanh (đã sao lưu + khôi phục thử trước khi áp)
- [ ] Menu có Tài chính, Hóa đơn, Mua sắm; Tài chính có sẵn danh mục tiếng Việt
- [ ] Tạo 2 tài khoản (Tiền mặt, một ngân hàng), số dư đầu kỳ đúng
- [ ] Ghi 5 khoản chi bằng gõ tắt (`45k`, `1tr2`…), 1 khoản thu, 1 lần chuyển khoản → số dư đúng
- [ ] Bật chế độ máy bay → ghi 1 khoản → tắt chế độ máy bay → khoản đó lên, **không bị trùng**
- [ ] Ghi 1 khoản có ảnh hóa đơn → tải được ảnh gốc
- [ ] Đặt ngân sách Ăn uống thấp → thấy cảnh báo “Vượt”
- [ ] Tạo khoản định kỳ hạn hôm nay → sáng hôm sau thấy nhắc → bấm Ghi
- [ ] Thêm hóa đơn điện, nhập 1 kỳ → bấm Đã trả → thấy khoản chi tương ứng trong Tài chính
- [ ] Mua sắm: thêm nhanh `Sữa 2 hộp 90k` → đánh dấu đã mua → khoản chi xuất hiện
- [ ] Xóa 1 tài khoản → Thùng rác → khôi phục → giao dịch của tài khoản trở lại
- [ ] Đăng nhập tài khoản **Trẻ em**: không thấy Tài chính/Hóa đơn, dùng được Mua sắm
- [ ] Đăng nhập tài khoản **Người lớn** khác: không thấy khoản bạn để “Riêng tôi”
- [ ] Bật thông báo đẩy trên điện thoại → nhận được nhắc hóa đơn (hoặc sinh nhật) trên màn hình khóa
- [ ] Báo cáo → Xuất CSV → mở được bằng Excel, tiếng Việt không lỗi font
- [ ] Sao lưu `manual` xanh; trang Sao lưu hiện “Đã khôi phục thử ✓”

Khi xong, báo Claude: **“Duyệt cổng Giai đoạn 2”** để bắt đầu Giai đoạn 3.
