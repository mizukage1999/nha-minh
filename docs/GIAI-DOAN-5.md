# Giai đoạn 5 — Family Inbox & Trợ lý AI: báo cáo & cổng duyệt

Vẫn là ứng dụng web. **Inbox 0 đồng. AI tắt mặc định — 0 đồng cho tới khi chủ hệ thống tự bật và đặt ngân sách.**

## Đã làm (chạy thật, không giả lập)

### Module 09 — Family Inbox (`/hop-thu`)

| Chức năng | Chi tiết |
| --- | --- |
| Ghi nhanh | Gõ, **nói** (micro, tiếng Việt), đính ảnh / PDF, dán đường dẫn; riêng tư được |
| **Chia sẻ → Nhà Mình** | Từ Zalo, Ảnh, Chrome, Gmail… bấm Chia sẻ → chọn Nhà Mình → nội dung (chữ, đường dẫn, tối đa 10 ảnh/PDF) hiện sẵn trong Inbox để kiểm tra rồi Thêm. Android (Chrome) hỗ trợ; iPhone dùng nút 📎 |
| Gợi ý không cần AI | Đoán loại (việc, lịch, khoản chi, hóa đơn, giấy tờ, sức khỏe, cần mua, ghi chú), **ngày** (“mai”, “thứ 3”, “5/12”) và **số tiền** (“1tr245”, “450k”) ngay trên máy |
| Chuyển đổi 1 chạm | → Việc · → Lịch · → Khoản chi (ảnh thành chứng từ) · → Giấy tờ · → Ghi chú — điền sẵn từ nội dung, lưu xong tự đánh dấu “Đã xử lý” và nhớ đã thành bản ghi nào |
| Trạng thái | Mới · Đang xử lý · Đã xử lý · Lưu trữ; ai xử lý, lúc nào |
| ✨ AI đọc hóa đơn | Chỉ hiện khi chủ hệ thống bật AI và cho gửi ảnh: chụp hóa đơn → AI đọc số tiền, ngày, cửa hàng → điền sẵn khoản chi để bạn **kiểm tra rồi mới lưu** (đây là OCR đã hẹn ở Giai đoạn 5) |

### Module 18 — Trợ lý AI (`/tro-ly`)

| Chức năng | Chi tiết |
| --- | --- |
| Đổi nhà cung cấp | OpenAI · Anthropic (Claude) · Google Gemini — chọn trong Cấu hình, khóa API để ở Edge Function Secrets. Thêm nhà cung cấp mới = thêm một nhánh trong `_shared/ai.ts` |
| Ngân sách nhiều lớp | Ngân sách tháng, mức tối đa mỗi lần, số lượt / người / ngày, độ dài trả lời tối đa, vai trò được dùng, cho / không cho gửi ảnh. Hết ngân sách là dừng; báo quản trị khi dùng 80% |
| **Xác nhận trước mỗi lần** | Hiện chi phí tối đa (USD + đồng) và số đã dùng trong tháng → bấm “Đồng ý, gửi” mới gọi AI. Không đồng ý = không gửi gì, 0 đồng |
| Hỏi đáp | Trò chuyện ngắn, nhập bằng giọng nói |
| Có sẵn | “Nhận xét thu chi tháng này” (chỉ gửi **số tổng theo danh mục**), “Gợi ý thực đơn tuần” (gửi tên các món đã lưu) |
| Minh bạch | Lịch sử từng lần: token vào/ra, chi phí thật, lỗi; lượt bỏ dở tự hết hạn, không tính tiền |
| An toàn | Không chẩn đoán, không kê đơn, không đổi liều; không hỏi PIN/OTP; chỉ dùng thông tin bạn gửi |

## Kiểm thử đã chạy

| Bộ | Kết quả |
| --- | --- |
| Database + phân quyền | **317/317 đạt** (32 mới): AI tắt → không giữ chỗ; quản trị viên / chủ chưa 2 lớp không bật được; không bật khi ngân sách 0; ước tính đúng theo giá; ước tính > mức đã đồng ý → bắt xác nhận lại; vượt mức/lần, lượt/ngày, ngân sách tháng (tính cả lượt đang chạy) đều bị chặn; chi phí thật theo token; báo 80%; lượt bỏ dở hết hạn; người dùng không tự ghi chi phí, không sửa cấu hình, chỉ thấy lượt của mình; Inbox: trẻ em tạo được, không thấy mục riêng, không sửa mục người khác; chỉ chuyển sang bảng cho phép |
| Bộ chuyển AI (máy chủ giả) | 6/6 đạt — đúng định dạng 3 nhà cung cấp, gửi ảnh, đọc token, khóa Gemini ở header |
| Đơn vị giao diện | 46/46 (thêm phân loại Inbox: loại, ngày, số tiền) |
| Chạy thử trong Chrome | 11 kiểm tra × 2 cỡ màn hình + nhận nội dung chia sẻ + mọi trang Giai đoạn 1–4: không lỗi |
| Diễn tập sao lưu → khôi phục | Đạt — **71 bảng** khớp |

## Chưa làm — và lý do

| Việc | Lý do |
| --- | --- |
| Nhận email vào Inbox (địa chỉ riêng kiểu inbox@…) | Cần tên miền riêng + dịch vụ nhận thư (thường tốn phí). Hiện dùng Chia sẻ từ ứng dụng Gmail |
| Tự đọc tin nhắn Zalo / Messenger | Không làm — đúng yêu cầu bảo mật ban đầu |
| Nhận diện khuôn mặt trong Album | Dữ liệu sinh trắc học nhạy cảm + tốn phí AI; chỉ làm khi bạn yêu cầu riêng |
| Nhập sao kê ngân hàng | Vẫn chờ một tệp sao kê mẫu (đã che số) để làm đúng định dạng ngân hàng của bạn |

## Danh sách kiểm tra cổng {#danh-sach-kiem-tra-cong}

- [ ] SETUP bước 17; workflow Kiểm thử và Nâng cấp database xanh
- [ ] Inbox: nói “mai 7 giờ họp phụ huynh” → gợi ý Lịch, đúng ngày mai → “→ Lịch” → thấy trên trang Lịch
- [ ] Android: mở Zalo / Ảnh → Chia sẻ → Nhà Mình → nội dung hiện trong Inbox → Thêm
- [ ] Inbox: ảnh hóa đơn → “→ Khoản chi” → ảnh thành chứng từ trong Tài chính
- [ ] Trợ lý AI (khi chưa bật): trang hiện “Đang tắt”, không có ô hỏi; tài khoản khác không bật được
- [ ] *(Tùy chọn, có thể tốn vài nghìn đồng)* Bật AI với ngân sách nhỏ (vd 1 USD) → hỏi 1 câu → thấy hộp xác nhận chi phí → Đồng ý → có câu trả lời + chi phí thật trong Lịch sử; bấm “Không, hủy” ở lần sau → không có dòng mới trong Lịch sử
- [ ] Sao lưu `manual` xanh, “Đã khôi phục thử ✓”
