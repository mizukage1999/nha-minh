-- =====================================================================
-- Migration 0006 · MODULE 03 – Hóa đơn sinh hoạt (schema bills) · MODULE 14 – Mua sắm (schema shopping)
-- =====================================================================
create schema if not exists bills;
create schema if not exists shopping;
grant usage on schema bills, shopping to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1. Hóa đơn: mỗi "khoản" (điện nhà, nước nhà, internet...) có nhiều kỳ
-- ---------------------------------------------------------------------
create table bills.utility_accounts (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  kind text not null check (kind in ('dien','nuoc','internet','gas','dien_thoai','truyen_hinh','phi_chung_cu','hoc_phi','bao_hiem','khac')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  provider text check (char_length(provider) <= 120),
  customer_code text check (char_length(customer_code) <= 60),
  usage_unit text check (char_length(usage_unit) <= 10),        -- kWh, m³, GB...
  due_day smallint check (due_day between 1 and 31),
  remind_days_before smallint not null default 3 check (remind_days_before between 0 and 30),
  default_account_id uuid references finance.accounts(id),
  archived boolean not null default false,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table bills.periods (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  utility_id uuid not null references bills.utility_accounts(id) on delete cascade,
  period_month date not null check (extract(day from period_month) = 1),   -- tháng của hóa đơn (ngày 1)
  amount bigint not null check (amount > 0),
  usage numeric(12, 2) check (usage >= 0),
  due_date date,
  paid_on date,
  transaction_id uuid references finance.transactions(id) on delete set null,
  receipt_file_id uuid references core.files(id) on delete set null,
  note text check (char_length(note) <= 500),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create unique index bill_period_unique on bills.periods (utility_id, period_month) where deleted_at is null;

create or replace function bills.check_period() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from bills.utility_accounts where id = new.utility_id and family_id = new.family_id) then
    raise exception 'Khoản hóa đơn không thuộc gia đình này' using errcode = '23514'; end if;
  return new;
end $$;
create trigger period_check before insert or update on bills.periods for each row execute function bills.check_period();

-- ---------------------------------------------------------------------
-- 2. Mua sắm
-- ---------------------------------------------------------------------
create table shopping.lists (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  name text not null check (char_length(trim(name)) between 1 and 80),
  status text not null default 'open' check (status in ('open','done')),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table shopping.items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  list_id uuid not null references shopping.lists(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 120),
  quantity numeric(10, 2) not null default 1 check (quantity > 0),
  unit text check (char_length(unit) <= 20),
  expected_price bigint check (expected_price >= 0),      -- giá dự kiến (cả số lượng)
  actual_price bigint check (actual_price >= 0),          -- giá thực tế (cả số lượng)
  for_baby boolean not null default false,
  proposed_by uuid references auth.users(id) default auth.uid(),
  assigned_to uuid references auth.users(id),
  bought boolean not null default false,
  bought_at timestamptz,
  bought_by uuid references auth.users(id),
  transaction_id uuid references finance.transactions(id) on delete set null,
  note text check (char_length(note) <= 300),
  sort_order integer not null default 0,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create index on shopping.items (list_id) where deleted_at is null;
create index on shopping.items (family_id, lower(name)) where bought;

create or replace function shopping.check_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from shopping.lists where id = new.list_id and family_id = new.family_id) then
    raise exception 'Danh sách không thuộc gia đình này' using errcode = '23514'; end if;
  return new;
end $$;
create trigger item_check before insert or update on shopping.items for each row execute function shopping.check_item();

-- ---------------------------------------------------------------------
-- 3. Trigger chuẩn, thùng rác, RLS
-- ---------------------------------------------------------------------
create trigger ua_version before update on bills.utility_accounts for each row execute function core.touch_and_version();
create trigger ua_audit after insert or update on bills.utility_accounts for each row execute function core.audit_row('bills');
create trigger bp_version before update on bills.periods for each row execute function core.touch_and_version();
create trigger bp_audit after insert or update on bills.periods for each row execute function core.audit_row('bills');
create trigger sl_version before update on shopping.lists for each row execute function core.touch_and_version();
create trigger sl_audit after insert or update on shopping.lists for each row execute function core.audit_row('shopping');
create trigger si_version before update on shopping.items for each row execute function core.touch_and_version();
create trigger si_audit after insert or update on shopping.items for each row execute function core.audit_row('shopping');

insert into core.trash_tables values
  ('bills.utility_accounts', 'bills', 'finance', 'name'),
  ('bills.periods', 'bills', 'finance', 'note'),
  ('shopping.lists', 'shopping', 'finance', 'name'),
  ('shopping.items', 'shopping', 'finance', 'name');
insert into core.trash_children values
  ('bills.utility_accounts', 'bills.periods', 'utility_id'),
  ('shopping.lists', 'shopping.items', 'list_id');

alter table bills.utility_accounts enable row level security;
create policy ua_sel on bills.utility_accounts for select to authenticated using (deleted_at is null and core.row_visible(family_id, owner_id, visibility, 'bills'));
create policy ua_ins on bills.utility_accounts for insert to authenticated with check (deleted_at is null and owner_id = auth.uid() and created_by = auth.uid() and core.can(family_id, 'bills', 'create'));
create policy ua_upd on bills.utility_accounts for update to authenticated using (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'bills')) with check (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'bills'));

