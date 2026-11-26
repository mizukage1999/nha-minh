-- =====================================================================
-- Migration 0005 · GIAI ĐOẠN 2 · MODULE 02 – Quản lý tài chính gia đình (schema finance)
-- Tiền tính bằng ĐỒNG (số nguyên, bigint). Chưa kết nối ngân hàng — chỉ dựng sẵn cấu trúc.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 0. Hàm dùng chung cho mọi module mới
-- ---------------------------------------------------------------------
insert into core.retention_policies values ('finance', 'Thu chi, hóa đơn, mua sắm', 90) on conflict do nothing;

-- Quyền xem / sửa một dòng có owner_id + visibility.
create or replace function core.row_visible(p_family uuid, p_owner uuid, p_vis text, p_module text) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p_family) and (
       p_owner = auth.uid()
    or (p_vis = 'family' and core.can(p_family, p_module, 'view'))
    or (p_vis = 'admins' and core.is_admin(p_family)))
$$;
create or replace function core.row_editable(p_family uuid, p_owner uuid, p_vis text, p_module text) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p_family) and (
       p_owner = auth.uid()
    or (p_vis = 'family' and core.can(p_family, p_module, 'edit'))
    or (p_vis = 'admins' and core.is_admin(p_family)))
$$;

-- Bảng con bị xóa / khôi phục cùng lô với bảng cha.
create table core.trash_children (
  parent_table text not null references core.trash_tables(table_name),
  child_table text not null references core.trash_tables(table_name),
  fk_column text not null,
  primary key (parent_table, child_table)
);
alter table core.trash_children enable row level security;
create policy trash_children_read on core.trash_children for select to authenticated using (true);
grant select on core.trash_children to authenticated;

