-- =====================================================================
-- Migration 0014 · PHÂN QUYỀN HIỂN THỊ THEO TỪNG THÀNH VIÊN (docs/PHAN-QUYEN.md)
--  1. Mức quyền "summary" (tài chính: xem tổng quan) + quyền riêng từng thành viên (cho phép / chặn)
--  2. Khóa cứng 6 module với trẻ em và khách — không cấp được bằng bất kỳ cách nào
--  3. Mức hiển thị mới "adults" (người lớn) — trẻ em không thấy
--  4. Tệp đính kèm đi theo bản ghi chứa nó (vá lỗ: trước đây tệp "Cả nhà" ai cũng liệt kê được)
--  5. Chia sẻ riêng từng bản ghi cho từng người + thu hồi
--  6. Xác thực lại (≤ 10 phút) trước khi xem số giấy tờ / mở tệp giấy tờ được bảo vệ
--  7. Thông báo đẩy về tài chính, giấy tờ, sức khỏe không lộ nội dung trên màn hình khóa
--  8. Màn hình quản lý quyền: quyền thực tế từng người, danh sách chia sẻ, lịch sử
-- KHÔNG đổi mức hiển thị của dữ liệu đã có.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Mức quyền & quyền riêng từng thành viên
-- ---------------------------------------------------------------------
alter table core.role_permissions drop constraint role_permissions_action_check;
alter table core.role_permissions add constraint role_permissions_action_check
  check (action in ('summary','view','create','edit','delete','download','share'));

create table core.member_permissions (
  family_id uuid not null references core.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  module_key text not null references core.modules(key),
  action text not null check (action in ('summary','view','create','edit','delete','download','share')),
  effect text not null check (effect in ('allow','deny')),
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  primary key (family_id, user_id, module_key, action)
);
alter table core.member_permissions enable row level security;
create policy member_perm_read on core.member_permissions for select to authenticated
  using (user_id = auth.uid() or core.is_admin(family_id));
grant select on core.member_permissions to authenticated;
grant all on core.member_permissions to service_role;

-- Module khóa cứng với trẻ em và khách.
create or replace function core.child_locked(p_module text) returns boolean
language sql immutable set search_path = '' as $$
  select p_module in ('finance','bills','documents','vault','health','assistant')
$$;

