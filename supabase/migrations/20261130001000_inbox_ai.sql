-- =====================================================================
-- Migration 0010 · GIAI ĐOẠN 5 — Family Inbox (Module 09) + Trợ lý AI (Module 18)
--   Inbox: nơi gom mọi thứ "cần xử lý" (ghi tay, giọng nói, ảnh, chia sẻ từ ứng dụng khác qua nút Chia sẻ của điện thoại),
--          rồi chuyển thành việc / lịch / khoản chi / giấy tờ / ghi chú. KHÔNG đọc tin nhắn Zalo/Messenger/email riêng.
--   AI: TẮT mặc định. Chỉ chủ hệ thống bật, chọn nhà cung cấp, đặt giá & ngân sách. Mỗi lần dùng phải xác nhận chi phí ước tính.
--       Khóa API nằm trong Edge Function Secrets, không nằm trong database.
-- =====================================================================

update core.modules set enabled = true, version = '1.0.0', updated_at = now() where key in ('inbox','assistant');
insert into core.role_permissions (role_key, module_key, action)
select r, m, a from unnest(array['backup_admin','adult']) r, unnest(array['inbox']) m, unnest(array['view','create','edit','delete','download','share']) a
on conflict do nothing;
insert into core.role_permissions values ('child','inbox','view'), ('child','inbox','create'),
  ('backup_admin','assistant','view'), ('adult','assistant','view'), ('backup_admin','assistant','create'), ('adult','assistant','create')
on conflict do nothing;

-- =====================================================================
-- 1. Family Inbox
-- =====================================================================
create schema if not exists inbox;
grant usage on schema inbox to authenticated, service_role;

create table inbox.items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  source text not null default 'ghi_tay' check (source in ('ghi_tay','giong_noi','chia_se','tep','lien_ket')),
  body text check (char_length(body) <= 10000),
  url text check (char_length(url) <= 2000 and (url is null or url ~* '^https?://')),
  file_ids uuid[] not null default '{}',
  status text not null default 'moi' check (status in ('moi','dang_xu_ly','xong','luu_tru')),
  assignee uuid references auth.users(id),
  suggested_kind text check (suggested_kind in ('viec','lich','chi_tieu','hoa_don','giay_to','suc_khoe','ghi_chu','mua_sam')),
  due_hint date,
  converted_table text,
  converted_id uuid,
  handled_at timestamptz, handled_by uuid references auth.users(id),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check (body is not null or url is not null or cardinality(file_ids) > 0)
);
create index on inbox.items (family_id, status, created_at desc) where deleted_at is null;
select core.setup_std_table('inbox.items', 'inbox', 'plan', 'body');

-- Trẻ em được tạo mục; tệp do người lớn đính kèm (kho tệp chặn trẻ em tải lên).
create or replace function inbox.on_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('xong','luu_tru') and (tg_op = 'INSERT' or old.status not in ('xong','luu_tru')) then
    new.handled_at := now(); new.handled_by := auth.uid();
  elsif new.status in ('moi','dang_xu_ly') then
    new.handled_at := null; new.handled_by := null;
  end if;
  if new.converted_table is not null and new.converted_table not in
     ('tasks.tasks','calendar.events','finance.transactions','bills.periods','documents.documents','notebook.notes','shopping.items','health.records') then
    raise exception 'Không chuyển được sang bảng này' using errcode = '22023';
  end if;
  return new;
end $$;
create trigger inbox_status before insert or update on inbox.items for each row execute function inbox.on_status();

create or replace function inbox.counts(p_family uuid) returns table (status text, n bigint)
language sql stable security invoker set search_path = '' as $$
  select status, count(*) from inbox.items where family_id = p_family group by status
$$;
grant execute on all functions in schema inbox to authenticated, service_role;

-- =====================================================================
-- 2. Trợ lý AI — cấu hình, ngân sách, nhật ký chi phí
-- =====================================================================
create schema if not exists ai;
grant usage on schema ai to authenticated, service_role;

