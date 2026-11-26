# Cài đặt & triển khai NHÀ MÌNH (0 đồng)

Làm lần lượt 10 bước. Mất khoảng 60–90 phút. Mọi dịch vụ đều dùng **gói miễn phí**; nếu trang nào đòi thẻ thanh toán, dừng lại và báo Claude — có phương án thay thế.

Chuẩn bị: một email riêng cho hệ thống (ví dụ email cá nhân của bạn), máy tính có Chrome/Edge.

---

## Bước 1 — Tạo 2 kho GitHub riêng tư

1. Đăng nhập https://github.com (tạo tài khoản nếu chưa có), bật **xác thực 2 lớp** cho GitHub (Settings → Password and authentication).
2. Tạo kho **`nha-minh`** — chọn **Private**. Đây là nơi chứa mã nguồn.
3. Tạo kho thứ hai **`nha-minh-backup`** — chọn **Private**. Đây là nơi cất bản sao lưu đã mã hóa.
4. Đưa mã nguồn lên kho `nha-minh` (Claude có thể đẩy giúp nếu bạn cấp quyền kho này trong phiên làm việc).

Sau khi đẩy lên, vào tab **Actions** của kho `nha-minh`: workflow **Kiểm thử** chạy tự động — phải ra dấu ✓ xanh (database + giao diện).

## Bước 2 — Tạo dự án Supabase (gói Free)

1. Đăng nhập https://supabase.com bằng GitHub. Bật 2 lớp cho tài khoản Supabase (Account → Security).
2. **New project**: tên `nha-minh`, Region **Southeast Asia (Singapore)**, đặt **Database password** mạnh và **cất vào nơi an toàn**.
3. Gói: **Free**. Không thêm thẻ.
4. Ghi lại (Project Settings → API / Database):
   - **Project URL** (dạng `https://xxxx.supabase.co`)
   - **anon public key**
   - **service_role key** — bí mật, chỉ dùng ở bước 7 và 8
   - **Connection string → Session pooler** (dạng `postgresql://postgres.xxxx:[MẬT KHẨU]@aws-0-ap-southeast-1.pooler.supabase.com:5432/postgres`) — dùng chuỗi *Session pooler* vì GitHub Actions không kết nối được kiểu Direct.

## Bước 3 — Cấu hình Supabase

**Project Settings → Data API**
- *Exposed schemas*: thêm **`core`** và **`people`** (giữ `public`).

**Authentication → Sign In / Providers**
- Tắt **Allow new users to sign up** (chỉ vào được bằng lời mời).
- Email: bật *Confirm email*. *Minimum password length*: **10**; *Password requirements*: chữ + số.

**Authentication → Multi-Factor**: TOTP **Enabled**.

**Authentication → URL Configuration** (làm sau bước 6 khi đã có địa chỉ web)
- *Site URL*: `https://nha-minh.pages.dev` (địa chỉ thật của bạn)
- *Redirect URLs*: thêm `https://nha-minh.pages.dev/dat-lai-mat-khau` và `https://nha-minh.pages.dev/chap-nhan-loi-moi`

## Bước 4 — Tạo database

Mở **SQL Editor**, chạy lần lượt **4 tệp** trong `supabase/migrations/` theo đúng thứ tự tên (0100 → 0200 → 0300 → 0400): mở tệp, sao chép toàn bộ, dán, bấm **Run**. Mỗi tệp phải báo *Success*.

Sau đó chạy câu lệnh khai báo chủ hệ thống (thay email của bạn):

```sql
insert into core.installation (owner_email) values ('email-cua-ban@example.com');
```

Chỉ tài khoản có email này mới khởi tạo được gia đình. Không ai khác chiếm quyền được.

## Bước 5 — Tạo tài khoản chủ hệ thống

**Authentication → Users → Add user → Create new user**: nhập email đã khai báo ở bước 4, mật khẩu mạnh (≥ 10 ký tự, có chữ và số), tích **Auto Confirm User**.

## Bước 6 — Đưa giao diện lên mạng (Cloudflare Pages, miễn phí)

1. Đăng nhập https://dash.cloudflare.com → **Workers & Pages → Create → Pages → Connect to Git** → chọn kho `nha-minh`.
2. Build settings: *Framework*: **Vite** · *Build command*: `npm run build` · *Output directory*: `dist`.
3. *Environment variables*:
   - `VITE_SUPABASE_URL` = Project URL
   - `VITE_SUPABASE_ANON_KEY` = anon public key
   - `NODE_VERSION` = `22`