create or replace function core.is_adult(p_family uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(core.my_role(p_family) in ('owner','admin','backup_admin','adult'), false)
$$;

-- Quyền của MỘT người dùng bất kỳ (không tính quyền quản trị) — dùng chung cho can() và màn hình quản lý quyền.
create or replace function core.can_user(p_family uuid, p_user uuid, p_module text, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  with me as (select m.role_key from core.memberships m
              where m.family_id = p_family and m.user_id = p_user and m.status = 'active'),
  g as (
    select a,
      exists (select 1 from me join core.role_permissions rp on rp.role_key = me.role_key and rp.module_key = p_module and rp.action = a)
      or exists (select 1 from core.member_permissions mp where mp.family_id = p_family and mp.user_id = p_user
                   and mp.module_key = p_module and mp.action = a and mp.effect = 'allow') as granted,
      exists (select 1 from core.member_permissions mp where mp.family_id = p_family and mp.user_id = p_user
                   and mp.module_key = p_module and mp.action = a and mp.effect = 'deny') as denied
    from (select distinct x from unnest(array[p_action, 'view']) x) d(a))
  select exists (select 1 from me)
    and not ((select role_key from me) in ('child','guest') and core.child_locked(p_module))
    and exists (select 1 from core.modules mo where mo.key = p_module and mo.enabled)
    and (
      (select granted and not denied from g where a = p_action)
      -- "Xem chi tiết" bao gồm "Xem tổng quan"
      or (p_action = 'summary' and (select granted and not denied from g where a = 'view')))
$$;
revoke execute on function core.can_user(uuid, uuid, text, text) from public, anon, authenticated;

create or replace function core.can(p_family uuid, p_module text, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select case
    when core.my_role(p_family) is null then false
    when core.my_role(p_family) in ('child','guest') and core.child_locked(p_module) then false
    when core.is_admin(p_family) then true
    else core.can_user(p_family, auth.uid(), p_module, p_action) end
$$;

create or replace function core.my_permissions(p_family uuid) returns table (module_key text, action text)
language sql stable security definer set search_path = '' as $$
  select m.key, a.action
  from core.modules m cross join unnest(array['summary','view','create','edit','delete','download','share']) a(action)
  where m.enabled and core.can(p_family, m.key, a.action)
$$;

-- Đổi quyền mặc định theo vai trò (chủ hệ thống, đăng nhập 2 lớp). Không cấp được module khóa cứng cho trẻ em / khách.
create or replace function core.set_role_permission(p_family uuid, p_role text, p_module text, p_action text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if core.my_role(p_family) is distinct from 'owner' or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Chỉ chủ hệ thống (đăng nhập 2 lớp) mới đổi phân quyền' using errcode = '42501'; end if;
  if p_role not in ('backup_admin','adult','child','guest') then raise exception 'Không đổi quyền của vai trò này' using errcode = '22023'; end if;
  if not exists (select 1 from core.modules where key = p_module) then raise exception 'Module không tồn tại' using errcode = '22023'; end if;
  if p_action not in ('summary','view','create','edit','delete','download','share') then raise exception 'Quyền không hợp lệ' using errcode = '22023'; end if;
  if p_on and p_role in ('child','guest') and core.child_locked(p_module) then
    raise exception 'Module này bị khóa với trẻ em và khách' using errcode = '42501'; end if;
  if p_on and p_role = 'guest' and p_action in ('delete','share') then raise exception 'Khách không được xóa hay chia sẻ' using errcode = '42501'; end if;
  if p_on then
    insert into core.role_permissions values (p_role, p_module, p_action) on conflict do nothing;
  else
    delete from core.role_permissions where role_key = p_role and module_key = p_module and action = p_action;
  end if;
  perform core.write_log(p_family, case when p_on then 'grant' else 'revoke' end, 'core', 'core.role_permissions', null,
    jsonb_build_object('role', p_role, 'module', p_module, 'action', p_action));
  perform core.notify_admins(p_family, 'security', 'Phân quyền đã thay đổi',
    (case when p_on then 'Cấp ' else 'Bỏ ' end) || p_action || ' · ' || p_module || ' cho vai trò ' || p_role, '/phan-quyen');
end $$;

-- Quyền riêng từng thành viên: 'allow' | 'deny' | null (về mặc định của vai trò). Quản trị viên đăng nhập 2 lớp.
create or replace function core.set_member_permission(p_family uuid, p_user uuid, p_module text, p_action text, p_effect text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_role text; v_name text;
begin
  if not core.is_admin(p_family) then raise exception 'Chỉ quản trị viên (đăng nhập 2 lớp) mới cấp quyền' using errcode = '42501'; end if;
  select role_key, display_name into v_role, v_name from core.memberships
  where family_id = p_family and user_id = p_user and status in ('active','invited','suspended');
  if v_role is null then raise exception 'Không tìm thấy thành viên' using errcode = 'P0002'; end if;
  if v_role in ('owner','admin') then raise exception 'Quản trị viên đã có toàn quyền — không đặt quyền riêng' using errcode = '22023'; end if;
  if not exists (select 1 from core.modules where key = p_module) then raise exception 'Module không tồn tại' using errcode = '22023'; end if;
  if p_action not in ('summary','view','create','edit','delete','download','share') then raise exception 'Quyền không hợp lệ' using errcode = '22023'; end if;
  if p_effect is not null and p_effect not in ('allow','deny') then raise exception 'Giá trị không hợp lệ' using errcode = '22023'; end if;
  if p_effect = 'allow' and v_role in ('child','guest') and core.child_locked(p_module) then
    raise exception 'Module này bị khóa với trẻ em và khách' using errcode = '42501'; end if;
  if p_effect = 'allow' and v_role = 'guest' and p_action in ('delete','share') then
    raise exception 'Khách không được xóa hay chia sẻ' using errcode = '42501'; end if;
  if p_effect is null then
    delete from core.member_permissions where family_id = p_family and user_id = p_user and module_key = p_module and action = p_action;
  else
    insert into core.member_permissions (family_id, user_id, module_key, action, effect)
    values (p_family, p_user, p_module, p_action, p_effect)
    on conflict (family_id, user_id, module_key, action) do update set effect = excluded.effect, created_by = auth.uid(), created_at = now();
  end if;
  perform core.write_log(p_family, 'member_permission', 'core', 'core.member_permissions', null,
    jsonb_build_object('user', p_user, 'name', v_name, 'module', p_module, 'action', p_action, 'effect', coalesce(p_effect, 'default')));
  perform core.notify(p_user, p_family, 'role_changed', 'Quyền của bạn đã thay đổi',
    'Quản trị viên vừa điều chỉnh quyền của bạn. Mở ứng dụng để xem.', '/', null);
end $$;
grant execute on function core.set_member_permission(uuid, uuid, text, text, text) to authenticated;

-- Quyền THỰC TẾ của từng thành viên × module — cho màn hình quản lý quyền (chỉ quản trị viên).
create or replace function core.member_access(p_family uuid)
returns table (user_id uuid, display_name text, role_key text, status text, module_key text, module_name text, module_no smallint,
               locked boolean, actions text[], allows text[], denies text[])
language plpgsql stable security definer set search_path = '' as $$
begin
  if not core.is_admin(p_family) then raise exception 'Chỉ quản trị viên' using errcode = '42501'; end if;
  return query
  select m.user_id, m.display_name, m.role_key, m.status, mo.key, mo.name, mo.no,
    (m.role_key in ('child','guest') and core.child_locked(mo.key)),
    case when m.role_key in ('owner','admin') then array['summary','view','create','edit','delete','download','share']
         else coalesce((select array_agg(a order by array_position(array['summary','view','create','edit','delete','download','share'], a))
                        from unnest(array['summary','view','create','edit','delete','download','share']) a
                        where core.can_user(p_family, m.user_id, mo.key, a)), '{}') end,
    coalesce((select array_agg(mp.action) from core.member_permissions mp where mp.family_id = p_family and mp.user_id = m.user_id and mp.module_key = mo.key and mp.effect = 'allow'), '{}'),
    coalesce((select array_agg(mp.action) from core.member_permissions mp where mp.family_id = p_family and mp.user_id = m.user_id and mp.module_key = mo.key and mp.effect = 'deny'), '{}')
  from core.memberships m cross join core.modules mo
  where m.family_id = p_family and m.status in ('active','invited','suspended') and mo.enabled
  order by case m.role_key when 'owner' then 0 when 'admin' then 1 when 'backup_admin' then 2 when 'adult' then 3 when 'child' then 4 else 5 end, m.display_name, mo.no;
end $$;
grant execute on function core.member_access(uuid) to authenticated;

-- Quyền mặc định mới: tài chính có 4 mức. Người lớn: Tổng quan + Xem chi tiết + Thêm giao dịch
-- (sửa / xóa dòng của chính mình vẫn được; "Quản lý" cấp riêng). Quản trị dự phòng giữ đủ.
insert into core.role_permissions (role_key, module_key, action)
values ('adult','finance','summary'), ('backup_admin','finance','summary') on conflict do nothing;
delete from core.role_permissions where role_key = 'adult' and module_key = 'finance' and action in ('edit','delete','share','download');
-- Đảm bảo không còn quyền nào của trẻ em / khách ở module khóa cứng (phòng khi đã được bật tay trước đây).
delete from core.role_permissions where role_key in ('child','guest') and core.child_locked(module_key);

-- ---------------------------------------------------------------------
-- 2. Mức hiển thị "adults"
-- ---------------------------------------------------------------------
do $$ declare r record; begin
  for r in select c.conname, c.conrelid::regclass::text as tbl from pg_constraint c
           where c.contype = 'c' and pg_get_constraintdef(c.oid) like '%visibility%' and pg_get_constraintdef(c.oid) like '%''family''%' loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
    execute format('alter table %s add constraint %I check (visibility in (''private'',''admins'',''adults'',''family''))', r.tbl, r.conname);
  end loop;
end $$;

create or replace function core.row_visible(p_family uuid, p_owner uuid, p_vis text, p_module text) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p_family) and (
       p_owner = auth.uid()
    or (p_vis = 'family' and core.can(p_family, p_module, 'view'))
    or (p_vis = 'adults' and core.is_adult(p_family) and core.can(p_family, p_module, 'view'))
    or (p_vis = 'admins' and core.is_admin(p_family)))
$$;
create or replace function core.row_editable(p_family uuid, p_owner uuid, p_vis text, p_module text) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p_family) and (
       p_owner = auth.uid()
    or (p_vis = 'family' and core.can(p_family, p_module, 'edit'))
    or (p_vis = 'adults' and core.is_adult(p_family) and core.can(p_family, p_module, 'edit'))
    or (p_vis = 'admins' and core.is_admin(p_family)))
$$;

create or replace function people.can_view_person(p people.persons) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p.family_id) and (
       p.owner_id = auth.uid() or p.user_id = auth.uid()
    or (p.visibility = 'family' and core.can(p.family_id, 'people', 'view'))
    or (p.visibility = 'adults' and core.is_adult(p.family_id) and core.can(p.family_id, 'people', 'view'))
    or (p.visibility = 'admins' and core.is_admin(p.family_id))
    or core.is_shared('people.persons', p.id, 'view'))
$$;
create or replace function people.can_edit_person(p people.persons) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p.family_id) and (
       p.owner_id = auth.uid() or p.user_id = auth.uid()
    or (p.visibility = 'family' and core.can(p.family_id, 'people', 'edit'))
    or (p.visibility = 'adults' and core.is_adult(p.family_id) and core.can(p.family_id, 'people', 'edit'))
    or (p.visibility = 'admins' and core.is_admin(p.family_id))
    or core.is_shared('people.persons', p.id, 'edit'))
$$;
-- Thông tin chi tiết (liên lạc, địa chỉ, nghề nghiệp…): trẻ em / khách chỉ xem được của CHÍNH MÌNH hoặc khi được chia sẻ riêng.
create or replace function people.can_view_details(d people.person_details) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(d.family_id) and exists (select 1 from people.persons p where p.id = d.id and p.deleted_at is null and (
       p.owner_id = auth.uid() or p.user_id = auth.uid()
    or (d.visibility = 'family' and core.is_adult(d.family_id) and core.can(d.family_id, 'people', 'view'))
    or (d.visibility = 'adults' and core.is_adult(d.family_id) and core.can(d.family_id, 'people', 'view'))
    or (d.visibility = 'admins' and core.is_admin(d.family_id))
    or core.is_shared('people.person_details', d.id, 'view')))
$$;
create or replace function people.can_edit_details(d people.person_details) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(d.family_id) and exists (select 1 from people.persons p where p.id = d.id and p.deleted_at is null and (
       p.owner_id = auth.uid() or p.user_id = auth.uid()
    or (d.visibility in ('family','adults') and core.is_adult(d.family_id) and core.can(d.family_id, 'people', 'edit'))
    or (d.visibility = 'admins' and core.is_admin(d.family_id))
    or core.is_shared('people.person_details', d.id, 'edit')))
$$;

-- Mặc định khi tạo mới (dữ liệu cũ giữ nguyên).
alter table finance.accounts alter column visibility set default 'adults';
alter table finance.transactions alter column visibility set default 'adults';
alter table finance.debts alter column visibility set default 'adults';
alter table finance.recurring alter column visibility set default 'adults';
alter table finance.savings_goals alter column visibility set default 'adults';
alter table bills.utility_accounts alter column visibility set default 'adults';
alter table home.items alter column visibility set default 'adults';
alter table home.maintenance alter column visibility set default 'adults';
alter table home.service_log alter column visibility set default 'adults';
alter table baby.diary alter column visibility set default 'adults';
alter table baby.growth alter column visibility set default 'adults';
alter table baby.milestones alter column visibility set default 'adults';
alter table notebook.notes alter column visibility set default 'private';

-- ---------------------------------------------------------------------
-- 3. Tài chính: "Xem tổng quan" — chỉ con số tổng, không có từng giao dịch
-- ---------------------------------------------------------------------
do $$ declare r record; begin
  for r in select tablename, policyname from pg_policies where schemaname = 'finance' and tablename in ('categories','budgets') and cmd = 'SELECT' loop
    execute format('drop policy %I on finance.%I', r.policyname, r.tablename);
  end loop;
end $$;
create policy categories_read on finance.categories for select to authenticated
  using (core.can(family_id, 'finance', 'summary') or core.can(family_id, 'finance', 'create'));
create policy budgets_read on finance.budgets for select to authenticated
  using (deleted_at is null and core.can(family_id, 'finance', 'summary'));

-- Tổng quan tháng: tính trên dòng của mình + dòng "Người lớn"/"Cả nhà" (+ "Quản trị viên" nếu là quản trị).
-- Không bao giờ tính dòng "Chỉ mình tôi" của người khác.
-- Dòng được tính vào tổng quan (nội bộ, không cấp cho người dùng gọi trực tiếp).
create or replace function finance.overview_rows(p_family uuid, p_m0 date, p_m1 date)
returns table (amount bigint, kind text, category_id uuid)
language sql stable security definer set search_path = '' as $$
  select tx.amount, tx.kind, tx.category_id from finance.transactions tx
  where tx.family_id = p_family and tx.deleted_at is null and tx.kind <> 'transfer'
    and tx.occurred_on >= p_m0 and tx.occurred_on < p_m1
    and (tx.owner_id = auth.uid() or tx.visibility in ('family','adults') or (tx.visibility = 'admins' and core.is_admin(p_family)))
$$;
revoke execute on function finance.overview_rows(uuid, date, date) from public, anon, authenticated;

create or replace function finance.overview(p_family uuid, p_month date) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_m0 date := date_trunc('month', p_month)::date; v_m1 date; v_inc bigint; v_exp bigint; v_cats jsonb;
        v_overall bigint; v_cat_budget bigint; v_cat_ids uuid[]; v_spent bigint; v_budget jsonb;
begin
  if not core.can(p_family, 'finance', 'summary') then raise exception 'Không có quyền xem tổng quan tài chính' using errcode = '42501'; end if;
  v_m1 := (v_m0 + interval '1 month')::date;
  select coalesce(sum(amount) filter (where kind = 'income'), 0), coalesce(sum(amount) filter (where kind = 'expense'), 0) into v_inc, v_exp from finance.overview_rows(p_family, v_m0, v_m1);
  select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'total', x.total) order by x.total desc), '[]'::jsonb) into v_cats
  from (select coalesce(c.name, 'Chưa phân loại') as name, sum(t.amount) as total
        from finance.overview_rows(p_family, v_m0, v_m1) t left join finance.categories c on c.id = t.category_id where t.kind = 'expense' group by 1) x;
  select sum(b.amount) filter (where b.category_id is null), sum(b.amount) filter (where b.category_id is not null),
         array_agg(b.category_id) filter (where b.category_id is not null)
    into v_overall, v_cat_budget, v_cat_ids
  from finance.budgets b
  where b.family_id = p_family and b.deleted_at is null and b.valid_from <= v_m0 and (b.valid_to is null or b.valid_to >= v_m0);
  if v_overall is not null then
    v_budget := jsonb_build_object('budget', v_overall, 'spent', v_exp, 'overall', true);
  elsif v_cat_budget is not null then
    select coalesce(sum(amount), 0) into v_spent from finance.overview_rows(p_family, v_m0, v_m1) where kind = 'expense' and category_id = any(v_cat_ids);
    v_budget := jsonb_build_object('budget', v_cat_budget, 'spent', v_spent, 'overall', false);
  end if;
  return jsonb_build_object('month', v_m0, 'income', v_inc, 'expense', v_exp, 'by_category', v_cats, 'budget', v_budget);