alter table bills.periods enable row level security;
create policy bp_sel on bills.periods for select to authenticated using (deleted_at is null and exists (select 1 from bills.utility_accounts u where u.id = utility_id));
create policy bp_ins on bills.periods for insert to authenticated with check (deleted_at is null and created_by = auth.uid() and core.can(family_id, 'bills', 'create')
  and exists (select 1 from bills.utility_accounts u where u.id = utility_id));
create policy bp_upd on bills.periods for update to authenticated
  using (deleted_at is null and core.can(family_id, 'bills', 'edit') and exists (select 1 from bills.utility_accounts u where u.id = utility_id))
  with check (deleted_at is null and core.can(family_id, 'bills', 'edit'));

alter table shopping.lists enable row level security;
create policy sl_sel on shopping.lists for select to authenticated using (deleted_at is null and core.row_visible(family_id, owner_id, visibility, 'shopping'));
create policy sl_ins on shopping.lists for insert to authenticated with check (deleted_at is null and owner_id = auth.uid() and created_by = auth.uid() and core.can(family_id, 'shopping', 'create'));
create policy sl_upd on shopping.lists for update to authenticated using (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'shopping')) with check (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'shopping'));

alter table shopping.items enable row level security;
create policy si_sel on shopping.items for select to authenticated using (deleted_at is null and exists (select 1 from shopping.lists l where l.id = list_id));
create policy si_ins on shopping.items for insert to authenticated with check (deleted_at is null and created_by = auth.uid()
  and (core.can(family_id, 'shopping', 'create') or core.can(family_id, 'shopping', 'edit'))
  and exists (select 1 from shopping.lists l where l.id = list_id));
-- Đánh dấu đã mua: được phép cho người có quyền sửa (kể cả con); ghi giao dịch dùng shopping.mark_bought
create policy si_upd on shopping.items for update to authenticated
  using (deleted_at is null and core.can(family_id, 'shopping', 'edit') and exists (select 1 from shopping.lists l where l.id = list_id))
  with check (deleted_at is null and core.can(family_id, 'shopping', 'edit'));

grant select, insert, update on bills.utility_accounts, bills.periods, shopping.lists, shopping.items to authenticated;
grant all on all tables in schema bills, shopping to service_role;