create table ai.settings (
  family_id uuid primary key references core.families(id) on delete cascade,
  enabled boolean not null default false,
  provider text not null default 'none' check (provider in ('none','openai','anthropic','gemini')),
  model text not null default '' check (char_length(model) <= 100),
  -- Giá do chủ hệ thống nhập theo bảng giá hiện hành của nhà cung cấp (USD / 1 triệu token)
  price_in_per_mtok numeric(10, 4) not null default 0 check (price_in_per_mtok >= 0),
  price_out_per_mtok numeric(10, 4) not null default 0 check (price_out_per_mtok >= 0),
  monthly_budget_usd numeric(10, 2) not null default 0 check (monthly_budget_usd >= 0 and monthly_budget_usd <= 1000),
  per_request_max_usd numeric(10, 4) not null default 0.05 check (per_request_max_usd > 0 and per_request_max_usd <= 10),
  daily_requests_per_user smallint not null default 20 check (daily_requests_per_user between 1 and 500),
  max_output_tokens integer not null default 800 check (max_output_tokens between 50 and 8000),
  allowed_roles text[] not null default '{owner}' check (allowed_roles <@ array['owner','admin','backup_admin','adult']),
  allow_images boolean not null default false,           -- gửi ảnh (đọc hóa đơn) — tốn hơn, tắt mặc định
  usd_vnd_rate integer not null default 25000 check (usd_vnd_rate between 10000 and 100000),   -- chỉ để hiển thị
  updated_by uuid references auth.users(id),
  updated_at timestamptz not null default now(),
  check (not enabled or (provider <> 'none' and model <> '' and monthly_budget_usd > 0))
);
alter table ai.settings enable row level security;
create policy ai_settings_read on ai.settings for select to authenticated using (core.is_member(family_id));
grant select on ai.settings to authenticated;
-- Ghi cấu hình chỉ qua ai.save_settings (chủ hệ thống + 2 lớp).

create table ai.usage (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  user_id uuid references auth.users(id),
  purpose text not null check (char_length(purpose) <= 40),
  provider text not null, model text not null,
  est_cost_usd numeric(12, 6) not null,          -- mức tối đa đã giữ chỗ khi người dùng xác nhận
  input_tokens integer, output_tokens integer,
  cost_usd numeric(12, 6),
  status text not null default 'reserved' check (status in ('reserved','ok','error','expired')),
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now(),
  finished_at timestamptz
);
create index on ai.usage (family_id, created_at);
alter table ai.usage enable row level security;
create policy ai_usage_read on ai.usage for select to authenticated using (user_id = auth.uid() or core.is_admin(family_id));
grant select on ai.usage to authenticated;

create or replace function ai.month_spent(p_family uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(case when status = 'reserved' then est_cost_usd else coalesce(cost_usd, 0) end), 0)
  from ai.usage where family_id = p_family and status in ('reserved','ok','error')
    and created_at >= date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh'
$$;

-- Trạng thái AI cho người xem (không lộ gì bí mật)
create or replace function ai.status(p_family uuid)
returns table (enabled boolean, provider text, model text, can_use boolean, reason text, month_spent_usd numeric, monthly_budget_usd numeric,
               per_request_max_usd numeric, my_requests_today bigint, daily_requests_per_user smallint, allow_images boolean,
               price_in_per_mtok numeric, price_out_per_mtok numeric, max_output_tokens integer, usd_vnd_rate integer, allowed_roles text[])