end $$;
grant execute on function finance.overview(uuid, date) to authenticated;

-- ---------------------------------------------------------------------
-- 4. Xác thực lại gần đây (mật khẩu hoặc mã 2 lớp trong N phút) — đọc từ JWT (amr) do Supabase Auth ký
-- ---------------------------------------------------------------------
create or replace function core.recent_auth(p_minutes int default 10) returns boolean
language sql stable set search_path = '' as $$
  select exists (
    select 1 from jsonb_array_elements(case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end) e
    where (e ->> 'timestamp') ~ '^\d+$' and (e ->> 'timestamp')::bigint >= extract(epoch from now())::bigint - p_minutes * 60)
$$;
grant execute on function core.recent_auth(int) to authenticated;

create or replace function documents.reveal_number(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from documents.documents where id = p_id and deleted_at is null;
  if d.id is null or not (core.row_visible(d.family_id, d.owner_id, d.visibility, 'documents') or core.is_shared('documents.documents', d.id, 'view'))
     or core.my_role(d.family_id) in ('child','guest') then
    raise exception 'Không có quyền' using errcode = '42501'; end if;
  if not core.recent_auth(10) then
    raise exception 'Cần xác thực lại để xem số giấy tờ' using errcode = '42501', hint = 'reauth'; end if;
  perform core.write_log(d.family_id, 'reveal', 'documents', 'documents.documents', p_id, jsonb_build_object('title', d.title));
  return core.dec(d.number_enc);
end $$;

-- Tệp thuộc giấy tờ được bảo vệ: khóa cho đến khi xác thực lại (kể cả chủ giấy tờ).
create index if not exists documents_file_ids_gin on documents.documents using gin (file_ids);
create or replace function documents.file_lock(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from core.files f join documents.documents d
                   on d.family_id = f.family_id and d.deleted_at is null and d.is_protected
                  and (d.file_ids @> array[f.id] or (f.parent_file is not null and d.file_ids @> array[f.parent_file]))
                 where f.id = p_file)
     and not core.recent_auth(10)
$$;
insert into core.file_lock_rules values ('documents', 'documents.file_lock') on conflict do nothing;

-- ---------------------------------------------------------------------
-- 5. Tệp đi theo bản ghi chứa nó
-- ---------------------------------------------------------------------
create table core.file_refs (
  table_name text not null,
  column_name text not null,
  is_array boolean not null default false,
  owner_column text not null default 'owner_id',
  primary key (table_name, column_name)
);
alter table core.file_refs enable row level security;
create policy file_refs_read on core.file_refs for select to authenticated using (true);
grant select on core.file_refs to authenticated;
insert into core.file_refs values
  ('album.items','file_id',false,'owner_id'), ('album.items','preview_file_id',false,'owner_id'), ('album.items','thumb_file_id',false,'owner_id'),
  ('bills.periods','receipt_file_id',false,'created_by'),
  ('documents.documents','file_ids',true,'owner_id'),
  ('family_vault.items','file_ids',true,'owner_id'),
  ('finance.transactions','receipt_file_id',false,'owner_id'),
  ('health.records','file_ids',true,'owner_id'), ('health.vaccinations','file_ids',true,'owner_id'),
  ('home.items','file_ids',true,'owner_id'), ('home.service_log','file_ids',true,'owner_id'),
  ('inbox.items','file_ids',true,'owner_id'),
  ('notebook.recipes','photo_file_id',false,'owner_id'),
  ('people.persons','avatar_file_id',false,'owner_id'),
  ('time_capsule.entries','file_id',false,'author_id');

-- Chạy với quyền NGƯỜI GỌI: RLS của bảng chứa tệp quyết định. Tệp "Chỉ mình tôi" chỉ đi theo bản ghi của chính chủ tệp.
create or replace function core.file_ref_visible(p_id uuid, p_parent uuid, p_file_owner uuid, p_private boolean) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
declare r record; v boolean; ids uuid[] := array_remove(array[p_id, p_parent], null);
begin
  for r in select * from core.file_refs loop
    begin
      if r.is_array then
        execute format('select exists (select 1 from %s where %I && $1 and (not $2 or %I = $3))', r.table_name, r.column_name, r.owner_column)
          into v using ids, p_private, p_file_owner;
      else
        execute format('select exists (select 1 from %s where %I = any($1) and (not $2 or %I = $3))', r.table_name, r.column_name, r.owner_column)
          into v using ids, p_private, p_file_owner;
      end if;
    exception when insufficient_privilege then v := false;
    end;
    if v then return true; end if;
  end loop;
  return false;
end $$;
grant execute on function core.file_ref_visible(uuid, uuid, uuid, boolean) to authenticated;

create index if not exists album_items_file_idx on album.items (file_id);
create index if not exists album_items_thumb_idx on album.items (thumb_file_id);
create index if not exists album_items_preview_idx on album.items (preview_file_id);
create index if not exists persons_avatar_idx on people.persons (avatar_file_id);
create index if not exists tx_receipt_idx on finance.transactions (receipt_file_id);
create index if not exists periods_receipt_idx on bills.periods (receipt_file_id);
create index if not exists health_records_files_gin on health.records using gin (file_ids);
create index if not exists health_vacc_files_gin on health.vaccinations using gin (file_ids);
create index if not exists inbox_files_gin on inbox.items using gin (file_ids);
create index if not exists home_items_files_gin on home.items using gin (file_ids);

drop policy files_read on core.files;
create policy files_read on core.files for select to authenticated using (
  core.is_member(family_id) and deleted_at is null and (
       owner_id = auth.uid()
    or (visibility = 'admins' and core.is_admin(family_id))
    or core.is_shared('core.files', id, 'view')
    or core.file_extra_access(id)
    or (visibility <> 'admins' and core.file_ref_visible(id, parent_file, owner_id, visibility = 'private')))
  and (not core.file_locked(id) or core.file_extra_access(id)));

-- ---------------------------------------------------------------------
-- 6. Chia sẻ riêng từng bản ghi
-- ---------------------------------------------------------------------
create table core.shareable_tables (
  table_name text primary key,
  module_key text not null references core.modules(key),
  label_column text not null,
  path text not null
);
alter table core.shareable_tables enable row level security;
create policy shareable_read on core.shareable_tables for select to authenticated using (true);
grant select on core.shareable_tables to authenticated;
insert into core.shareable_tables values
  ('album.albums','album','title','/album'), ('album.items','album','caption','/album'),
  ('baby.milestones','baby','title','/hanh-trinh-cua-be'), ('baby.diary','baby','body','/hanh-trinh-cua-be'),
  ('bills.utility_accounts','bills','name','/hoa-don'),
  ('calendar.events','calendar','title','/lich'),
  ('documents.documents','documents','title','/giay-to'),
  ('finance.accounts','finance','name','/tai-chinh'), ('finance.transactions','finance','note','/tai-chinh'),
  ('finance.debts','finance','counterparty','/tai-chinh'), ('finance.savings_goals','finance','name','/tai-chinh'),
  ('health.records','health','title','/suc-khoe'), ('health.medications','health','name','/suc-khoe'), ('health.vaccinations','health','vaccine','/suc-khoe'),
  ('home.items','home','name','/nha-cua'),
  ('notebook.notes','notebook','title','/so-tay'), ('notebook.recipes','notebook','title','/so-tay'),
  ('people.persons','people','full_name','/thanh-vien'), ('people.person_details','people','id','/thanh-vien'),
  ('shopping.lists','shopping','name','/mua-sam'),
  ('tasks.tasks','tasks','title','/cong-viec');

-- Bản ghi được chia sẻ riêng: đọc được (trừ module khóa cứng với trẻ em/khách — kiểm tra cả lúc đọc).
create or replace function core.share_ok(p_family uuid, p_module text) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p_family) and not (core.my_role(p_family) in ('child','guest') and core.child_locked(p_module))
$$;
do $$ declare r record; begin
  for r in select s.table_name, s.module_key from core.shareable_tables s where s.table_name not like 'people.%' loop
    execute format('drop policy if exists shared_read on %s', r.table_name);
    execute format('create policy shared_read on %s for select to authenticated using (deleted_at is null and core.share_ok(family_id, %L) and core.is_shared(%L, id, ''view''))',
                   r.table_name, r.module_key, r.table_name);
  end loop;
