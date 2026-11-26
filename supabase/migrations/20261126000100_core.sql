-- =====================================================================
-- NHÀ MÌNH – FAMILY HUB · Migration 0001 · Nền tảng dùng chung (schema core)
-- Giai đoạn 1. Quy tắc: chỉ THÊM, không xóa dữ liệu cũ ở các migration sau.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;
create schema if not exists core;
grant usage on schema core to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1. Cài đặt hệ thống (một dòng duy nhất)
-- owner_email được Owner tự đặt bằng SQL lúc cài (docs/SETUP.md, bước 4).
-- Chỉ tài khoản có email này mới khởi tạo được gia đình đầu tiên.
-- ---------------------------------------------------------------------
create table core.installation (
  id boolean primary key default true check (id),
  owner_email text not null,
  created_at timestamptz not null default now()
);
revoke all on core.installation from authenticated, anon;

-- ---------------------------------------------------------------------
-- 2. Gia đình, vai trò, quyền, thành viên
-- ---------------------------------------------------------------------
create table core.families (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 1 and 100),
  timezone text not null default 'Asia/Ho_Chi_Minh',
  storage_quota_mb integer not null default 900 check (storage_quota_mb between 1 and 10000000),
  auto_lock_minutes integer not null default 15 check (auto_lock_minutes between 1 and 240),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table core.roles (
  key text primary key,
  name text not null,
  rank integer not null,           -- số càng nhỏ quyền càng cao
  description text not null
);
insert into core.roles (key, name, rank, description) values
  ('owner',        'Chủ hệ thống',          0, 'Toàn quyền. Duy nhất một người. Chỉ đổi qua quy trình bàn giao.'),
  ('admin',        'Quản trị viên',         1, 'Quản trị, trừ bàn giao chủ hệ thống. Bắt buộc xác thực 2 lớp.'),
  ('backup_admin', 'Quản trị dự phòng',     2, 'Như người lớn, thêm quyền gửi yêu cầu khôi phục khẩn cấp.'),
  ('adult',        'Thành viên người lớn',  3, 'Xem, thêm, sửa dữ liệu chung của gia đình.'),
  ('child',        'Con',                   4, 'Chỉ xem dữ liệu chung được phép.'),
  ('guest',        'Khách',                 5, 'Chỉ xem nội dung được chia sẻ riêng.');

create table core.role_permissions (
  role_key text not null references core.roles(key),
  module_key text not null,
  action text not null check (action in ('view','create','edit','delete','download','share')),
  primary key (role_key, module_key, action)
);
insert into core.role_permissions (role_key, module_key, action)
select r, 'people', a
from unnest(array['backup_admin','adult']) r, unnest(array['view','create','edit','delete','download','share']) a
union all select 'child', 'people', 'view';

create table core.memberships (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role_key text not null references core.roles(key),
  status text not null default 'invited' check (status in ('invited','active','suspended','removed')),
  display_name text not null check (char_length(display_name) between 1 and 100),
  invited_by uuid references auth.users(id),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (family_id, user_id)
);
-- Một gia đình chỉ có MỘT chủ hệ thống.
create unique index memberships_one_owner on core.memberships (family_id)
  where role_key = 'owner' and status <> 'removed';

-- ---------------------------------------------------------------------
-- 3. Hàm hỗ trợ phân quyền (dùng trong RLS)
-- ---------------------------------------------------------------------
create or replace function core.has_aal2() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
$$;

create or replace function core.my_role(p_family uuid) returns text
language sql stable security definer set search_path = '' as $$
  select m.role_key from core.memberships m
  where m.family_id = p_family and m.user_id = auth.uid() and m.status = 'active'
$$;

