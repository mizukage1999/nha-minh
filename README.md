# NHÀ MÌNH – FAMILY HUB

Hệ thống quản lý, lưu giữ và kết nối mọi hoạt động của gia đình. Ứng dụng web cài được lên điện thoại (PWA), giao diện tiếng Việt, tông kem – be – nâu.

**Trạng thái:** đủ **18 module / 6 giai đoạn** — chờ chủ hệ thống cài đặt và kiểm tra trên hệ thống thật. Báo cáo: [1](docs/GIAI-DOAN-1.md) · [2](docs/GIAI-DOAN-2.md) · [3](docs/GIAI-DOAN-3.md) · [4](docs/GIAI-DOAN-4.md) · [5](docs/GIAI-DOAN-5.md) · [6](docs/GIAI-DOAN-6.md) · [Hướng dẫn sử dụng](docs/HUONG-DAN-SU-DUNG.md).

## Công nghệ

| Lớp | Dùng | Ghi chú |
| --- | --- | --- |
| Giao diện | React 19 + TypeScript + Vite, CSS thuần | Chỉ 3 thư viện chạy: react, react-dom, @supabase/supabase-js |
| Máy chủ | Supabase (gói Free): PostgreSQL, Auth, Storage, Edge Functions | Quyền kiểm tra trong database bằng Row Level Security |
| Triển khai | Cloudflare Pages (tên miền miễn phí `*.pages.dev`) | |
| Sao lưu | GitHub Actions → kho GitHub riêng tư, mã hóa bằng `age` | Mỗi đêm khôi phục thử trước khi tính là thành công |

## Cấu trúc thư mục

```
src/                    Giao diện (lib/: dữ liệu, quyền, tệp; pages/: các màn hình; ui/: thành phần)
supabase/migrations/    Database: 0001 nền tảng · 0002 tài khoản & khôi phục · 0003 hồ sơ thành viên + âm lịch · 0004 kho tệp & việc định kỳ · 0005 tài chính · 0006 hóa đơn & mua sắm · 0007 thông báo đẩy · 0008 album, bé, cây gia đình, hộp thời gian · 0009 sức khỏe, lịch, nhà cửa, giấy tờ, Family Vault, công việc, sổ tay · 0010 Inbox & AI · 0011 tìm kiếm, phân quyền, tình trạng hệ thống · 0012 nhập sao kê · 0013 tùy chỉnh giao diện
supabase/functions/     Edge Functions: invite-member · recover-mfa · emergency-recovery · send-push · ai-assist
tests/db/               Kiểm thử database & phân quyền (chạy trên Postgres thật)
scripts/                Kiểm thử, sao lưu, khôi phục, dọn tệp
.github/workflows/      ci (kiểm thử) · backup (sao lưu hằng đêm) · deploy-db (nâng cấp có sao lưu trước)
docs/                   Hướng dẫn cài đặt, database, sao lưu/khôi phục, bảo mật
```

## Lệnh thường dùng

```bash
npm ci              # cài thư viện
npm run dev         # chạy thử trên máy (cần .env.local, xem .env.example)
npm run typecheck   # kiểm tra kiểu
npm test            # kiểm thử đơn vị
npm run build       # build để triển khai (thư mục dist/)
scripts/db-test.sh  # kiểm thử database + phân quyền (cần Postgres; PGHOST/PGUSER/PGPASSWORD)
```

## Tài liệu

1. [Cài đặt & triển khai từng bước](docs/SETUP.md)
2. [Cấu trúc database](docs/DATABASE.md) · [chi tiết từng cột](docs/DATABASE-COLUMNS.md)
3. [Sao lưu & khôi phục](docs/BACKUP-RESTORE.md)
4. [Bảo mật & phân quyền](docs/SECURITY.md)
5. [Báo cáo Giai đoạn 1 & danh sách kiểm tra cổng](docs/GIAI-DOAN-1.md)
6. [Báo cáo Giai đoạn 2 & danh sách kiểm tra cổng](docs/GIAI-DOAN-2.md)
7. [Báo cáo Giai đoạn 3 & danh sách kiểm tra cổng](docs/GIAI-DOAN-3.md)
8. [Báo cáo Giai đoạn 4 & danh sách kiểm tra cổng](docs/GIAI-DOAN-4.md)
9. [Báo cáo Giai đoạn 5 & danh sách kiểm tra cổng](docs/GIAI-DOAN-5.md)
10. [Báo cáo Giai đoạn 6 & danh sách kiểm tra cổng cuối](docs/GIAI-DOAN-6.md)
11. [Hướng dẫn sử dụng cho cả nhà](docs/HUONG-DAN-SU-DUNG.md)

## Nguyên tắc phát triển

- Không có nút giả: module chưa làm thì không hiện (Module Registry `enabled = false`).
- Migration chỉ **thêm**, không xóa dữ liệu cũ. Mọi nâng cấp database đi qua workflow `deploy-db` (sao lưu + khôi phục thử trước).
- Quyền luôn kiểm tra ở database; giao diện chỉ ẩn/hiện nút cho dễ dùng.
- Không phát sinh chi phí: chỉ dùng gói miễn phí cho tới khi chủ hệ thống đồng ý khác.
