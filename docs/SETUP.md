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

Mở **SQL Editor**, chạy lần lượt **mọi tệp** trong `supabase/migrations/` theo đúng thứ tự tên (0100 → 0200 → … → tệp mới nhất): mở tệp, sao chép toàn bộ, dán, bấm **Run**. Mỗi tệp phải báo *Success*.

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

Nếu dùng Vercel, thay hai URL trên bằng URL production của Vercel (không có dấu `/` cuối).

**Nếu migration đã được chạy thủ công trong SQL Editor**, không chạy workflow **Nâng cấp database** vì CLI có thể coi migration chưa được ghi nhận và thử áp dụng lại. Để triển khai riêng hàm mời thành viên:

1. Thêm `SUPABASE_ACCESS_TOKEN` và `SUPABASE_PROJECT_REF` vào GitHub → kho `nha-minh` → **Settings → Secrets and variables → Actions**.
2. Vào **Actions → Deploy invite-member → Run workflow**. Workflow này chỉ triển khai Edge Function, không chạy migration.

Nếu migrations được quản lý bằng Supabase CLI từ đầu, có thể dùng workflow **Nâng cấp database (có sao lưu trước)** như bình thường.

## Bước 9 — Đăng nhập lần đầu

1. Mở địa chỉ web → đăng nhập bằng tài khoản bước 5.
2. **Khởi tạo gia đình**: đặt tên gia đình và tên hiển thị.
3. **Bật xác thực 2 lớp** (bắt buộc với chủ hệ thống): quét QR bằng Google Authenticator / Microsoft Authenticator.
4. **Lưu 10 mã khôi phục**: tải tệp .txt và in ra, cất cùng chỗ với khóa sao lưu.
5. Trên điện thoại: mở địa chỉ web → Chia sẻ → **Thêm vào Màn hình chính** (iPhone) hoặc menu → **Cài đặt ứng dụng** (Android).

## Bước 10 — Kiểm tra cổng Giai đoạn 1