4. **Save and Deploy**. Địa chỉ web có dạng `https://nha-minh.pages.dev`. Quay lại bước 3 điền URL Configuration.

Từ nay mỗi lần mã nguồn trên nhánh `main` thay đổi, Cloudflare tự build lại.

## Bước 7 — Bật sao lưu tự động hằng đêm

**7a. Tạo khóa mã hóa** (trên máy tính của bạn)

- Windows: mở PowerShell, chạy `winget install FiloSottile.age`. macOS: `brew install age`.
- Tạo khóa: `age-keygen -o nha-minh-backup-key.txt`
- Tệp này là **khóa bí mật** để mở bản sao lưu. Cất 2 bản: một USB riêng + in ra giấy. **Không** đưa lên GitHub, Zalo, email.
- Dòng `# public key: age1...` trong tệp là **khóa công khai** — dùng ở bước 7c.

**7b. Tạo token cho kho sao lưu**

GitHub → Settings → Developer settings → **Fine-grained tokens** → Generate: *Repository access*: chỉ `nha-minh-backup`; *Permissions*: **Contents: Read and write**; hạn 1 năm (đặt lịch nhắc gia hạn).

**7c. Khai báo secrets** — kho `nha-minh` → Settings → Secrets and variables → Actions → New repository secret:

| Tên | Giá trị |
| --- | --- |
| `SUPABASE_DB_URL` | Chuỗi Session pooler (bước 2), thay `[MẬT KHẨU]` |
| `SUPABASE_URL` | Project URL |
| `SUPABASE_SERVICE_ROLE_KEY` | service_role key |
| `BACKUP_AGE_RECIPIENT` | Khóa công khai `age1...` |
| `BACKUP_REPO` | `tên-github-của-bạn/nha-minh-backup` |
| `BACKUP_REPO_TOKEN` | Token ở bước 7b |

**7d. Chạy thử**: Actions → **Sao lưu độc lập** → Run workflow → kind `manual`. Đợi dấu ✓, rồi kiểm tra trang **Sao lưu** trong ứng dụng hiện “Đã khôi phục thử ✓”.

## Bước 8 — Triển khai Edge Functions

Thêm 2 secrets nữa vào kho `nha-minh`:
- `SUPABASE_ACCESS_TOKEN`: Supabase → Account → Access Tokens → Generate
- `SUPABASE_PROJECT_REF`: phần `xxxx` trong Project URL

Trong Supabase → **Edge Functions → Secrets**, thêm: `APP_URL` = `https://nha-minh.pages.dev`, `APP_ORIGIN` = `https://nha-minh.pages.dev`.

Chạy Actions → **Nâng cấp database (có sao lưu trước)** → gõ `NANG CAP`. Workflow sao lưu trước, rồi triển khai 3 Edge Functions (migration đã áp ở bước 4 nên không thay đổi gì thêm).

## Bước 9 — Đăng nhập lần đầu

1. Mở địa chỉ web → đăng nhập bằng tài khoản bước 5.
2. **Khởi tạo gia đình**: đặt tên gia đình và tên hiển thị.
3. **Bật xác thực 2 lớp** (bắt buộc với chủ hệ thống): quét QR bằng Google Authenticator / Microsoft Authenticator.
4. **Lưu 10 mã khôi phục**: tải tệp .txt và in ra, cất cùng chỗ với khóa sao lưu.
5. Trên điện thoại: mở địa chỉ web → Chia sẻ → **Thêm vào Màn hình chính** (iPhone) hoặc menu → **Cài đặt ứng dụng** (Android).

## Bước 10 — Kiểm tra cổng Giai đoạn 1

Làm theo danh sách trong [GIAI-DOAN-1.md](GIAI-DOAN-1.md#danh-sach-kiem-tra-cong). Xong thì báo Claude để duyệt sang Giai đoạn 2.

---

### Giới hạn gói miễn phí cần nhớ

- Database 500 MB, tệp 1 GB (hạn mức trong ứng dụng đặt sẵn 900 MB).
- Supabase **tạm dừng dự án nếu 7 ngày ít hoạt động** — job sao lưu chạy mỗi đêm cũng tạo hoạt động. Nếu bị dừng: vào Supabase bấm **Restore**, dữ liệu còn nguyên.
- Gói Free **không có bản sao lưu của Supabase** — vì vậy sao lưu ở bước 7 là bắt buộc.
- Email hệ thống (mời, đặt lại mật khẩu) dùng máy chủ email có sẵn của Supabase, giới hạn vài thư mỗi giờ — đủ cho gia đình.
