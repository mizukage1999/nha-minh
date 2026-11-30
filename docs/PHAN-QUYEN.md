# Ma trận phân quyền — Nhà Mình

Tài liệu này mô tả **ai được xem / làm gì** trong ứng dụng. Mọi quy tắc dưới đây được kiểm tra **ở database (Supabase RLS + hàm kiểm tra quyền phía máy chủ)**; giao diện chỉ ẩn những gì database đã chặn, không có quy tắc nào "chỉ ẩn nút".

## 1. Ba lớp quyết định một người có thấy một dòng dữ liệu hay không

Một người đọc được một bản ghi khi **đủ cả 3 điều kiện**:

1. **Quyền module** — vai trò (hoặc quyền riêng của từng thành viên) cho phép module đó.
2. **Mức hiển thị của bản ghi** — do người tạo chọn:

| Mức | Ai thấy | Ghi chú |
|---|---|---|
| **Chỉ mình tôi** | Chỉ người tạo | Quản trị viên cũng **không** đọc được |
| **Quản trị viên** | Người tạo + quản trị viên đang đăng nhập 2 lớp | |
| **Người lớn** *(mới)* | Người tạo + mọi người lớn có quyền module | Trẻ em và khách **không** thấy |
| **Cả nhà** | Người tạo + mọi thành viên có quyền module, **kể cả trẻ em** | Dùng cho nội dung cha mẹ muốn con thấy |

3. **Chia sẻ riêng** *(mới)* — chủ bản ghi có thể chia sẻ cho **từng người** (có thể đặt hạn) và **thu hồi** bất cứ lúc nào. Không thể chia sẻ dữ liệu thuộc module bị khóa cho trẻ em.

Tệp đính kèm (ảnh hóa đơn, ảnh khám bệnh, scan giấy tờ…) **đi theo bản ghi chứa nó**: không đọc được bản ghi thì không đọc được tệp, kể cả khi gọi API trực tiếp.

## 2. Vai trò

| Vai trò | Mô tả |
|---|---|
| **Chủ hệ thống** | Một người. Toàn quyền quản trị khi đăng nhập 2 lớp. Đổi phân quyền vai trò. |
| **Quản trị viên** | Quản trị (mời, đổi vai trò, cấp quyền riêng) khi đăng nhập 2 lớp. |
| **Quản trị dự phòng** | Như người lớn + gửi yêu cầu khôi phục khẩn cấp. |
| **Người lớn** | Dùng các module gia đình; tài chính mặc định ở mức "tổng quan + thêm giao dịch". |
| **Trẻ em** | Giao diện riêng, chỉ module an toàn. Một số module **khóa cứng** (không ai cấp được). |
| **Khách** | Không có gì, trừ nội dung được chia sẻ riêng. |

Quản trị viên **không** tự động đọc được dữ liệu "Chỉ mình tôi" của người khác và **không** mở được Family Vault của bất kỳ ai.

## 3. Ma trận theo module (mặc định)

Ký hiệu: **Đủ** = xem · thêm · sửa · xóa · tải · chia sẻ  ·  **Xem** = chỉ xem bản ghi mình được phép thấy  ·  **🔒** = khóa cứng, không cấp được  ·  **—** = không có (quản trị có thể cấp)

| # | Module | Quản trị (2 lớp) | Người lớn | Trẻ em | Khách |
|---|---|---|---|---|---|
| 1 | Hồ sơ thành viên | Đủ | Đủ | Xem tên, ảnh, ngày sinh; **thông tin chi tiết chỉ của chính mình** | — |
| 2 | **Tài chính** | Đủ | **Tổng quan · Xem chi tiết · Thêm giao dịch** (sửa/xóa: dòng của mình; Quản lý: cấp riêng) | 🔒 | 🔒 |
| 3 | Hóa đơn sinh hoạt | Đủ | Đủ | 🔒 | 🔒 |
| 4 | Album & kỷ niệm | Đủ | Đủ | Xem ảnh "Cả nhà" | — |
| 5 | Hành trình của bé | Đủ | Đủ | — (cấp được: chỉ xem cột mốc "Cả nhà") | — |
| 6 | Sức khỏe | Đủ* | Đủ* | 🔒 | 🔒 |
| 7 | Lịch | Đủ | Đủ | Xem | — |
| 8 | Nhà cửa & tài sản | Đủ | Đủ | — | — |
| 9 | Family Inbox | Đủ | Đủ | Ghi nhanh + xem của mình | — |
| 10 | Thông báo | Của mình | Của mình | Của mình | Của mình |
| 11 | **Giấy tờ** | Đủ* + **xác thực lại** | Đủ* + **xác thực lại** | 🔒 | 🔒 |
| 12 | **Family Vault** | Kho của mình | Kho của mình | 🔒 | 🔒 |
| 13 | Công việc | Đủ | Đủ | Xem · thêm việc của mình · đánh dấu xong việc được giao | — |
| 14 | Mua sắm | Đủ | Đủ | Xem · đánh dấu đã mua | — |
| 15 | Thực đơn & sổ tay | Đủ | Đủ | Xem thực đơn, công thức chung | — |
| 16 | Cây gia đình | Đủ | Đủ | Xem | — |
| 17 | Hộp thời gian | Hộp gửi tới mình | Đủ | Xem · viết thư | — |
| 18 | Trợ lý AI | Đủ | Xem · hỏi | 🔒 | 🔒 |