Làm theo danh sách trong [GIAI-DOAN-1.md](GIAI-DOAN-1.md#danh-sach-kiem-tra-cong).

## Bước 11 — Giai đoạn 2: Tài chính, Hóa đơn, Mua sắm, Thông báo đẩy

**Nếu đã cài Giai đoạn 1 từ trước:** chạy thêm 3 tệp `…0500_finance.sql`, `…0600_bills_shopping.sql`, `…0700_push.sql` — tốt nhất qua Actions → **Nâng cấp database (có sao lưu trước)** → gõ `NANG CAP` (tự sao lưu + khôi phục thử trước khi áp). Dữ liệu cũ không bị đổi.

**11a. Mở 3 schema mới cho giao diện:** Supabase → **Project Settings → Data API → Exposed schemas** → thêm `finance`, `bills`, `shopping` → Save.

**11b. Tạo cặp khóa thông báo đẩy (VAPID, miễn phí)** — trên máy có Node:

```bash
npx web-push generate-vapid-keys
```

Được *Public Key* và *Private Key*. Khóa riêng (Private) **chỉ** dán vào Supabase, không đưa lên GitHub.

**11c. Supabase → Edge Functions → Secrets**, thêm:

| Tên | Giá trị |
| --- | --- |
| `VAPID_PUBLIC_KEY` | Public Key ở 11b |
| `VAPID_PRIVATE_KEY` | Private Key ở 11b |
| `VAPID_SUBJECT` | `mailto:email-cua-ban@example.com` |
| `CRON_SECRET` | Một chuỗi ngẫu nhiên dài (ví dụ chạy `openssl rand -hex 32`) |

**11d. Cho database gọi hàm gửi thông báo** — SQL Editor (thay `xxxx` và chuỗi bí mật giống `CRON_SECRET`):

```sql
select vault.create_secret('https://xxxx.supabase.co/functions/v1/send-push', 'send_push_url');
select vault.create_secret('CHUOI-GIONG-CRON_SECRET', 'cron_secret');
```

Hai giá trị nằm trong Vault (mã hóa), không nằm trong mã nguồn. Job `nha-minh-send-push` chạy mỗi 5 phút; chưa có 2 secret này thì job bỏ qua, không lỗi.

**11e. Cloudflare Pages → Settings → Environment variables**: thêm `VITE_VAPID_PUBLIC_KEY` = Public Key ở 11b → **Retry deployment**.

**11f. Triển khai Edge Function `send-push`**: Actions → **Nâng cấp database** (workflow đã có sẵn bước deploy `send-push`).

**11g. Bật trên từng điện thoại**: mở ứng dụng → **Thông báo → Nhận thông báo trên điện thoại → Bật**. iPhone: phải **Thêm vào Màn hình chính** trước và mở từ biểu tượng (iOS 16.4 trở lên) thì mới nhận được.

## Bước 12 — Kiểm tra cổng Giai đoạn 2

Làm theo [GIAI-DOAN-2.md](GIAI-DOAN-2.md#danh-sach-kiem-tra-cong).

## Bước 13 — Giai đoạn 3: Album, Hành trình của bé, Cây gia đình, Hộp thời gian

1. Chạy migration `…0800_memories.sql` qua Actions → **Nâng cấp database** (tự sao lưu + khôi phục thử trước).
2. Supabase → **Project Settings → Data API → Exposed schemas** → thêm `album`, `baby`, `time_capsule` → Save.
3. Không cần secret mới. Video & ghi âm dùng chung kho tệp `family-files` (migration đã cho phép loại tệp mới).

**Dung lượng:** gói Free có 1 GB tệp (ứng dụng đặt hạn mức 900 MB). Ảnh điện thoại ~3–5 MB/tấm → khoảng 200 ảnh gốc. Khi gần đầy, trang **Cài đặt** hiện mức dùng; xem phương án mở rộng ở [GIAI-DOAN-3.md](GIAI-DOAN-3.md#dung-luong). **Không có gì tự nâng cấp gói trả phí.**

## Bước 14 — Kiểm tra cổng Giai đoạn 3

Làm theo [GIAI-DOAN-3.md](GIAI-DOAN-3.md#danh-sach-kiem-tra-cong).

## Bước 15 — Giai đoạn 4: Sức khỏe, Lịch, Nhà cửa, Giấy tờ, Family Vault, Công việc, Sổ tay

**15a. Tạo khóa mã hóa dữ liệu nhạy cảm (bắt buộc trước khi nhập giấy tờ / hồ sơ khám).** Trên máy có OpenSSL (hoặc Git Bash trên Windows):

```bash
openssl rand -hex 32
```

Được 64 ký tự. **Chép ra giấy + lưu vào USB cùng chỗ với khóa sao lưu** — mất khóa này thì số giấy tờ và ghi chú khám không đọc lại được, kể cả khi khôi phục bản sao lưu. Rồi trong Supabase → SQL Editor:

```sql
select vault.create_secret('64-KY-TU-VUA-TAO', 'column_key');
```

Khóa nằm trong Supabase Vault (mã hóa bởi khóa gốc của Supabase, **không có trong bản sao lưu database**). Chưa có khóa thì ứng dụng báo lỗi khi lưu số giấy tờ — không bao giờ lưu dạng chữ thường.

**15b.** Chạy migration `…0900_life.sql` qua Actions → **Nâng cấp database**.

**15c.** Supabase → **Exposed schemas** → thêm `health`, `calendar`, `home`, `documents`, `family_vault`, `tasks`, `notebook` → Save.

**15d.** Family Vault không cần cài gì thêm: mỗi người tự đặt mật khẩu kho trong ứng dụng và tự chép mã khôi phục 24 tiếng.

## Bước 16 — Kiểm tra cổng Giai đoạn 4

Làm theo [GIAI-DOAN-4.md](GIAI-DOAN-4.md#danh-sach-kiem-tra-cong).

## Bước 17 — Giai đoạn 5: Family Inbox + Trợ lý AI

1. Chạy migration `…1000_inbox_ai.sql` qua Actions → **Nâng cấp database** (workflow cũng triển khai Edge Function `ai-assist`).
2. Exposed schemas → thêm `inbox`, `ai` → Save.
3. **Inbox dùng ngay, 0 đồng.** Trên điện thoại đã cài ứng dụng (bước 9), nút **Chia sẻ** của Zalo, Ảnh, Chrome… sẽ có **Nhà Mình** (Android Chrome; iPhone hiện chưa hỗ trợ chia sẻ vào ứng dụng web — dùng nút 📎 trong Inbox).
4. **Trợ lý AI: KHÔNG cần làm gì nếu chưa muốn dùng — mặc định TẮT, không phát sinh chi phí.** Khi muốn bật:
   - Tạo khóa API ở nhà cung cấp bạn chọn (OpenAI / Anthropic / Google Gemini) và **đặt giới hạn chi tiêu ngay trên trang của họ** (lớp bảo vệ thứ hai).
   - Supabase → Edge Functions → Secrets: thêm **một** trong `AI_OPENAI_API_KEY`, `AI_ANTHROPIC_API_KEY`, `AI_GEMINI_API_KEY`.
   - Trong ứng dụng: **Trợ lý AI → Cấu hình** (chỉ chủ hệ thống, đăng nhập 2 lớp): chọn nhà cung cấp, tên model, **giá đầu vào/đầu ra theo bảng giá hiện hành**, ngân sách tháng, mức tối đa mỗi lần, ai được dùng → bật.
   - Đổi nhà cung cấp: thêm khóa mới vào Secrets, đổi lựa chọn trong Cấu hình. Không cần sửa mã.

## Bước 18 — Kiểm tra cổng Giai đoạn 5

Làm theo [GIAI-DOAN-5.md](GIAI-DOAN-5.md#danh-sach-kiem-tra-cong).

## Bước 19 — Giai đoạn 6: Hoàn thiện

1. Chạy migration `…1100_polish.sql` và `…1200_statement_import.sql` qua Actions → **Nâng cấp database**. Không có schema hay secret mới.
2. Mở **Tình trạng hệ thống** (menu Hệ thống): mọi dòng nên là ● xanh. Dòng nào ✖ / ▲ có nút **Mở** dẫn tới chỗ sửa.
3. Đọc [HUONG-DAN-SU-DUNG.md](HUONG-DAN-SU-DUNG.md) và gửi phần “Cho người lớn trong nhà” cho các thành viên.
4. Kiểm tra cổng cuối: [GIAI-DOAN-6.md](GIAI-DOAN-6.md#danh-sach-kiem-tra-cong).

---

## Tóm tắt: cài mới từ đầu (đủ 6 giai đoạn)

Làm lần lượt bước 1 → 9, rồi 11a–11g, 13, 15a + 15c, 17, 19. Ở bước 4 chạy **tất cả** tệp migration theo thứ tự tên (0100 → 1200) — khi đó các bước “chạy migration …” ở 11/13/15/17/19 bỏ qua được. Exposed schemas đầy đủ:

```
core, people, finance, bills, shopping, album, baby, time_capsule, health, calendar, home, documents, family_vault, tasks, notebook, inbox, ai
```

---

### Giới hạn gói miễn phí cần nhớ

- Database 500 MB, tệp 1 GB (hạn mức trong ứng dụng đặt sẵn 900 MB).
- Supabase **tạm dừng dự án nếu 7 ngày ít hoạt động** — job sao lưu chạy mỗi đêm cũng tạo hoạt động. Nếu bị dừng: vào Supabase bấm **Restore**, dữ liệu còn nguyên.
- Gói Free **không có bản sao lưu của Supabase** — vì vậy sao lưu ở bước 7 là bắt buộc.
- Email hệ thống (mời, đặt lại mật khẩu) dùng máy chủ email có sẵn của Supabase, giới hạn vài thư mỗi giờ — đủ cho gia đình.