-- Xóa vào thùng rác dùng chung (Giai đoạn 2 trở đi). Quyền:
--  bảng có owner_id: chủ dòng, hoặc người có quyền delete với dòng không riêng tư, hoặc quản trị
--  bảng con (không có owner_id): quyền delete của module.
create or replace function core.trash_rows(p_table text, p_ids uuid[], p_confirm text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_batch uuid := gen_random_uuid(); v_mod text; v_has_owner boolean; r record; v_n int := 0; v_family uuid; c record;
begin
  select module_key into v_mod from core.trash_tables where table_name = p_table;
  if v_mod is null or p_table like 'people.%' then raise exception 'Bảng không hỗ trợ' using errcode = '22023'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'Chưa chọn mục nào' using errcode = '22023'; end if;
  if array_length(p_ids, 1) > 20 and p_confirm is distinct from 'XOA HANG LOAT' then
    raise exception 'Xóa hơn 20 mục cần gõ "XOA HANG LOAT" để xác nhận' using errcode = '22023';
  end if;
  v_has_owner := exists (select 1 from information_schema.columns
    where table_schema || '.' || table_name = p_table and column_name = 'owner_id');
  for r in execute format('select to_jsonb(t) as j from %s t where id = any($1) and deleted_at is null', p_table) using p_ids loop
    v_family := (r.j ->> 'family_id')::uuid;
    if not core.is_member(v_family) then raise exception 'Không có quyền' using errcode = '42501'; end if;
    if (r.j ->> 'is_protected')::boolean then raise exception 'Mục đang được bảo vệ' using errcode = '42501'; end if;
    if v_has_owner then
      if not ((r.j ->> 'owner_id')::uuid = auth.uid() or core.is_admin(v_family)
              or ((r.j ->> 'visibility') <> 'private' and core.can(v_family, v_mod, 'delete'))) then
        raise exception 'Không có quyền xóa mục này' using errcode = '42501';
      end if;
    elsif not core.can(v_family, v_mod, 'delete') then
      raise exception 'Không có quyền xóa mục này' using errcode = '42501';
    end if;
    execute format('update %s set deleted_at = now(), deleted_by = auth.uid(), delete_batch = $1 where id = $2', p_table)
      using v_batch, (r.j ->> 'id')::uuid;
    for c in select * from core.trash_children where parent_table = p_table loop
      execute format('update %s set deleted_at = now(), deleted_by = auth.uid(), delete_batch = $1 where %I = $2 and deleted_at is null',
                     c.child_table, c.fk_column) using v_batch, (r.j ->> 'id')::uuid;
    end loop;
    v_n := v_n + 1;
  end loop;
  if v_n = 0 then raise exception 'Không có mục nào để xóa' using errcode = 'P0002'; end if;
  if v_n > 20 then
    perform core.notify_admins(v_family, 'bulk_delete', 'Có thao tác xóa hàng loạt', v_n || ' mục vừa được chuyển vào thùng rác.', '/thung-rac');
  end if;
  return v_batch;
end $$;
grant execute on function core.trash_rows(text, uuid[], text) to authenticated;
grant execute on function core.row_visible(uuid, uuid, text, text), core.row_editable(uuid, uuid, text, text) to authenticated;

-- ---------------------------------------------------------------------
-- 1. Bật module + quyền theo vai trò (con & khách KHÔNG xem tài chính)
-- ---------------------------------------------------------------------
update core.modules set enabled = true, version = '1.0.0', updated_at = now() where key in ('finance','bills','shopping');
insert into core.role_permissions (role_key, module_key, action)
select r, m, a
from unnest(array['backup_admin','adult']) r, unnest(array['finance','bills','shopping']) m,
     unnest(array['view','create','edit','delete','download','share']) a
on conflict do nothing;
-- Con được xem & đánh dấu danh sách mua sắm chung
insert into core.role_permissions values ('child','shopping','view'), ('child','shopping','edit') on conflict do nothing;

create schema if not exists finance;
grant usage on schema finance to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 2. Tài khoản (ví) và danh mục
-- ---------------------------------------------------------------------
create table finance.accounts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  kind text not null default 'cash' check (kind in ('cash','bank','ewallet','credit','savings','other')),
  opening_balance bigint not null default 0,
  sort_order integer not null default 0,
  archived boolean not null default false,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table finance.categories (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  kind text not null check (kind in ('expense','income')),
  system_key text,                              -- danh mục mặc định để module khác tìm (vd 'dien_nuoc')
  name text not null check (char_length(trim(name)) between 1 and 60),
  icon text not null default '•' check (char_length(icon) <= 8),
  sort_order integer not null default 0,
  archived boolean not null default false,
  created_by uuid, created_at timestamptz not null default now(),
  unique (family_id, system_key)
);

create or replace function finance.ensure_default_categories(p_family uuid) returns void
language sql security definer set search_path = '' as $$
  insert into finance.categories (family_id, kind, system_key, name, icon, sort_order)
  select p_family, k, sk, n, i, s from (values
    ('expense','an_uong','Ăn uống','🍜',1), ('expense','di_cho','Đi chợ','🥬',2), ('expense','dien_nuoc','Điện, nước, hóa đơn','💡',3),
    ('expense','nha_cua','Nhà cửa','🏠',4), ('expense','di_lai','Đi lại, xăng xe','🛵',5), ('expense','con_cai','Cho bé','🍼',6),
    ('expense','suc_khoe','Khám chữa bệnh, thuốc','🩺',7), ('expense','giao_duc','Học tập','📚',8), ('expense','mua_sam','Mua sắm','🛍️',9),
    ('expense','hieu_hi','Hiếu hỉ, biếu tặng','🧧',10), ('expense','giai_tri','Giải trí, du lịch','🎡',11), ('expense','tra_no','Trả nợ','↩️',12),
    ('expense','cho_muon','Cho mượn','🤝',13), ('expense','tiet_kiem','Gửi tiết kiệm','🐷',14), ('expense','khac_chi','Khác','•',99),
    ('income','luong','Lương','💼',1), ('income','thuong','Thưởng','🎁',2), ('income','kinh_doanh','Kinh doanh','📈',3),
    ('income','thu_no','Thu hồi nợ','↪️',4), ('income','vay','Vay mượn','🏦',5), ('income','duoc_cho','Được cho, tặng','🎀',6),
    ('income','khac_thu','Khác','•',99)) v(k, sk, n, i, s)
  on conflict (family_id, system_key) do nothing
$$;
select finance.ensure_default_categories(id) from core.families;

create or replace function finance.on_family_created() returns trigger
language plpgsql security definer set search_path = '' as $$
begin perform finance.ensure_default_categories(new.id); return new; end $$;
create trigger families_finance_defaults after insert on core.families for each row execute function finance.on_family_created();

-- ---------------------------------------------------------------------
-- 3. Giao dịch thu / chi / chuyển khoản
-- ---------------------------------------------------------------------
create table finance.transactions (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  kind text not null check (kind in ('expense','income','transfer')),
  amount bigint not null check (amount > 0 and amount < 100000000000),
  occurred_on date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  account_id uuid references finance.accounts(id),
  to_account_id uuid references finance.accounts(id),
  category_id uuid references finance.categories(id),
  person_id uuid references people.persons(id) on delete set null,   -- chi cho ai (vd cho bé)
  paid_by uuid references auth.users(id),                            -- ai chi / ai nhận tiền
  counterparty text check (char_length(counterparty) <= 120),        -- người nhận / người trả
  note text check (char_length(note) <= 500),
  tags text[] not null default '{}',
  receipt_file_id uuid references core.files(id) on delete set null,
  source text not null default 'manual' check (source in ('manual','offline','recurring','bill','shopping','debt','import','bank')),
  source_ref uuid,
  client_op_id uuid unique,                                          -- chống ghi trùng khi đồng bộ offline
  external_id text,                                                  -- mã giao dịch ngân hàng (tương lai)
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check ((kind = 'transfer' and to_account_id is not null and account_id is not null and category_id is null and account_id <> to_account_id)
      or (kind <> 'transfer' and to_account_id is null))
);
create index on finance.transactions (family_id, occurred_on desc) where deleted_at is null;
create index on finance.transactions (category_id) where deleted_at is null;
create unique index transactions_external on finance.transactions (account_id, external_id) where external_id is not null;

create or replace function finance.check_transaction() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_cat record;
begin
  if new.account_id is not null and not exists (select 1 from finance.accounts where id = new.account_id and family_id = new.family_id) then
    raise exception 'Tài khoản không thuộc gia đình này' using errcode = '23514'; end if;
  if new.to_account_id is not null and not exists (select 1 from finance.accounts where id = new.to_account_id and family_id = new.family_id) then
    raise exception 'Tài khoản nhận không thuộc gia đình này' using errcode = '23514'; end if;
  if new.category_id is not null then
    select * into v_cat from finance.categories where id = new.category_id;
    if v_cat.family_id is distinct from new.family_id then raise exception 'Danh mục không thuộc gia đình này' using errcode = '23514'; end if;
    if v_cat.kind <> new.kind then raise exception 'Danh mục "%" không dùng cho loại giao dịch này', v_cat.name using errcode = '23514'; end if;
  end if;
  if new.person_id is not null and not exists (select 1 from people.persons where id = new.person_id and family_id = new.family_id) then
    raise exception 'Hồ sơ không thuộc gia đình này' using errcode = '23514'; end if;
  new.note := nullif(trim(new.note), '');
  return new;
end $$;
create trigger tx_check before insert or update on finance.transactions for each row execute function finance.check_transaction();

-- ---------------------------------------------------------------------
-- 4. Ngân sách, định kỳ, tiết kiệm, nợ, tài sản, kết nối ngân hàng (dựng sẵn)
-- ---------------------------------------------------------------------
create table finance.budgets (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  category_id uuid references finance.categories(id),            -- NULL = tổng chi cả tháng
  amount bigint not null check (amount > 0),
  valid_from date not null default date_trunc('month', now())::date,
  valid_to date,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table finance.recurring (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  kind text not null check (kind in ('expense','income')),
  title text not null check (char_length(trim(title)) between 1 and 120),
  amount bigint not null check (amount > 0),
  category_id uuid references finance.categories(id),
  account_id uuid references finance.accounts(id),
  frequency text not null check (frequency in ('weekly','monthly','yearly')),
  every integer not null default 1 check (every between 1 and 24),
  next_due date not null,
  auto_create boolean not null default false,       -- false: hỏi xác nhận trước khi ghi
  active boolean not null default true,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table finance.savings_goals (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  name text not null check (char_length(trim(name)) between 1 and 120),
  target_amount bigint not null check (target_amount > 0),
  target_date date,
  note text check (char_length(note) <= 1000),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create table finance.goal_entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  goal_id uuid not null references finance.savings_goals(id) on delete cascade,
  amount bigint not null check (amount <> 0),        -- âm = rút ra
  entry_date date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  note text check (char_length(note) <= 300),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table finance.debts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  direction text not null check (direction in ('borrowed','lent')),    -- borrowed: mình nợ; lent: cho mượn
  counterparty text not null check (char_length(trim(counterparty)) between 1 and 120),
  principal bigint not null check (principal > 0),
  start_date date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  due_date date,
  note text check (char_length(note) <= 1000),
  status text not null default 'open' check (status in ('open','closed')),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create table finance.debt_payments (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  debt_id uuid not null references finance.debts(id) on delete cascade,
  amount bigint not null check (amount > 0),
  paid_on date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  note text check (char_length(note) <= 300),
  transaction_id uuid references finance.transactions(id) on delete set null,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table finance.assets (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'admins' check (visibility in ('private','admins','family')),
  name text not null check (char_length(trim(name)) between 1 and 120),
  kind text not null default 'khac' check (kind in ('nha_dat','xe','vang','tien_gui','dau_tu','khac')),
  value bigint not null check (value >= 0),
  valued_on date not null default (now() at time zone 'Asia/Ho_Chi_Minh')::date,
  note text check (char_length(note) <= 1000),
  is_protected boolean not null default false,
  version integer not null default 1,                  -- lịch sử định giá nằm trong core.record_versions
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

-- DỰNG SẴN cho kết nối ngân hàng qua API chính thức (chưa dùng). Chỉ quyền ĐỌC.
-- Tuyệt đối không có cột mật khẩu Internet Banking / PIN / OTP. Token (nếu có) nằm trong Supabase Vault,
-- ở đây chỉ lưu tên tham chiếu.
create table finance.bank_connections (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  account_id uuid not null references finance.accounts(id),
  provider text not null,
  scope text not null default 'read_only' check (scope = 'read_only'),
  vault_secret_name text,
  status text not null default 'disabled' check (status in ('disabled','active','expired','error')),
  consent_expires_at timestamptz,
  last_synced_at timestamptz,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now()
);

-- ---------------------------------------------------------------------
-- 5. Trigger chuẩn + thùng rác
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['accounts','transactions','budgets','recurring','savings_goals','goal_entries','debts','debt_payments','assets'] loop
    execute format('create trigger %I before update on finance.%I for each row execute function core.touch_and_version()', t || '_version', t);
    execute format('create trigger %I after insert or update on finance.%I for each row execute function core.audit_row(''finance'')', t || '_audit', t);
  end loop;
end $$;
insert into core.trash_tables values
  ('finance.transactions', 'finance', 'finance', 'note'),
  ('finance.accounts', 'finance', 'finance', 'name'),
  ('finance.budgets', 'finance', 'finance', 'amount'),
  ('finance.recurring', 'finance', 'finance', 'title'),
  ('finance.savings_goals', 'finance', 'finance', 'name'),
  ('finance.goal_entries', 'finance', 'finance', 'note'),
  ('finance.debts', 'finance', 'finance', 'counterparty'),
  ('finance.debt_payments', 'finance', 'finance', 'note'),
  ('finance.assets', 'finance', 'finance', 'name');
insert into core.trash_children values
  ('finance.savings_goals', 'finance.goal_entries', 'goal_id'),
  ('finance.debts', 'finance.debt_payments', 'debt_id');

-- ---------------------------------------------------------------------
-- 6. RLS
-- ---------------------------------------------------------------------
do $$
declare t text;
begin
  -- Bảng có chủ sở hữu + mức hiển thị
  foreach t in array array['accounts','transactions','recurring','savings_goals','debts','assets'] loop
    execute format('alter table finance.%I enable row level security', t);
    execute format('create policy %I on finance.%I for select to authenticated using (deleted_at is null and core.row_visible(family_id, owner_id, visibility, ''finance''))', t || '_sel', t);
    execute format('create policy %I on finance.%I for insert to authenticated with check (deleted_at is null and owner_id = auth.uid() and created_by = auth.uid() and core.can(family_id, ''finance'', ''create''))', t || '_ins', t);
    execute format('create policy %I on finance.%I for update to authenticated using (deleted_at is null and core.row_editable(family_id, owner_id, visibility, ''finance'')) with check (deleted_at is null and core.row_editable(family_id, owner_id, visibility, ''finance''))', t || '_upd', t);
  end loop;
end $$;

alter table finance.categories enable row level security;
create policy cat_sel on finance.categories for select to authenticated using (core.can(family_id, 'finance', 'view'));
create policy cat_ins on finance.categories for insert to authenticated with check (core.can(family_id, 'finance', 'create') and system_key is null);
create policy cat_upd on finance.categories for update to authenticated using (core.can(family_id, 'finance', 'edit')) with check (core.can(family_id, 'finance', 'edit'));

alter table finance.budgets enable row level security;
create policy bud_sel on finance.budgets for select to authenticated using (deleted_at is null and core.can(family_id, 'finance', 'view'));
create policy bud_ins on finance.budgets for insert to authenticated with check (deleted_at is null and created_by = auth.uid() and core.can(family_id, 'finance', 'create'));
create policy bud_upd on finance.budgets for update to authenticated using (deleted_at is null and core.can(family_id, 'finance', 'edit')) with check (deleted_at is null and core.can(family_id, 'finance', 'edit'));

-- Bảng con: theo quyền với dòng cha (RLS của bảng cha áp dụng trong truy vấn con)
alter table finance.goal_entries enable row level security;
create policy ge_sel on finance.goal_entries for select to authenticated using (deleted_at is null and exists (select 1 from finance.savings_goals g where g.id = goal_id));
create policy ge_ins on finance.goal_entries for insert to authenticated with check (deleted_at is null and created_by = auth.uid()
  and exists (select 1 from finance.savings_goals g where g.id = goal_id and g.family_id = goal_entries.family_id and core.row_editable(g.family_id, g.owner_id, g.visibility, 'finance')));
create policy ge_upd on finance.goal_entries for update to authenticated
  using (deleted_at is null and exists (select 1 from finance.savings_goals g where g.id = goal_id and core.row_editable(g.family_id, g.owner_id, g.visibility, 'finance')))
  with check (deleted_at is null);

alter table finance.debt_payments enable row level security;
create policy dp_sel on finance.debt_payments for select to authenticated using (deleted_at is null and exists (select 1 from finance.debts d where d.id = debt_id));
-- Ghi khoản trả nợ qua hàm finance.record_debt_payment (để tạo giao dịch & tự đóng khoản nợ)

alter table finance.bank_connections enable row level security;
create policy bank_sel on finance.bank_connections for select to authenticated using (core.is_admin(family_id));

grant select, insert, update on finance.accounts, finance.categories, finance.transactions, finance.budgets, finance.recurring,
  finance.savings_goals, finance.goal_entries, finance.debts, finance.assets to authenticated;
grant select on finance.debt_payments, finance.bank_connections to authenticated;
grant all on all tables in schema finance to service_role;

-- ---------------------------------------------------------------------
-- 7. Số dư, báo cáo, so sánh, gợi ý danh mục (chạy với quyền người gọi → chỉ tính dữ liệu được xem)
-- ---------------------------------------------------------------------
create or replace function finance.account_balances(p_family uuid)
returns table (account_id uuid, name text, kind text, balance bigint)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.name, a.kind, a.opening_balance + coalesce(sum(
           case when t.kind = 'income' and t.account_id = a.id then t.amount
                when t.kind = 'expense' and t.account_id = a.id then -t.amount
                when t.kind = 'transfer' and t.account_id = a.id then -t.amount
                when t.kind = 'transfer' and t.to_account_id = a.id then t.amount else 0 end), 0)::bigint
  from finance.accounts a
  left join finance.transactions t on t.family_id = a.family_id and (t.account_id = a.id or t.to_account_id = a.id)
  where a.family_id = p_family and not a.archived
  group by a.id order by a.sort_order, a.name
$$;

-- Tổng thu / chi theo ngày | tuần | tháng | quý | năm
create or replace function finance.summary(p_family uuid, p_from date, p_to date, p_grain text default 'month')
returns table (period_start date, income bigint, expense bigint, net bigint, tx_count integer)
language sql stable security invoker set search_path = '' as $$
  select date_trunc(p_grain, t.occurred_on)::date,
         coalesce(sum(t.amount) filter (where t.kind = 'income'), 0)::bigint,
         coalesce(sum(t.amount) filter (where t.kind = 'expense'), 0)::bigint,
         (coalesce(sum(t.amount) filter (where t.kind = 'income'), 0) - coalesce(sum(t.amount) filter (where t.kind = 'expense'), 0))::bigint,
         count(*)::integer
  from finance.transactions t
  where t.family_id = p_family and t.occurred_on between p_from and p_to and t.kind <> 'transfer'
    and p_grain in ('day','week','month','quarter','year')
  group by 1 order by 1
$$;

create or replace function finance.by_category(p_family uuid, p_from date, p_to date, p_kind text default 'expense')
returns table (category_id uuid, name text, icon text, total bigint, tx_count integer)
language sql stable security invoker set search_path = '' as $$
  select c.id, coalesce(c.name, 'Chưa phân loại'), coalesce(c.icon, '•'), sum(t.amount)::bigint, count(*)::integer
  from finance.transactions t left join finance.categories c on c.id = t.category_id
  where t.family_id = p_family and t.kind = p_kind and t.occurred_on between p_from and p_to
  group by c.id, c.name, c.icon order by 4 desc
$$;

-- So sánh tháng này với tháng trước và trung bình 3 tháng trước; đánh dấu khoản tăng bất thường.
create or replace function finance.month_compare(p_family uuid, p_month date)
returns table (category_id uuid, name text, icon text, this_month bigint, last_month bigint, avg_3m bigint, change_pct integer, is_spike boolean)
language sql stable security invoker set search_path = '' as $$
  with m as (select date_trunc('month', p_month)::date as m0),
  agg as (
    select t.category_id,
      sum(t.amount) filter (where t.occurred_on >= m0 and t.occurred_on < (m0 + interval '1 month')) as cur,
      sum(t.amount) filter (where t.occurred_on >= (m0 - interval '1 month') and t.occurred_on < m0) as prev,
      sum(t.amount) filter (where t.occurred_on >= (m0 - interval '3 months') and t.occurred_on < m0) / 3.0 as avg3
    from finance.transactions t, m
    where t.family_id = p_family and t.kind = 'expense' and t.occurred_on >= (m0 - interval '3 months') and t.occurred_on < (m0 + interval '1 month')
    group by t.category_id)
  select a.category_id, coalesce(c.name, 'Chưa phân loại'), coalesce(c.icon, '•'),
         coalesce(a.cur, 0)::bigint, coalesce(a.prev, 0)::bigint, coalesce(round(a.avg3), 0)::bigint,
         case when coalesce(a.avg3, 0) > 0 then round((coalesce(a.cur, 0) - a.avg3) * 100 / a.avg3)::integer end,
         coalesce(a.cur, 0) > coalesce(a.avg3, 0) * 1.3 and coalesce(a.cur, 0) - coalesce(a.avg3, 0) >= 200000 and coalesce(a.avg3, 0) > 0
  from agg a left join finance.categories c on c.id = a.category_id
  order by coalesce(a.cur, 0) desc
$$;

-- Tình hình ngân sách của một tháng
create or replace function finance.budget_status(p_family uuid, p_month date)
returns table (budget_id uuid, category_id uuid, name text, icon text, budget bigint, spent bigint)
language sql stable security invoker set search_path = '' as $$
  with m as (select date_trunc('month', p_month)::date as m0)
  select b.id, b.category_id, coalesce(c.name, 'Tổng chi cả tháng'), coalesce(c.icon, 'Σ'), b.amount,
         coalesce((select sum(t.amount) from finance.transactions t
                   where t.family_id = p_family and t.kind = 'expense'
                     and t.occurred_on >= m0 and t.occurred_on < m0 + interval '1 month'
                     and (b.category_id is null or t.category_id = b.category_id)), 0)::bigint
  from finance.budgets b cross join m left join finance.categories c on c.id = b.category_id
  where b.family_id = p_family and b.valid_from <= m0 and (b.valid_to is null or b.valid_to >= m0)
$$;

-- Gợi ý danh mục từ ghi chú, dựa trên các giao dịch cũ (không dùng AI, không tốn phí).
create or replace function finance.suggest_category(p_family uuid, p_note text, p_kind text default 'expense')
returns table (category_id uuid, score integer)
language sql stable security invoker set search_path = '' as $$
  with words as (select distinct w from regexp_split_to_table(lower(coalesce(p_note, '')), '[^[:alnum:]]+') w where length(w) >= 2)
  select t.category_id, count(*)::integer
  from finance.transactions t, words
  where t.family_id = p_family and t.kind = p_kind and t.category_id is not null
    and lower(coalesce(t.note, '')) ~ ('(^|[^[:alnum:]])' || words.w || '($|[^[:alnum:]])')
    and t.occurred_on > (now() - interval '1 year')::date
  group by t.category_id order by 2 desc limit 3
$$;

create or replace function finance.net_worth(p_family uuid)
returns table (accounts bigint, assets bigint, debts_owed bigint, loans_receivable bigint, net bigint)
language sql stable security invoker set search_path = '' as $$
  with a as (select coalesce(sum(balance), 0) v from finance.account_balances(p_family)),
       s as (select coalesce(sum(value), 0) v from finance.assets where family_id = p_family),
       d as (select coalesce(sum(case when direction = 'borrowed' then rem end), 0) owed,
                    coalesce(sum(case when direction = 'lent' then rem end), 0) recv
             from (select d.direction, d.principal - coalesce((select sum(p.amount) from finance.debt_payments p where p.debt_id = d.id), 0) rem
                   from finance.debts d where d.family_id = p_family and d.status = 'open') x)
  select a.v::bigint, s.v::bigint, d.owed::bigint, d.recv::bigint, (a.v + s.v - d.owed + d.recv)::bigint from a, s, d
$$;

-- ---------------------------------------------------------------------
-- 8. Nợ: ghi một lần trả (tùy chọn tạo giao dịch), tự đóng khi trả đủ
-- ---------------------------------------------------------------------
create or replace function finance.record_debt_payment(p_debt uuid, p_amount bigint, p_paid_on date default null, p_account uuid default null,
  p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare d record; v_tx uuid; v_id uuid; v_rem bigint; v_cat uuid;
begin
  select * into d from finance.debts where id = p_debt and deleted_at is null for update;
  if d.id is null or not core.row_editable(d.family_id, d.owner_id, d.visibility, 'finance') then
    raise exception 'Không có quyền ghi khoản trả này' using errcode = '42501'; end if;
  if p_amount <= 0 then raise exception 'Số tiền phải lớn hơn 0' using errcode = '22023'; end if;
  v_rem := d.principal - coalesce((select sum(amount) from finance.debt_payments where debt_id = p_debt and deleted_at is null), 0);
  if p_amount > v_rem then raise exception 'Số tiền vượt số còn lại (% đ)', v_rem using errcode = '22023'; end if;
  if p_account is not null then
    select id into v_cat from finance.categories where family_id = d.family_id
      and system_key = case when d.direction = 'borrowed' then 'tra_no' else 'thu_no' end;
    insert into finance.transactions (family_id, owner_id, visibility, kind, amount, occurred_on, account_id, category_id, counterparty, note, source, source_ref, created_by)
    values (d.family_id, auth.uid(), d.visibility, case when d.direction = 'borrowed' then 'expense' else 'income' end, p_amount,
            coalesce(p_paid_on, current_date), p_account, v_cat, d.counterparty,
            coalesce(p_note, case when d.direction = 'borrowed' then 'Trả nợ ' else 'Thu nợ ' end || d.counterparty), 'debt', d.id, auth.uid())
    returning id into v_tx;
  end if;
  insert into finance.debt_payments (family_id, debt_id, amount, paid_on, note, transaction_id, created_by)
  values (d.family_id, p_debt, p_amount, coalesce(p_paid_on, current_date), p_note, v_tx, auth.uid()) returning id into v_id;
  if p_amount = v_rem then update finance.debts set status = 'closed' where id = p_debt; end if;
  return v_id;
end $$;

-- ---------------------------------------------------------------------
-- 9. Chi tiêu định kỳ: xác nhận / bỏ qua kỳ; job hằng ngày tự tạo hoặc nhắc xác nhận
-- ---------------------------------------------------------------------
create or replace function finance.advance_date(p_date date, p_freq text, p_every int) returns date
language sql immutable as $$
  select (case p_freq when 'weekly' then p_date + make_interval(weeks => p_every)
                      when 'monthly' then p_date + make_interval(months => p_every)
                      else p_date + make_interval(years => p_every) end)::date
$$;

create or replace function finance.confirm_recurring(p_id uuid, p_amount bigint default null, p_on date default null,
  p_skip boolean default false) returns uuid
language plpgsql security definer set search_path = '' as $$
declare r record; v_tx uuid;
begin
  select * into r from finance.recurring where id = p_id and deleted_at is null and active for update;
  if r.id is null or not core.row_editable(r.family_id, r.owner_id, r.visibility, 'finance') then
    raise exception 'Không có quyền' using errcode = '42501'; end if;
  if not p_skip then
    insert into finance.transactions (family_id, owner_id, visibility, kind, amount, occurred_on, account_id, category_id, note, source, source_ref, created_by)
    values (r.family_id, auth.uid(), r.visibility, r.kind, coalesce(p_amount, r.amount), coalesce(p_on, r.next_due), r.account_id, r.category_id,
            r.title, 'recurring', r.id, auth.uid()) returning id into v_tx;
  end if;
  update finance.recurring set next_due = finance.advance_date(next_due, frequency, every) where id = p_id;
  return v_tx;
end $$;

create or replace function finance.process_recurring(p_today date default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_today date := coalesce(p_today, (now() at time zone 'Asia/Ho_Chi_Minh')::date); r record; v_n int := 0;
begin
  for r in select * from finance.recurring where active and deleted_at is null and next_due <= v_today loop
    if r.auto_create then
      -- Bù đủ các kỳ đã đến hạn (tối đa 12 kỳ một lần chạy)
      for i in 1..12 loop
        exit when r.next_due > v_today;
        insert into finance.transactions (family_id, owner_id, visibility, kind, amount, occurred_on, account_id, category_id, note, source, source_ref, created_by)
        values (r.family_id, r.owner_id, r.visibility, r.kind, r.amount, r.next_due, r.account_id, r.category_id, r.title, 'recurring', r.id, r.owner_id);
        r.next_due := finance.advance_date(r.next_due, r.frequency, r.every);
        v_n := v_n + 1;
      end loop;
      update finance.recurring set next_due = r.next_due where id = r.id;
    else
      perform core.notify(r.owner_id, r.family_id, 'recurring_due', 'Cần xác nhận: ' || r.title,
        to_char(r.amount, 'FM999G999G999G999') || ' đ · đến hạn ' || to_char(r.next_due, 'DD/MM/YYYY'), '/tai-chinh', 'recurring:' || r.id || ':' || r.next_due);
    end if;
  end loop;
  return v_n;
end $$;
revoke execute on function finance.process_recurring(date) from public, anon, authenticated;

grant execute on all functions in schema finance to authenticated, service_role;
revoke execute on function finance.process_recurring(date) from authenticated;
revoke execute on function finance.ensure_default_categories(uuid) from authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('nha-minh-recurring', '5 0 * * *', 'select finance.process_recurring()');   -- 07:05 giờ VN
  end if;
end $$;
