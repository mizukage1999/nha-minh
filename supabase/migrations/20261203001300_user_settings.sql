-- =====================================================================
-- Migration 0013 · Tùy chỉnh giao diện của từng người (đi theo tài khoản, mọi thiết bị đều giống nhau)
--   home_blocks: các khối trên trang Tổng quan theo thứ tự; khối không có trong danh sách = ẩn
--   bottom_nav:  4 mục ở thanh dưới trên điện thoại
-- Chỉ chính người đó đọc / sửa. Đây chỉ là cách hiển thị — quyền xem dữ liệu không đổi.
-- =====================================================================
create table core.user_settings (
  user_id uuid primary key default auth.uid() references auth.users(id) on delete cascade,
  home_blocks text[] check (cardinality(home_blocks) <= 30 and array_to_string(home_blocks, ',') ~ '^[a-z_,]*$'),
  bottom_nav text[] check (cardinality(bottom_nav) <= 4 and array_to_string(bottom_nav, ',') ~ '^[a-z0-9/_,-]*$'),
  palette text check (palette in ('kem','dao','la','tram')),
  updated_at timestamptz not null default now()
);
alter table core.user_settings enable row level security;
create policy us_own on core.user_settings for all to authenticated using (user_id = auth.uid()) with check (user_id = auth.uid());
grant select, insert, update, delete on core.user_settings to authenticated;
grant all on core.user_settings to service_role;