language plpgsql stable security definer set search_path = '' as $$
declare s record; v_role text; v_spent numeric; v_today bigint; v_reason text;
begin
  if not core.is_member(p_family) then raise exception 'Không có quyền' using errcode = '42501'; end if;
  select * into s from ai.settings where family_id = p_family;
  v_role := core.my_role(p_family);
  v_spent := ai.month_spent(p_family);
  select count(*) into v_today from ai.usage where family_id = p_family and user_id = auth.uid()
    and created_at >= date_trunc('day', now() at time zone 'Asia/Ho_Chi_Minh') at time zone 'Asia/Ho_Chi_Minh';
  v_reason := case
    when s.family_id is null or not s.enabled then 'Trợ lý AI đang tắt'
    when not (v_role = any(s.allowed_roles)) then 'Vai trò của bạn chưa được chủ hệ thống cho dùng AI'
    when v_role in ('owner','admin') and coalesce((auth.jwt() ->> 'aal'), 'aal1') <> 'aal2' then 'Cần đăng nhập 2 lớp'
    when v_spent >= s.monthly_budget_usd then 'Đã hết ngân sách AI tháng này'
    when v_today >= s.daily_requests_per_user then 'Đã dùng hết lượt hôm nay'
    else null end;
  return query select coalesce(s.enabled, false), coalesce(s.provider, 'none'), coalesce(s.model, ''), v_reason is null, v_reason,
    v_spent, coalesce(s.monthly_budget_usd, 0), coalesce(s.per_request_max_usd, 0.05), v_today, coalesce(s.daily_requests_per_user, 20::smallint),
    coalesce(s.allow_images, false), coalesce(s.price_in_per_mtok, 0), coalesce(s.price_out_per_mtok, 0), coalesce(s.max_output_tokens, 800),
    coalesce(s.usd_vnd_rate, 25000), coalesce(s.allowed_roles, '{owner}');
end $$;