end $$;

-- Chủ bản ghi chia sẻ cho một thành viên. p_until null = không hết hạn.
create or replace function core.share_record(p_table text, p_id uuid, p_user uuid, p_until timestamptz default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s record; v_owner uuid; v_family uuid; v_role text; v_id uuid; v_label text; v_from text;
begin
  select * into s from core.shareable_tables where table_name = p_table;
  if s.table_name is null then raise exception 'Loại dữ liệu này không chia sẻ riêng được' using errcode = '22023'; end if;
  if p_table in ('people.persons','people.person_details') then
    select case when p.owner_id = auth.uid() or p.user_id = auth.uid() then auth.uid() end, p.family_id
      into v_owner, v_family from people.persons p where p.id = p_id and p.deleted_at is null;
  else
    execute format('select owner_id, family_id from %s where id = $1 and deleted_at is null', p_table) into v_owner, v_family using p_id;
  end if;
  if v_owner is null or v_owner <> auth.uid() then raise exception 'Chỉ chủ bản ghi mới chia sẻ được' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'Không cần chia sẻ cho chính mình' using errcode = '22023'; end if;
  select role_key into v_role from core.memberships where family_id = v_family and user_id = p_user and status = 'active';
  if v_role is null then raise exception 'Người nhận không phải thành viên đang hoạt động' using errcode = '22023'; end if;
  if v_role in ('child','guest') and core.child_locked(s.module_key) then
    raise exception 'Không chia sẻ dữ liệu % cho trẻ em hoặc khách', (select name from core.modules where key = s.module_key) using errcode = '42501'; end if;
  if p_until is not null and p_until <= now() then raise exception 'Thời hạn phải ở tương lai' using errcode = '22023'; end if;
  insert into core.record_shares (family_id, record_table, record_id, grantee_user, actions, expires_at)
  values (v_family, p_table, p_id, p_user, array['view'], p_until)
  on conflict (record_table, record_id, grantee_user) do update set expires_at = excluded.expires_at, actions = excluded.actions
  returning id into v_id;
  select display_name into v_from from core.memberships where family_id = v_family and user_id = auth.uid();
  perform core.write_log(v_family, 'share', s.module_key, p_table, p_id, jsonb_build_object('to', p_user, 'until', p_until));
  -- Nội dung thông báo không lộ tiêu đề bản ghi.
  perform core.notify(p_user, v_family, 'share', coalesce(v_from, 'Một thành viên') || ' đã chia sẻ với bạn',
    'Một mục trong ' || (select name from core.modules where key = s.module_key), s.path, null);
  return v_id;
end $$;

-- Thu hồi: người chia sẻ, chủ bản ghi hoặc quản trị viên.
create or replace function core.revoke_share(p_share uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  select * into r from core.record_shares where id = p_share;
  if r.id is null then raise exception 'Không tìm thấy' using errcode = 'P0002'; end if;
  if not (r.created_by = auth.uid() or core.is_admin(r.family_id)) then raise exception 'Không có quyền thu hồi' using errcode = '42501'; end if;
  delete from core.record_shares where id = p_share;
  perform core.write_log(r.family_id, 'unshare', coalesce((select module_key from core.shareable_tables where table_name = r.record_table), 'core'),
    r.record_table, r.record_id, jsonb_build_object('from', r.grantee_user));
end $$;

-- Danh sách chia sẻ: người tạo / người nhận thấy tiêu đề; quản trị viên thấy ai chia sẻ cho ai (không thấy tiêu đề).
create or replace function core.list_shares(p_family uuid, p_table text default null, p_id uuid default null)
returns table (id uuid, record_table text, record_id uuid, module_key text, module_name text, label text,
               owner_name text, grantee_user uuid, grantee_name text, expires_at timestamptz, created_at timestamptz, mine boolean)
language plpgsql stable security definer set search_path = '' as $$
declare r record; v_label text;
begin
  if not core.is_member(p_family) then raise exception 'Không có quyền' using errcode = '42501'; end if;
  for r in select s.*, st.module_key as mk, st.label_column, mo.name as mname
           from core.record_shares s join core.shareable_tables st on st.table_name = s.record_table join core.modules mo on mo.key = st.module_key
           where s.family_id = p_family and (s.expires_at is null or s.expires_at > now())
             and (p_table is null or (s.record_table = p_table and s.record_id = p_id))
             and (s.created_by = auth.uid() or s.grantee_user = auth.uid() or core.is_admin(p_family))
           order by s.created_at desc loop
    v_label := null;
    if r.created_by = auth.uid() or r.grantee_user = auth.uid() then
      begin execute format('select left(%I::text, 80) from %s where id = $1', r.label_column, r.record_table) into v_label using r.record_id;
      exception when others then v_label := null; end;
      if r.record_table = 'people.person_details' then v_label := 'Thông tin chi tiết: ' || (select full_name from people.persons where id = r.record_id); end if;
    end if;
    id := r.id; record_table := r.record_table; record_id := r.record_id; module_key := r.mk; module_name := r.mname; label := v_label;
    owner_name := (select display_name from core.memberships where family_id = p_family and user_id = r.created_by);
    grantee_user := r.grantee_user; grantee_name := (select display_name from core.memberships where family_id = p_family and user_id = r.grantee_user);
    expires_at := r.expires_at; created_at := r.created_at; mine := r.created_by = auth.uid();
    return next;
  end loop;
end $$;
grant execute on function core.share_record(text, uuid, uuid, timestamptz), core.revoke_share(uuid), core.list_shares(uuid, text, uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 7. Thông báo đẩy không lộ nội dung nhạy cảm trên màn hình khóa
-- ---------------------------------------------------------------------
alter table core.notification_prefs add column if not exists hide_preview boolean not null default false;

create or replace function core.sensitive_kind(p_kind text) returns boolean
language sql immutable set search_path = '' as $$
  select p_kind in ('bill_due','recurring_due','document_expiry','medication','vaccine','share') or p_kind like 'finance%' or p_kind like 'vault%'
$$;

create or replace function core.claim_push_batch(p_limit int default 100)
returns table (notification_id uuid, user_id uuid, title text, body text, link text, kind text)
language plpgsql security definer set search_path = '' as $$
begin
  update core.notifications n set push_state = 'skipped'
  where n.push_state = 'pending' and (n.created_at < now() - interval '2 days' or n.push_attempts >= 3
    or not exists (select 1 from core.push_subscriptions s where s.user_id = n.user_id)
    or exists (select 1 from core.notification_prefs p where p.user_id = n.user_id and (not p.push_enabled or n.kind = any(p.muted_kinds))));
  return query
  with batch as (
    select n.id from core.notifications n
    left join core.notification_prefs p on p.user_id = n.user_id
    where n.push_state = 'pending' and not core.in_quiet_hours(coalesce(p.quiet_start, '22:00'), coalesce(p.quiet_end, '06:30'))
    order by n.created_at limit p_limit
    for update of n skip locked),
  upd as (
    update core.notifications n set push_attempts = n.push_attempts + 1 from batch where n.id = batch.id
    returning n.id, n.user_id, n.title, n.body, n.link, n.kind)
  select u.id, u.user_id,
    case when core.sensitive_kind(u.kind) or coalesce(p.hide_preview, false) then 'Nhà Mình' else u.title end,
    case when core.sensitive_kind(u.kind) or coalesce(p.hide_preview, false) then 'Bạn có thông báo mới — mở ứng dụng để xem.' else u.body end,
    case when core.sensitive_kind(u.kind) or coalesce(p.hide_preview, false) then '/thong-bao' else u.link end,
    u.kind
  from upd u left join core.notification_prefs p on p.user_id = u.user_id;
end $$;
revoke execute on function core.claim_push_batch(int) from public, anon, authenticated;

create or replace function core.set_push_privacy(p_hide boolean) returns void
language sql security definer set search_path = '' as $$
  insert into core.notification_prefs (user_id, hide_preview) values (auth.uid(), p_hide)
  on conflict (user_id) do update set hide_preview = excluded.hide_preview, updated_at = now()
$$;
grant execute on function core.set_push_privacy(boolean) to authenticated;

-- ---------------------------------------------------------------------
-- 8. Lịch sử truy cập & thay đổi quyền (quản trị viên); mỗi người xem được lịch sử của chính mình qua activity_log
-- ---------------------------------------------------------------------
create or replace function core.permission_audit(p_family uuid, p_limit int default 100)
returns table (at timestamptz, actor_name text, action text, module text, detail jsonb)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not core.is_admin(p_family) then raise exception 'Chỉ quản trị viên' using errcode = '42501'; end if;
  return query
  select l.created_at, coalesce(m.display_name, 'Hệ thống'), l.action, l.module,
    -- Không lộ tiêu đề giấy tờ cho quản trị viên khác người xem
    case when l.action = 'reveal' and l.actor is distinct from auth.uid() then l.detail - 'title' else l.detail end
  from core.activity_log l left join core.memberships m on m.family_id = p_family and m.user_id = l.actor
  where l.family_id = p_family
    and l.action in ('grant','revoke','member_permission','change_role','change_status','share','unshare','reveal','unlock','unlock_failed','reauth')
  order by l.created_at desc limit least(greatest(p_limit, 1), 500);
end $$;
grant execute on function core.permission_audit(uuid, int) to authenticated;

-- Ghi nhận mỗi lần xác thực lại thành công (gọi từ ứng dụng ngay sau khi Supabase Auth cấp phiên mới).
create or replace function core.log_reauth(p_family uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not core.is_member(p_family) or not core.recent_auth(2) then raise exception 'Không hợp lệ' using errcode = '42501'; end if;
  perform core.write_log(p_family, 'reauth', 'core', null, null, '{}'::jsonb);
end $$;
grant execute on function core.log_reauth(uuid) to authenticated;