-- ---------------------------------------------------------------------
-- 4. Hóa đơn: thanh toán → giao dịch chi; thống kê; phát hiện tăng bất thường; nhắc hạn
-- ---------------------------------------------------------------------
create or replace function bills.mark_paid(p_period uuid, p_account uuid, p_paid_on date default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare p record; u record; v_tx uuid; v_cat uuid;
begin
  select * into p from bills.periods where id = p_period and deleted_at is null for update;
  if p.id is null then raise exception 'Không tìm thấy kỳ hóa đơn' using errcode = 'P0002'; end if;
  select * into u from bills.utility_accounts where id = p.utility_id;
  if not core.row_visible(u.family_id, u.owner_id, u.visibility, 'bills') or not core.can(p.family_id, 'bills', 'edit')
     or not core.can(p.family_id, 'finance', 'create') then
    raise exception 'Không có quyền thanh toán hóa đơn này' using errcode = '42501'; end if;
  if p.paid_on is not null then raise exception 'Kỳ này đã thanh toán ngày %', to_char(p.paid_on, 'DD/MM/YYYY') using errcode = '22023'; end if;
  if p_account is not null then
    select id into v_cat from finance.categories where family_id = p.family_id and system_key = 'dien_nuoc';
    insert into finance.transactions (family_id, owner_id, visibility, kind, amount, occurred_on, account_id, category_id,
      counterparty, note, receipt_file_id, source, source_ref, created_by)
    values (p.family_id, auth.uid(), u.visibility, 'expense', p.amount, coalesce(p_paid_on, (now() at time zone 'Asia/Ho_Chi_Minh')::date),
      p_account, v_cat, u.provider, u.name || ' tháng ' || to_char(p.period_month, 'MM/YYYY'), p.receipt_file_id, 'bill', p.id, auth.uid())
    returning id into v_tx;
  end if;
  update bills.periods set paid_on = coalesce(p_paid_on, (now() at time zone 'Asia/Ho_Chi_Minh')::date), transaction_id = v_tx where id = p_period;
  return v_tx;
end $$;

-- Các kỳ kèm so sánh: tăng bao nhiêu so với kỳ trước và so với trung bình 3 kỳ trước.
create or replace function bills.period_trends(p_family uuid, p_months int default 12)
returns table (period_id uuid, utility_id uuid, utility_name text, kind text, period_month date, amount bigint, usage numeric,
               due_date date, paid_on date, prev_amount bigint, avg_prev3 bigint, change_pct integer, is_spike boolean, status text)
language sql stable security invoker set search_path = '' as $$
  with p as (
    select bp.*, u.name, u.kind,
      lag(bp.amount) over w as prev,
      avg(bp.amount) over (partition by bp.utility_id order by bp.period_month rows between 3 preceding and 1 preceding) as avg3
    from bills.periods bp join bills.utility_accounts u on u.id = bp.utility_id
    where bp.family_id = p_family
    window w as (partition by bp.utility_id order by bp.period_month))
  select id, utility_id, name, kind, period_month, amount, usage, due_date, paid_on, prev::bigint, round(avg3)::bigint,
         case when avg3 > 0 then round((amount - avg3) * 100 / avg3)::integer end,
         avg3 > 0 and amount > avg3 * 1.3,
         case when paid_on is not null then 'paid'
              when due_date is not null and due_date < (now() at time zone 'Asia/Ho_Chi_Minh')::date then 'overdue'
              else 'unpaid' end
  from p
  where period_month >= (date_trunc('month', now()) - make_interval(months => p_months))::date
  order by period_month desc, name
$$;

create or replace function bills.queue_due_reminders(p_today date default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_today date := coalesce(p_today, (now() at time zone 'Asia/Ho_Chi_Minh')::date); r record; m record; v_n int := 0;
begin
  for r in select bp.*, u.name, u.owner_id, u.visibility, u.remind_days_before from bills.periods bp
           join bills.utility_accounts u on u.id = bp.utility_id
           where bp.deleted_at is null and u.deleted_at is null and bp.paid_on is null and bp.due_date is not null
             and (bp.due_date - v_today in (u.remind_days_before, 0) or bp.due_date - v_today in (-1, -7)) loop
    for m in select user_id from core.memberships where family_id = r.family_id and status = 'active' loop
      perform set_config('request.jwt.claims', jsonb_build_object('sub', m.user_id, 'role', 'authenticated', 'aal', 'aal1')::text, true);
      if core.row_visible(r.family_id, r.owner_id, r.visibility, 'bills') then
        perform core.notify(m.user_id, r.family_id, 'bill_due',
          case when r.due_date < v_today then 'Quá hạn: ' when r.due_date = v_today then 'Hôm nay đến hạn: ' else 'Sắp đến hạn: ' end
            || r.name || ' tháng ' || to_char(r.period_month, 'MM/YYYY'),
          to_char(r.amount, 'FM999G999G999G999') || ' đ · hạn ' || to_char(r.due_date, 'DD/MM/YYYY'), '/hoa-don',
          'bill:' || r.id || ':' || (r.due_date - v_today));
        v_n := v_n + 1;
      end if;
    end loop;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return v_n;
end $$;
revoke execute on function bills.queue_due_reminders(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 5. Mua sắm: đánh dấu đã mua → (tùy chọn) ghi một giao dịch chi cho cả lượt mua
-- ---------------------------------------------------------------------
create or replace function shopping.mark_bought(p_items uuid[], p_prices bigint[], p_account uuid default null,
  p_on date default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_family uuid; v_total bigint := 0; v_tx uuid; v_names text; v_cat uuid; v_baby boolean; i int; it record;
begin
  if coalesce(array_length(p_items, 1), 0) = 0 or array_length(p_items, 1) <> array_length(p_prices, 1) then
    raise exception 'Danh sách món và giá không khớp' using errcode = '22023'; end if;
  for i in 1..array_length(p_items, 1) loop
    select si.*, l.owner_id as l_owner, l.visibility as l_vis into it from shopping.items si join shopping.lists l on l.id = si.list_id
      where si.id = p_items[i] and si.deleted_at is null and l.deleted_at is null for update of si;
    if it.id is null or not core.row_visible(it.family_id, it.l_owner, it.l_vis, 'shopping') or not core.can(it.family_id, 'shopping', 'edit') then
      raise exception 'Không có quyền với món này' using errcode = '42501'; end if;
    if v_family is not null and v_family <> it.family_id then raise exception 'Các món phải cùng gia đình' using errcode = '22023'; end if;
    if p_prices[i] is null or p_prices[i] < 0 then raise exception 'Giá không hợp lệ' using errcode = '22023'; end if;
    v_family := it.family_id;
    v_total := v_total + p_prices[i];
    v_names := coalesce(v_names || ', ', '') || it.name;
    v_baby := coalesce(v_baby, true) and it.for_baby;
    update shopping.items set bought = true, bought_at = now(), bought_by = auth.uid(), actual_price = p_prices[i] where id = it.id;
  end loop;
  if p_account is not null and v_total > 0 then
    if not core.can(v_family, 'finance', 'create') then raise exception 'Cần quyền tài chính để ghi khoản chi' using errcode = '42501'; end if;
    select id into v_cat from finance.categories where family_id = v_family and system_key = case when v_baby then 'con_cai' else 'mua_sam' end;
    insert into finance.transactions (family_id, owner_id, kind, amount, occurred_on, account_id, category_id, note, source, created_by)
    values (v_family, auth.uid(), 'expense', v_total, coalesce(p_on, (now() at time zone 'Asia/Ho_Chi_Minh')::date), p_account, v_cat,
            left('Mua: ' || v_names, 500), 'shopping', auth.uid())
    returning id into v_tx;
    update shopping.items set transaction_id = v_tx where id = any(p_items);
  end if;
  return v_tx;
end $$;

-- Lịch sử giá một món (theo tên, không phân biệt hoa thường) — theo dõi giá đồ dùng cho bé, đồ gia đình.
create or replace function shopping.price_history(p_family uuid, p_name text)
returns table (bought_at timestamptz, quantity numeric, unit text, actual_price bigint, unit_price bigint, list_name text)
language sql stable security invoker set search_path = '' as $$
  select i.bought_at, i.quantity, i.unit, i.actual_price, round(i.actual_price / i.quantity)::bigint, l.name
  from shopping.items i join shopping.lists l on l.id = i.list_id
  where i.family_id = p_family and i.bought and i.actual_price is not null and lower(trim(i.name)) = lower(trim(p_name))
  order by i.bought_at desc limit 50
$$;

grant execute on all functions in schema bills, shopping to authenticated, service_role;
revoke execute on function bills.queue_due_reminders(date) from authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('nha-minh-bill-reminders', '10 0 * * *', 'select bills.queue_due_reminders()');   -- 07:10 giờ VN
  end if;
end $$;