\* Sức khỏe và giấy tờ mặc định **"Chỉ mình tôi"**: dù có quyền module, người khác chỉ thấy những hồ sơ chủ nhân đã chia sẻ.

### 3.1 Bốn mức quyền tài chính

| Mức | Được làm | Không được |
|---|---|---|
| **Tổng quan** | Tổng thu, tổng chi, còn lại, % ngân sách, chi theo danh mục (chỉ con số tổng) | Từng giao dịch, số dư tài khoản, khoản nợ, tài sản của người khác |
| **Xem chi tiết** | + từng giao dịch / tài khoản / khoản nợ đặt "Người lớn" hoặc "Cả nhà" | Bản ghi "Chỉ mình tôi" của người khác |
| **Thêm giao dịch** | Ghi thu chi, nhập sao kê | Sửa/xóa dòng của người khác |
| **Quản lý** | Sửa, xóa, ngân sách, danh mục, chia sẻ, xuất | — |

Mỗi người luôn xem/sửa được **dòng do chính mình tạo**.

### 3.2 Mức hiển thị mặc định khi tạo mới

| Module | Mặc định |
|---|---|
| Tài chính, hóa đơn, nhà cửa, hành trình của bé | Người lớn |
| Giấy tờ, sức khỏe, sổ tay ghi chú, thông tin chi tiết hồ sơ | Chỉ mình tôi |
| Lịch, công việc, mua sắm, album, thực đơn | Cả nhà |

Dữ liệu cũ **giữ nguyên** mức đang có — không tự đổi.

## 4. Quyền riêng từng thành viên

Ngoài quyền theo vai trò, quản trị viên (đăng nhập 2 lớp) có thể **Cho phép** hoặc **Chặn** từng quyền cho **từng người** (ví dụ: Bố được "Quản lý" tài chính, bà ngoại bị chặn Hóa đơn).

- **Chặn** luôn thắng **Cho phép**.
- Module khóa cứng cho trẻ em (Tài chính, Hóa đơn, Giấy tờ, Family Vault, Sức khỏe, Trợ lý AI) **không cấp được** cho trẻ em, dù bằng vai trò, quyền riêng hay chia sẻ riêng.
- Người được thay đổi quyền nhận thông báo; mọi thay đổi ghi vào nhật ký chống sửa.

## 5. Trang chính (Dashboard)

| Khu vực | Nội dung | Ai thấy |
|---|---|---|
| **Chung** | Lịch, sinh nhật & ngày giỗ, việc nhà & người phụ trách, ảnh & kỷ niệm được chia sẻ, mua sắm chung, cột mốc của bé được chia sẻ, thông báo | Theo quyền từng module |
| **Khu vực riêng** | Tài chính tháng (chỉ số tổng), hóa đơn | Chỉ người có quyền; **bấm "Mở" và xác thực lại** mới hiện số |

Trang chính **không bao giờ** hiện: số dư tài khoản, thu nhập/chi tiêu từng khoản, khoản nợ, số giấy tờ.

Trẻ em có **giao diện riêng**: chữ to hơn, chỉ các mục an toàn (việc của con, lịch, ảnh, mua sắm, thông báo), không có lối tắt vào khu vực người lớn.

## 6. Bảo mật kỹ thuật

| Yêu cầu | Cách làm |
|---|---|
| Kiểm tra quyền ở database | Hàm `core.can()` (vai trò + quyền riêng + khóa cứng trẻ em), `core.row_visible()` (mức hiển thị), RLS trên mọi bảng |
| Không đọc được bằng API trực tiếp | Kiểm thử tự động đóng vai quản trị / người lớn / trẻ em gọi thẳng vào bảng và hàm |
| Giấy tờ cần xác thực lại | Xem số giấy tờ và mở tệp giấy tờ được bảo vệ yêu cầu đã nhập mật khẩu hoặc mã 2 lớp **trong 10 phút gần nhất**, kiểm tra ở database |
| Nhật ký | Ghi: cấp/thu quyền, đổi vai trò, chia sẻ/thu hồi, xem số giấy tờ, mở Family Vault — nhật ký chuỗi băm, không sửa được |
| Family Vault | Mã hóa đầu cuối; nút **Khóa ngay**; tự khóa khi không thao tác (mặc định 5 phút) hoặc khi rời trang/ẩn ứng dụng |
| Thông báo điện thoại | Thông báo về tài chính, hóa đơn, giấy tờ, sức khỏe, thuốc chỉ hiện "Bạn có thông báo mới — mở ứng dụng để xem" trên màn hình khóa |

## 7. Màn hình quản lý quyền (Hệ thống → Phân quyền)

- **Theo thành viên**: bảng mỗi người × mỗi module, hiện quyền **thực tế** (vai trò + cho phép/chặn riêng), sửa trực tiếp.
- **Theo vai trò**: bật/tắt quyền mặc định của từng vai trò (chủ hệ thống).
- **Chia sẻ riêng**: danh sách bản ghi đang được chia sẻ cho ai, đến khi nào, thu hồi một chạm.
- **Lịch sử**: ai đã cấp/thu quyền gì, ai đã xem giấy tờ nào, khi nào.
