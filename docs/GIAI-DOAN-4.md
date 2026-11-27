# Giai đoạn 4 — Cuộc sống hằng ngày: báo cáo & cổng duyệt

7 module, vẫn là ứng dụng web, vẫn 0 đồng.

## Đã làm (chạy thật, không giả lập)

| Module | Chức năng chính |
| --- | --- |
| **06 Sức khỏe** (`/suc-khoe`) | Lần khám / xét nghiệm / dị ứng / bệnh mạn tính kèm ảnh kết quả; ghi chú khám **mã hóa**; thuốc theo đơn với **nhắc giờ uống** (thông báo + đẩy lên điện thoại, chỉ chép lại liều bạn nhập); sổ tiêm chủng, nhắc mũi tiếp trước 7 và 1 ngày. Mặc định chỉ mình bạn xem. Ghi rõ: không chẩn đoán, không kê đơn, không đổi liều |
| **07 Lịch** (`/lich`) | Lịch tháng gộp: sự kiện, sinh nhật & ngày giỗ (âm lịch), hóa đơn đến hạn, lịch tiêm, giấy tờ hết hạn, việc nhà, ngày mở hộp thời gian. Sự kiện lặp ngày/tuần/tháng/năm, nhắc trước 15 phút → 1 tuần. **Xuất .ics** để thêm vào Google / Apple Calendar |
| **08 Nhà cửa & tài sản** (`/nha-cua`) | Đồ dùng (hãng, model, serial, nơi mua, giá), hóa đơn mua + phiếu bảo hành + sách hướng dẫn (bản gốc), nhắc **hết bảo hành** trước 30 ngày; lịch **bảo dưỡng** định kỳ (vệ sinh máy lạnh, thay lõi lọc…), bấm “Đã làm” → dời hạn tự động + (tùy chọn) ghi chi phí vào Tài chính; lịch sử sửa chữa |
| **11 Giấy tờ** (`/giay-to`) | CCCD, hộ chiếu, khai sinh, sổ đỏ, bảo hiểm, bằng lái… ảnh gốc, **nơi cất bản giấy**, nhắc hết hạn 60/30/7 ngày. Số giấy tờ **mã hóa**, chỉ hiện 4 số cuối; bấm “Hiện số” mới giải mã (tự ẩn sau 30 giây, có ghi nhật ký). Mặc định riêng tư và được bảo vệ khỏi xóa nhầm |
| **12 Family Vault** (`/kho-bao-mat`) | Kho riêng **mã hóa đầu cuối**: mật khẩu kho tách biệt, **mã khôi phục 24 tiếng** (phải chép và xác nhận 2 tiếng), ghi chú bí mật, thông tin tài khoản, tài liệu & tệp (mã hóa trên máy trước khi tải lên), tìm kiếm trên máy, chép rồi tự xóa bộ nhớ tạm sau 30 giây, đổi mật khẩu kho, **tự khóa** khi không dùng hoặc rời tab, chặn dò mật khẩu. Không cho lưu PIN / OTP / mật khẩu Internet Banking |
| **13 Công việc** (`/cong-viec`) | Việc nhà, việc học, giao cho từng người, hạn, mức gấp, **lặp lại** (xong là tự có việc kỳ sau), **điểm thưởng** + bảng điểm tháng cho các bạn nhỏ, nhắc việc hôm nay |
| **15 Thực đơn & sổ tay** (`/so-tay`) | Thực đơn tuần (sáng/trưa/tối/phụ), công thức (đánh dấu món ăn dặm), **đưa nguyên liệu cả tuần vào danh sách mua sắm** một lần bấm; ghi chú gia đình (ghim, màu, nhãn) |
| Tổng quan | Thêm “Hôm nay & sắp tới” và “Việc của tôi” |

## Kiểm thử đã chạy

| Bộ | Kết quả |
| --- | --- |
| Database + phân quyền | **285/285 đạt** (55 mới): chưa có khóa thì từ chối lưu số giấy tờ; số giấy tờ và ghi chú khám không đọc được từ dữ liệu thô / nhật ký; quản trị không thấy hồ sơ sức khỏe, giấy tờ, Family Vault của người khác (kể cả dữ liệu đã mã hóa); nhắc thuốc đúng cửa sổ 15 phút, không trùng; sự kiện lặp tuần hiện đúng 4 lần/4 tuần; lịch của trẻ em không lộ sức khỏe, giấy tờ, lịch riêng; bảo dưỡng dời hạn + ghi chi; việc lặp tự tạo kỳ sau, bảng điểm; trẻ em không xóa việc; Family Vault chống dò mật khẩu |
| Mã hóa Family Vault (đơn vị) | Đạt: tạo kho → mở bằng mật khẩu / mã khôi phục → đổi mật khẩu; sai mật khẩu bị từ chối; mã hóa / giải mã tệp |
| Diễn tập sao lưu → khôi phục | Đạt — **68 bảng** khớp |
| Chạy thử trong Chrome | 18 kiểm tra × 2 cỡ màn hình + mọi trang Giai đoạn 1–3: không lỗi |

## Giới hạn trung thực

- Family Vault: **quên mật khẩu kho và mất mã khôi phục = mất nội dung kho**. Đó là cái giá của việc không ai (kể cả quản trị, người quản lý máy chủ) đọc được kho.
- Mã hóa cột (giấy tờ, ghi chú khám) là mã hóa phía máy chủ: bảo vệ khi lộ bản sao lưu / dump; người nắm quyền quản trị dự án Supabase về kỹ thuật vẫn giải mã được. Thông tin cần bí mật tuyệt đối → để trong Family Vault.
- Nhắc giờ thuốc chạy theo nhịp 15 phút (giới hạn của lịch chạy miễn phí); thông báo có thể tới trễ vài phút.
- Lịch lặp hằng ngày hiện tối đa ~5 năm kể từ ngày bắt đầu.

## Danh sách kiểm tra cổng {#danh-sach-kiem-tra-cong}

- [ ] Làm SETUP bước 15 (đã chép `column_key` ra giấy/USB); workflow Kiểm thử và Nâng cấp database xanh
- [ ] Giấy tờ: thêm CCCD có số + ảnh 2 mặt → chỉ thấy 4 số cuối → “Hiện số” đúng → Nhật ký có dòng “reveal”
- [ ] Sức khỏe: thêm một thuốc nhắc lúc (giờ hiện tại + 10 phút) → nhận thông báo trên điện thoại
- [ ] Lịch: tạo sự kiện lặp hằng tuần nhắc trước 15 phút → thấy trên lịch nhiều tuần, nhận nhắc; Xuất .ics → nhập được vào Google Calendar
- [ ] Nhà cửa: thêm máy lạnh + phiếu bảo hành + lịch vệ sinh 6 tháng → “Đã làm” kèm chi phí → thấy khoản chi trong Tài chính, hạn mới đúng
- [ ] Công việc: giao “Đổ rác” hằng ngày cho tài khoản trẻ em → con đăng nhập đánh dấu xong → có việc ngày mai + điểm
- [ ] Sổ tay: lên thực đơn 3 bữa có công thức → “Nguyên liệu cả tuần → Mua sắm” → nguyên liệu vào danh sách
- [ ] Family Vault: tạo kho, **chép mã khôi phục ra giấy**, thêm 1 ghi chú + 1 tệp → khóa → mở lại bằng mật khẩu → khóa → mở bằng mã khôi phục → đổi mật khẩu kho
- [ ] Đăng nhập tài khoản quản trị khác: không thấy giấy tờ, sức khỏe, kho của bạn
- [ ] Sao lưu `manual` xanh, “Đã khôi phục thử ✓”