create or replace function core.is_member(p_family uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.my_role(p_family) is not null
$$;

-- Quyền quản trị CHỈ có hiệu lực khi phiên đã xác thực 2 lớp (aal2).
create or replace function core.is_admin(p_family uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(core.my_role(p_family) in ('owner','admin'), false) and core.has_aal2()
$$;

create or replace function core.is_owner(p_family uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(core.my_role(p_family) = 'owner', false) and core.has_aal2()
$$;

create or replace function core.my_family_ids() returns setof uuid
language sql stable security definer set search_path = '' as $$
  select family_id from core.memberships where user_id = auth.uid() and status = 'active'
$$;

-- Người dùng đã bật TOTP (đã xác minh) chưa — dùng khi cấp quyền quản trị.
create or replace function core.user_has_verified_mfa(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.mfa_factors f
                 where f.user_id = p_user and f.status::text = 'verified')
$$;

-- ---------------------------------------------------------------------
-- 4. Module Registry — đăng ký đủ 18 module; module chưa làm thì enabled = false
--    (giao diện ẩn hoàn toàn, không có nút giả).
-- ---------------------------------------------------------------------
create table core.modules (
  key text primary key,
  no smallint not null unique,
  name text not null,
  phase smallint not null check (phase between 1 and 6),
  version text not null default '0.0.0',
  enabled boolean not null default false,
  depends_on text[] not null default '{}',
  settings jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
insert into core.modules (key, no, name, phase, version, enabled, depends_on) values
  ('people',        1,  'Hồ sơ thành viên',               1, '1.0.0', true,  '{}'),
  ('finance',       2,  'Tài chính gia đình',             2, '0.0.0', false, '{}'),
  ('bills',         3,  'Hóa đơn sinh hoạt',              2, '0.0.0', false, '{finance}'),
  ('album',         4,  'Album và kỷ niệm',               3, '0.0.0', false, '{}'),
  ('baby',          5,  'Hành trình của bé',              3, '0.0.0', false, '{people,album}'),
  ('health',        6,  'Sức khỏe gia đình',              4, '0.0.0', false, '{people}'),
  ('calendar',      7,  'Lịch và kế hoạch',               4, '0.0.0', false, '{}'),
  ('home',          8,  'Nhà cửa và tài sản',             4, '0.0.0', false, '{}'),
  ('inbox',         9,  'Family Inbox',                   5, '0.0.0', false, '{}'),
  ('notifications', 10, 'Trung tâm thông báo',            1, '1.0.0', true,  '{}'),
  ('documents',     11, 'Giấy tờ và tài liệu',            4, '0.0.0', false, '{}'),
  ('vault',         12, 'Family Vault',                   4, '0.0.0', false, '{documents}'),
  ('tasks',         13, 'Công việc gia đình',             4, '0.0.0', false, '{}'),
  ('shopping',      14, 'Danh sách mua sắm',              2, '0.0.0', false, '{finance}'),
  ('notebook',      15, 'Thực đơn và sổ tay',             4, '0.0.0', false, '{}'),
  ('family_tree',   16, 'Cây gia đình nội ngoại',         3, '0.0.0', false, '{people}'),
  ('time_capsule',  17, 'Hộp thời gian',                  3, '0.0.0', false, '{album}'),
  ('assistant',     18, 'Trợ lý AI',                      5, '0.0.0', false, '{}');

create or replace function core.can(p_family uuid, p_module text, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_admin(p_family) or exists (
    select 1 from core.memberships m
    join core.role_permissions rp on rp.role_key = m.role_key
    join core.modules mo on mo.key = p_module and mo.enabled
    where m.family_id = p_family and m.user_id = auth.uid() and m.status = 'active'
      and rp.module_key = p_module and rp.action = p_action)
$$;

-- ---------------------------------------------------------------------
-- 5. Chia sẻ riêng từng bản ghi
-- ---------------------------------------------------------------------
create table core.record_shares (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  record_table text not null,
  record_id uuid not null,
  grantee_user uuid not null references auth.users(id) on delete cascade,
  actions text[] not null check (actions <@ array['view','edit','download']),
  expires_at timestamptz,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now(),
  unique (record_table, record_id, grantee_user)
);
create index on core.record_shares (grantee_user);

create or replace function core.is_shared(p_table text, p_id uuid, p_action text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from core.record_shares s
    where s.record_table = p_table and s.record_id = p_id and s.grantee_user = auth.uid()
      and p_action = any(s.actions) and (s.expires_at is null or s.expires_at > now())
      and core.is_member(s.family_id))
$$;

-- ---------------------------------------------------------------------
-- 6. Nhật ký hoạt động — chỉ ghi thêm, chuỗi băm chống sửa
-- ---------------------------------------------------------------------
create table core.activity_log (
  id bigint generated always as identity primary key,
  family_id uuid references core.families(id) on delete set null,
  actor uuid,
  action text not null,
  module text not null,
  record_table text,
  record_id uuid,
  detail jsonb not null default '{}'::jsonb,
  status text not null default 'success' check (status in ('success','failure')),
  user_agent text,
  created_at timestamptz not null default clock_timestamp(),
  prev_hash text,
  hash text not null
);
create index on core.activity_log (family_id, created_at desc);
create index on core.activity_log (actor, created_at desc);

create or replace function core.activity_log_chain() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_prev text;
begin
  -- Khóa để hai giao dịch không cùng nối vào một mắt xích.
  perform pg_advisory_xact_lock(hashtext('core.activity_log'));
  select hash into v_prev from core.activity_log order by id desc limit 1;
  new.prev_hash := v_prev;
  new.hash := encode(extensions.digest(
    coalesce(v_prev, '') || '|' || new.id::text || '|' || coalesce(new.family_id::text, '') || '|' ||
    coalesce(new.actor::text, '') || '|' || new.action || '|' || new.module || '|' ||
    coalesce(new.record_table, '') || '|' || coalesce(new.record_id::text, '') || '|' ||
    new.detail::text || '|' || new.status || '|' || new.created_at::text, 'sha256'), 'hex');
  return new;
end $$;
create trigger activity_log_chain before insert on core.activity_log
  for each row execute function core.activity_log_chain();

-- Không ai sửa/xóa được nhật ký, kể cả quản trị. Ngoại lệ duy nhất: hàm dọn dữ liệu
-- quá hạn (core.purge_expired) bật cờ phiên core.allow_log_purge.
create or replace function core.activity_log_protect() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and current_setting('core.allow_log_purge', true) = 'on' then
    return old;
  end if;
  raise exception 'Nhật ký hoạt động không được sửa hoặc xóa' using errcode = '42501';
end $$;
create trigger activity_log_protect before update or delete on core.activity_log
  for each row execute function core.activity_log_protect();

-- Kiểm tra chuỗi băm: trả về id dòng đầu tiên bị sai, NULL nếu toàn vẹn.
create or replace function core.verify_activity_chain() returns bigint
language plpgsql stable security definer set search_path = '' as $$
declare r record; v_prev text; v_first boolean := true; v_calc text;
begin
  for r in select * from core.activity_log order by id loop
    if not v_first and r.prev_hash is distinct from v_prev then return r.id; end if;
    v_calc := encode(extensions.digest(
      coalesce(r.prev_hash, '') || '|' || r.id::text || '|' || coalesce(r.family_id::text, '') || '|' ||
      coalesce(r.actor::text, '') || '|' || r.action || '|' || r.module || '|' ||
      coalesce(r.record_table, '') || '|' || coalesce(r.record_id::text, '') || '|' ||
      r.detail::text || '|' || r.status || '|' || r.created_at::text, 'sha256'), 'hex');
    if v_calc <> r.hash then return r.id; end if;
    v_prev := r.hash; v_first := false;
  end loop;
  return null;
end $$;

create or replace function core.write_log(p_family uuid, p_action text, p_module text,
  p_table text default null, p_id uuid default null, p_detail jsonb default '{}'::jsonb,
  p_status text default 'success') returns void
language sql security definer set search_path = '' as $$
  insert into core.activity_log (family_id, actor, action, module, record_table, record_id, detail, status, user_agent)
  values (p_family, auth.uid(), p_action, p_module, p_table, p_id, coalesce(p_detail, '{}'::jsonb), p_status,
          left(coalesce((current_setting('request.headers', true))::jsonb ->> 'user-agent', ''), 300))
$$;
revoke execute on function core.write_log(uuid, text, text, text, uuid, jsonb, text) from public, anon, authenticated;

-- Sự kiện mà giao diện được phép tự ghi (đăng nhập, tải file, xuất dữ liệu...).
create or replace function core.log_client_event(p_family uuid, p_action text, p_detail jsonb default '{}'::jsonb)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  if p_action not in ('login','logout','download','export','view_sensitive','mfa_enrolled','mfa_failed') then
    raise exception 'Loại sự kiện không hợp lệ' using errcode = '22023';
  end if;
  if p_family is not null and not core.is_member(p_family) then
    raise exception 'Không thuộc gia đình này' using errcode = '42501';
  end if;
  perform core.write_log(p_family, p_action, 'core', null, null, coalesce(p_detail, '{}'::jsonb) - 'password');
end $$;

-- ---------------------------------------------------------------------
-- 7. Lịch sử phiên bản + kiểm toán dùng chung cho mọi bảng nghiệp vụ
-- ---------------------------------------------------------------------
create table core.record_versions (
  id bigint generated always as identity primary key,
  family_id uuid,
  record_table text not null,
  record_id uuid not null,
  version integer not null,
  snapshot jsonb not null,
  changed_by uuid,
  changed_at timestamptz not null default now()
);
create index on core.record_versions (record_table, record_id, version desc);

create or replace function core.touch_and_version() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' then
    -- Không cho đổi các cột định danh.
    if new.id <> old.id or new.family_id <> old.family_id or new.created_by <> old.created_by
       or new.created_at <> old.created_at then
      raise exception 'Không được đổi cột định danh' using errcode = '42501';
    end if;
    if row(new.*) is not distinct from row(old.*) then return new; end if;
    insert into core.record_versions (family_id, record_table, record_id, version, snapshot, changed_by)
    values (old.family_id, tg_table_schema || '.' || tg_table_name, old.id, old.version, to_jsonb(old), auth.uid());
    new.version := old.version + 1;
    new.updated_at := now();
    new.updated_by := auth.uid();
  end if;
  return new;
end $$;

-- tg_argv[0] = khóa module; tg_argv[1] = 'redact' để chỉ ghi TÊN cột thay đổi, không ghi giá trị.
create or replace function core.audit_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_action text; v_detail jsonb; v_redact boolean := coalesce(tg_argv[1], '') = 'redact';
        v_changed text[];
begin
  if tg_op = 'INSERT' then
    v_action := 'create';
    v_detail := case when v_redact then jsonb_build_object('fields', (select jsonb_agg(k) from jsonb_object_keys(to_jsonb(new)) k))
                     else jsonb_build_object('after', to_jsonb(new)) end;
  else
    select array_agg(n.key) into v_changed
    from jsonb_each(to_jsonb(new)) n join jsonb_each(to_jsonb(old)) o using (key)
    where n.value is distinct from o.value and n.key not in ('updated_at','updated_by','version');
    if v_changed is null then return new; end if;
    v_action := case
      when old.deleted_at is null and new.deleted_at is not null then 'delete'
      when old.deleted_at is not null and new.deleted_at is null then 'restore'
      else 'update' end;
    v_detail := case when v_redact then jsonb_build_object('fields', to_jsonb(v_changed))
      else jsonb_build_object('fields', to_jsonb(v_changed),
        'before', (select jsonb_object_agg(k, to_jsonb(old) -> k) from unnest(v_changed) k),
        'after',  (select jsonb_object_agg(k, to_jsonb(new) -> k) from unnest(v_changed) k)) end;
  end if;
  perform core.write_log(new.family_id, v_action, tg_argv[0], tg_table_schema || '.' || tg_table_name, new.id, v_detail);
  return new;
end $$;

-- Kiểm tra người gọi có ĐỌC được bản ghi không — chạy với quyền người gọi để RLS áp dụng.
create or replace function core.can_read(p_table text, p_id uuid) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
declare v boolean;
begin
  if p_table not in (select t.table_name from core.trash_tables t) then return false; end if;
  execute format('select exists(select 1 from %s where id = $1)', p_table) into v using p_id;
  return v;
end $$;

alter table core.record_versions enable row level security;
create policy versions_read on core.record_versions for select to authenticated
  using (core.is_member(family_id) and core.can_read(record_table, record_id));

-- Khôi phục một phiên bản cũ (chạy với quyền người gọi: RLS sửa của bảng áp dụng).
create or replace function core.restore_version(p_version_id bigint) returns void
language plpgsql security invoker set search_path = '' as $$
declare v record; v_cols text;
begin
  select * into v from core.record_versions where id = p_version_id;
  if v is null then raise exception 'Không tìm thấy phiên bản' using errcode = 'P0002'; end if;
  select string_agg(format('%I', c.column_name), ', ') into v_cols
  from information_schema.columns c
  where c.table_schema || '.' || c.table_name = v.record_table
    and c.column_name not in ('id','family_id','created_at','created_by','updated_at','updated_by',
                              'version','deleted_at','deleted_by','delete_batch','owner_id','is_protected');
  execute format('update %s t set (%s) = (select %s from jsonb_populate_record(null::%s, $1)) where t.id = $2 and t.deleted_at is null',
                 v.record_table, v_cols, v_cols, v.record_table) using v.snapshot, v.record_id;
  if not found then raise exception 'Không có quyền sửa bản ghi này' using errcode = '42501'; end if;
end $$;

-- ---------------------------------------------------------------------
-- 8. Thùng rác & thời hạn lưu giữ
-- ---------------------------------------------------------------------
create table core.retention_policies (
  data_kind text primary key,
  label text not null,
  trash_days integer not null check (trash_days between 1 and 3650)
);
insert into core.retention_policies values
  ('person',   'Hồ sơ thành viên',      90),
  ('media',    'Ảnh, video, album',     90),
  ('document', 'Tài liệu, hóa đơn',     90),
  ('plan',     'Kế hoạch, ghi chú',     90),
  ('file',     'Tệp đính kèm',          90),
  ('version',  'Phiên bản cũ',          30),
  ('activity', 'Nhật ký hoạt động',    730);

-- Bảng nào có thùng rác, thuộc module nào, cột tiêu đề nào.
create table core.trash_tables (
  table_name text primary key,
  module_key text not null references core.modules(key),
  data_kind text not null references core.retention_policies(data_kind),
  title_column text not null
);

-- Khôi phục từ thùng rác: người đã xóa hoặc quản trị. Khôi phục cả lô xóa cùng lúc.
create or replace function core.restore_from_trash(p_table text, p_ids uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_batches uuid[]; v_n integer := 0; v_t record; v_c integer;
begin
  if not exists (select 1 from core.trash_tables where table_name = p_table) then
    raise exception 'Bảng không hỗ trợ thùng rác' using errcode = '22023';
  end if;
  execute format('select array_agg(distinct delete_batch) from %s where id = any($1) and deleted_at is not null
                  and (deleted_by = auth.uid() or core.is_admin(family_id))', p_table)
    into v_batches using p_ids;
  if v_batches is null then raise exception 'Không có mục nào khôi phục được' using errcode = '42501'; end if;
  for v_t in select table_name from core.trash_tables order by table_name loop
    execute format('update %s set deleted_at = null, deleted_by = null, delete_batch = null
                    where delete_batch = any($1)', v_t.table_name) using v_batches;
    get diagnostics v_c = row_count; v_n := v_n + v_c;
  end loop;
  return v_n;
end $$;

-- Danh sách thùng rác người dùng được thấy.
create or replace function core.list_trash(p_family uuid)
returns table (record_table text, record_id uuid, title text, module_key text, deleted_at timestamptz,
               deleted_by uuid, delete_batch uuid, purge_at timestamptz, is_protected boolean)
language plpgsql stable security definer set search_path = '' as $$
declare v_t record;
begin
  if not core.is_member(p_family) then raise exception 'Không thuộc gia đình này' using errcode = '42501'; end if;
  for v_t in select t.*, r.trash_days from core.trash_tables t join core.retention_policies r using (data_kind) loop
    return query execute format(
      'select %L::text, id, %I::text, %L::text, deleted_at, deleted_by, delete_batch,
              deleted_at + make_interval(days => %s), is_protected
       from %s where family_id = $1 and deleted_at is not null
         and (deleted_by = auth.uid() or core.is_admin(family_id))',
      v_t.table_name, v_t.title_column, v_t.module_key, v_t.trash_days, v_t.table_name) using p_family;
  end loop;
end $$;

-- Xóa vĩnh viễn (chỉ quản trị, phiên 2 lớp, chỉ mục đã trong thùng rác, không phải mục được bảo vệ).
create or replace function core.purge_from_trash(p_table text, p_ids uuid[], p_confirm text) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_n integer; v_family uuid;
begin
  if p_confirm is distinct from 'XOA VINH VIEN' then
    raise exception 'Cần gõ chính xác "XOA VINH VIEN" để xác nhận' using errcode = '22023';
  end if;
  if not exists (select 1 from core.trash_tables where table_name = p_table) then
    raise exception 'Bảng không hỗ trợ thùng rác' using errcode = '22023';
  end if;
  execute format('select family_id from %s where id = any($1) limit 1', p_table) into v_family using p_ids;
  if v_family is null or not core.is_admin(v_family) then
    raise exception 'Chỉ quản trị viên (đã xác thực 2 lớp) được xóa vĩnh viễn' using errcode = '42501';
  end if;
  execute format('delete from %s where id = any($1) and family_id = $2 and deleted_at is not null and not is_protected', p_table)
    using p_ids, v_family;
  get diagnostics v_n = row_count;
  perform core.write_log(v_family, 'purge', 'core', p_table, null, jsonb_build_object('ids', to_jsonb(p_ids), 'count', v_n));
  return v_n;
end $$;

-- ---------------------------------------------------------------------
-- 9. Kho file tập trung (Giai đoạn 1: Supabase Storage, bucket riêng tư 'family-files')
-- ---------------------------------------------------------------------
create table core.files (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  bucket text not null default 'family-files',
  object_path text not null unique,
  original_name text not null check (char_length(original_name) between 1 and 255),
  mime_type text not null,
  size_bytes bigint not null check (size_bytes > 0 and size_bytes <= 52428800),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  kind text not null default 'original' check (kind in ('original','preview','thumb')),
  parent_file uuid references core.files(id) on delete cascade,
  status text not null default 'pending' check (status in ('pending','ready')),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid,
  delete_batch uuid
);
create index on core.files (family_id, sha256);
insert into core.trash_tables values ('core.files', 'people', 'file', 'original_name');

create table core.file_links (
  file_id uuid not null references core.files(id) on delete cascade,
  record_table text not null,
  record_id uuid not null,
  role text not null default 'attachment',
  created_at timestamptz not null default now(),
  primary key (file_id, record_table, record_id, role)
);

create or replace function core.storage_used_bytes(p_family uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(size_bytes), 0)::bigint from core.files where family_id = p_family
$$;

-- Xin chỗ tải lên: kiểm tra quyền + hạn mức dung lượng; trùng nội dung thì dùng lại file cũ.
create or replace function core.request_upload(p_family uuid, p_name text, p_mime text, p_size bigint,
  p_sha256 text, p_kind text default 'original', p_parent uuid default null, p_visibility text default 'family')
returns table (file_id uuid, object_path text, already_exists boolean)
language plpgsql security definer set search_path = '' as $$
declare v_quota bigint; v_used bigint; v_existing record; v_id uuid := gen_random_uuid(); v_path text; v_ext text;
begin
  if coalesce(core.my_role(p_family), 'guest') in ('guest','child') then
    raise exception 'Không có quyền tải tệp lên' using errcode = '42501';
  end if;
  if p_mime not in ('image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf') then
    raise exception 'Loại tệp chưa được hỗ trợ ở giai đoạn này' using errcode = '22023';
  end if;
  select f.* into v_existing from core.files f
    where f.family_id = p_family and f.sha256 = p_sha256 and f.kind = p_kind and f.status = 'ready'
      and f.deleted_at is null and (f.owner_id = auth.uid() or f.visibility <> 'private')
    limit 1;
  if v_existing.id is not null then
    return query select v_existing.id, v_existing.object_path, true; return;
  end if;
  select storage_quota_mb::bigint * 1048576 into v_quota from core.families where id = p_family;
  v_used := core.storage_used_bytes(p_family);
  if v_used + p_size > v_quota then
    raise exception 'Đã đạt hạn mức dung lượng (% MB). Quản trị viên có thể nâng hạn mức trong Cài đặt.', v_quota / 1048576
      using errcode = '53100';
  end if;
  v_ext := lower(coalesce(substring(p_name from '\.([A-Za-z0-9]{1,5})$'), 'bin'));
  v_path := p_family::text || '/' || to_char(now(), 'YYYY/MM') || '/' || v_id::text || '.' || v_ext;
  insert into core.files (id, family_id, visibility, object_path, original_name, mime_type, size_bytes, sha256, kind, parent_file)
  values (v_id, p_family, p_visibility, v_path, p_name, p_mime, p_size, p_sha256, p_kind, p_parent);
  return query select v_id, v_path, false;
end $$;

create or replace function core.confirm_upload(p_file uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  update core.files set status = 'ready' where id = p_file and created_by = auth.uid() and status = 'pending';
  if not found then raise exception 'Không xác nhận được tệp' using errcode = '42501'; end if;
end $$;

alter table core.files enable row level security;
create policy files_read on core.files for select to authenticated using (
  core.is_member(family_id) and deleted_at is null and (
    owner_id = auth.uid()
    or (visibility = 'family')
    or (visibility = 'admins' and core.is_admin(family_id))
    or core.is_shared('core.files', id, 'view')));

create trigger files_version before update on core.files
  for each row execute function core.touch_and_version();
create trigger files_audit after insert or update on core.files
  for each row execute function core.audit_row('files');

-- ---------------------------------------------------------------------
-- 10. Thông báo trong ứng dụng (lõi Notification Hub; kênh ngoài thêm ở giai đoạn sau)
-- ---------------------------------------------------------------------
create table core.notifications (
  id uuid primary key default gen_random_uuid(),
  family_id uuid references core.families(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  kind text not null,
  title text not null,
  body text not null default '',
  link text,
  dedupe_key text,
  created_at timestamptz not null default now(),
  read_at timestamptz,
  unique (user_id, dedupe_key)
);
create index on core.notifications (user_id, created_at desc);
alter table core.notifications enable row level security;
create policy notif_read on core.notifications for select to authenticated using (user_id = auth.uid());

create or replace function core.notify(p_user uuid, p_family uuid, p_kind text, p_title text,
  p_body text default '', p_link text default null, p_dedupe text default null) returns void
language sql security definer set search_path = '' as $$
  insert into core.notifications (user_id, family_id, kind, title, body, link, dedupe_key)
  values (p_user, p_family, p_kind, p_title, coalesce(p_body, ''), p_link, p_dedupe)
  on conflict (user_id, dedupe_key) do nothing
$$;
revoke execute on function core.notify(uuid, uuid, text, text, text, text, text) from public, anon, authenticated;

create or replace function core.notify_admins(p_family uuid, p_kind text, p_title text, p_body text, p_link text default null)
returns void language sql security definer set search_path = '' as $$
  select core.notify(m.user_id, p_family, p_kind, p_title, p_body, p_link, null)
  from core.memberships m where m.family_id = p_family and m.status = 'active' and m.role_key in ('owner','admin')
$$;
revoke execute on function core.notify_admins(uuid, text, text, text, text) from public, anon, authenticated;

create or replace function core.mark_notifications_read(p_ids uuid[] default null) returns void
language sql security definer set search_path = '' as $$
  update core.notifications set read_at = now()
  where user_id = auth.uid() and read_at is null and (p_ids is null or id = any(p_ids))
$$;

-- ---------------------------------------------------------------------
-- 11. Sao lưu: kết quả job sao lưu & kiểm tra khôi phục (ghi từ GitHub Actions)
-- ---------------------------------------------------------------------
create table core.backups (
  id bigint generated always as identity primary key,
  kind text not null check (kind in ('nightly','pre_upgrade','manual','restore_drill')),
  started_at timestamptz not null,
  finished_at timestamptz not null default now(),
  status text not null check (status in ('success','failure')),
  location text not null,
  size_bytes bigint,
  checksum text,
  verified boolean not null default false,
  detail jsonb not null default '{}'::jsonb
);
alter table core.backups enable row level security;
create policy backups_read on core.backups for select to authenticated
  using (exists (select 1 from core.my_family_ids() f where core.is_admin(f)));

-- Chỉ job sao lưu (kết nối bằng chuỗi kết nối database, vai trò postgres/service_role) được ghi.
create or replace function core.record_backup(p_kind text, p_started timestamptz, p_status text, p_location text,
  p_size bigint, p_checksum text, p_verified boolean, p_detail jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into core.backups (kind, started_at, status, location, size_bytes, checksum, verified, detail)
  values (p_kind, p_started, p_status, p_location, p_size, p_checksum, p_verified, coalesce(p_detail, '{}'::jsonb));
  if p_status <> 'success' or not p_verified then
    perform core.notify(m.user_id, m.family_id, 'backup_failed', 'Sao lưu chưa thành công',
      'Bản sao lưu ' || p_kind || ' lúc ' || to_char(p_started at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY') ||
      ' thất bại hoặc chưa khôi phục thử được. Xem mục Sao lưu.', '/sao-luu', null)
    from core.memberships m where m.status = 'active' and m.role_key in ('owner','admin');
  end if;
end $$;
revoke execute on function core.record_backup(text, timestamptz, text, text, bigint, text, boolean, jsonb) from public, anon, authenticated;