-- Chủ hệ thống lưu cấu hình (bắt buộc 2 lớp). Mọi thay đổi ghi nhật ký.
create or replace function ai.save_settings(p_family uuid, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if core.my_role(p_family) is distinct from 'owner' or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Chỉ chủ hệ thống (đã đăng nhập 2 lớp) mới cấu hình AI' using errcode = '42501';
  end if;
  insert into ai.settings as s (family_id, enabled, provider, model, price_in_per_mtok, price_out_per_mtok, monthly_budget_usd, per_request_max_usd,
    daily_requests_per_user, max_output_tokens, allowed_roles, allow_images, usd_vnd_rate, updated_by, updated_at)
  values (p_family, coalesce((p ->> 'enabled')::boolean, false), coalesce(p ->> 'provider', 'none'), coalesce(p ->> 'model', ''),
    coalesce((p ->> 'price_in_per_mtok')::numeric, 0), coalesce((p ->> 'price_out_per_mtok')::numeric, 0),
    coalesce((p ->> 'monthly_budget_usd')::numeric, 0), coalesce((p ->> 'per_request_max_usd')::numeric, 0.05),
    coalesce((p ->> 'daily_requests_per_user')::smallint, 20), coalesce((p ->> 'max_output_tokens')::int, 800),
    coalesce(array(select jsonb_array_elements_text(p -> 'allowed_roles')), '{owner}'), coalesce((p ->> 'allow_images')::boolean, false),
    coalesce((p ->> 'usd_vnd_rate')::int, 25000), auth.uid(), now())
  on conflict (family_id) do update set enabled = excluded.enabled, provider = excluded.provider, model = excluded.model,
    price_in_per_mtok = excluded.price_in_per_mtok, price_out_per_mtok = excluded.price_out_per_mtok, monthly_budget_usd = excluded.monthly_budget_usd,
    per_request_max_usd = excluded.per_request_max_usd, daily_requests_per_user = excluded.daily_requests_per_user,
    max_output_tokens = excluded.max_output_tokens, allowed_roles = excluded.allowed_roles, allow_images = excluded.allow_images,
    usd_vnd_rate = excluded.usd_vnd_rate, updated_by = auth.uid(), updated_at = now();
  perform core.write_log(p_family, 'ai_settings', 'assistant', 'ai.settings', null, p - 'note');
end $$;

-- Giữ chỗ chi phí TRƯỚC khi gọi nhà cung cấp. Người dùng đã xác nhận mức tối đa p_confirmed_max_usd.
-- Từ chối nếu: AI tắt, vai trò không được phép, vượt mức/lần, vượt lượt/ngày, vượt ngân sách tháng, mức ước tính > mức đã xác nhận.
create or replace function ai.reserve(p_family uuid, p_purpose text, p_input_tokens integer, p_max_output_tokens integer,
  p_has_image boolean, p_confirmed_max_usd numeric) returns table (usage_id uuid, est_cost_usd numeric, provider text, model text)
language plpgsql security definer set search_path = '' as $$
declare st record; s record; v_est numeric; v_id uuid;
begin
  select * into st from ai.status(p_family);
  if not st.can_use then raise exception '%', st.reason using errcode = '42501'; end if;
  select * into s from ai.settings where family_id = p_family for update;     -- khóa để các yêu cầu đồng thời không vượt ngân sách
  if p_has_image and not s.allow_images then raise exception 'Chủ hệ thống chưa cho gửi ảnh tới AI' using errcode = '42501'; end if;
  if p_input_tokens < 1 or p_input_tokens > 200000 then raise exception 'Nội dung quá dài' using errcode = '22023'; end if;
  v_est := round(((p_input_tokens + case when p_has_image then 1600 else 0 end) * s.price_in_per_mtok
                 + least(p_max_output_tokens, s.max_output_tokens) * s.price_out_per_mtok) / 1000000.0, 6);
  if v_est > s.per_request_max_usd then raise exception 'Ước tính % USD vượt mức tối đa mỗi lần (% USD)', v_est, s.per_request_max_usd using errcode = '22023'; end if;
  if v_est > p_confirmed_max_usd then raise exception 'Chi phí ước tính đã thay đổi — hãy xác nhận lại' using errcode = '22023'; end if;
  if ai.month_spent(p_family) + v_est > s.monthly_budget_usd then raise exception 'Vượt ngân sách AI tháng này' using errcode = '42501'; end if;
  insert into ai.usage (family_id, user_id, purpose, provider, model, est_cost_usd) values (p_family, auth.uid(), left(p_purpose, 40), s.provider, s.model, v_est)
  returning id into v_id;
  return query select v_id, v_est, s.provider, s.model;
end $$;

-- Ghi chi phí thật sau khi gọi xong (chỉ Edge Function gọi, bằng quyền máy chủ)
create or replace function ai.finalize(p_usage uuid, p_input_tokens integer, p_output_tokens integer, p_ok boolean, p_error text default null) returns numeric
language plpgsql security definer set search_path = '' as $$
declare u record; s record; v_cost numeric; v_spent numeric;
begin
  select * into u from ai.usage where id = p_usage and status = 'reserved' for update;
  if u.id is null then raise exception 'Không tìm thấy lượt gọi' using errcode = 'P0002'; end if;
  select * into s from ai.settings where family_id = u.family_id;
  v_cost := round((coalesce(p_input_tokens, 0) * s.price_in_per_mtok + coalesce(p_output_tokens, 0) * s.price_out_per_mtok) / 1000000.0, 6);
  update ai.usage set input_tokens = p_input_tokens, output_tokens = p_output_tokens, cost_usd = v_cost,
    status = case when p_ok then 'ok' else 'error' end, error = left(p_error, 500), finished_at = now() where id = p_usage;
  v_spent := ai.month_spent(u.family_id);
  if v_spent >= s.monthly_budget_usd * 0.8 and v_spent - v_cost < s.monthly_budget_usd * 0.8 then
    perform core.notify_admins(u.family_id, 'ai_budget', 'AI đã dùng 80% ngân sách tháng',
      round(v_spent, 4) || ' / ' || s.monthly_budget_usd || ' USD', '/tro-ly');
  end if;
  return v_cost;
end $$;

-- Lượt giữ chỗ bị bỏ dở quá 10 phút → hết hạn (không tính tiền)
create or replace function ai.expire_reservations() returns integer
language sql security definer set search_path = '' as $$
  with x as (update ai.usage set status = 'expired', finished_at = now() where status = 'reserved' and created_at < now() - interval '10 minutes' returning 1)
  select count(*)::int from x
$$;

grant execute on function ai.status(uuid), ai.save_settings(uuid, jsonb), ai.reserve(uuid, text, integer, integer, boolean, numeric), ai.month_spent(uuid) to authenticated;
revoke execute on function ai.finalize(uuid, integer, integer, boolean, text), ai.expire_reservations() from public, anon, authenticated;
grant execute on all functions in schema ai to service_role;
grant all on all tables in schema ai to service_role;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('nha-minh-ai-expire', '*/10 * * * *', 'select ai.expire_reservations()');
  end if;
end $$;
