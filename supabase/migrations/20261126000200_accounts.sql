-- =====================================================================
-- Migration 0002 · Tài khoản, vai trò, khởi tạo Owner, bàn giao, khôi phục
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. RLS cho gia đình, thành viên, vai trò, module, chia sẻ
-- ---------------------------------------------------------------------
alter table core.families enable row level security;
create policy families_read on core.families for select to authenticated using (core.is_member(id));

alter table core.memberships enable row level security;
create policy memberships_read on core.memberships for select to authenticated
  using (user_id = auth.uid() or core.is_member(family_id));

alter table core.roles enable row level security;
create policy roles_read on core.roles for select to authenticated using (true);
alter table core.role_permissions enable row level security;
create policy role_permissions_read on core.role_permissions for select to authenticated using (true);
alter table core.modules enable row level security;
create policy modules_read on core.modules for select to authenticated using (true);
alter table core.retention_policies enable row level security;
create policy retention_read on core.retention_policies for select to authenticated using (true);
alter table core.trash_tables enable row level security;
create policy trash_tables_read on core.trash_tables for select to authenticated using (true);

alter table core.record_shares enable row level security;
create policy shares_read on core.record_shares for select to authenticated
  using (grantee_user = auth.uid() or created_by = auth.uid() or core.is_admin(family_id));

alter table core.activity_log enable row level security;
create policy log_read on core.activity_log for select to authenticated
  using (actor = auth.uid() or (family_id is not null and core.is_admin(family_id)));

alter table core.installation enable row level security;   -- không policy nào: chỉ hàm definer đọc được
alter table core.file_links enable row level security;
create policy file_links_read on core.file_links for select to authenticated
  using (exists (select 1 from core.files f where f.id = file_id));   -- RLS của files áp dụng

-- Quyền ở mức bảng: giao diện CHỈ đọc trực tiếp; mọi thay đổi đi qua hàm có kiểm tra.
grant select on core.families, core.memberships, core.roles, core.role_permissions, core.modules,
  core.retention_policies, core.trash_tables, core.record_shares, core.activity_log, core.record_versions,
  core.files, core.file_links, core.notifications, core.backups to authenticated;
grant all on all tables in schema core to service_role;
grant execute on all functions in schema core to authenticated, service_role;
-- Thu hồi lại các hàm chỉ dành cho máy chủ (cấp ở trên bằng 'all functions').
revoke execute on function core.write_log(uuid, text, text, text, uuid, jsonb, text) from authenticated;
revoke execute on function core.notify(uuid, uuid, text, text, text, text, text) from authenticated;
revoke execute on function core.notify_admins(uuid, text, text, text, text) from authenticated;
revoke execute on function core.record_backup(text, timestamptz, text, text, bigint, text, boolean, jsonb) from authenticated;

-- ---------------------------------------------------------------------
-- 2. Trạng thái của tôi (giao diện gọi khi mở ứng dụng)
-- ---------------------------------------------------------------------
create or replace function core.whoami() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_email text; v_m record; v_can_bootstrap boolean;
begin
  if auth.uid() is null then return jsonb_build_object('signed_in', false); end if;
  select email into v_email from auth.users where id = auth.uid();
  select m.*, f.name as family_name, f.auto_lock_minutes into v_m
  from core.memberships m join core.families f on f.id = m.family_id
  where m.user_id = auth.uid() and m.status in ('active','invited')
  order by (m.status = 'active') desc, m.created_at limit 1;
  v_can_bootstrap := not exists (select 1 from core.families)
    and exists (select 1 from core.installation i where lower(i.owner_email) = lower(v_email));
  return jsonb_build_object(
    'signed_in', true, 'user_id', auth.uid(), 'email', v_email,
    'aal', coalesce(auth.jwt() ->> 'aal', 'aal1'),
    'has_mfa', core.user_has_verified_mfa(auth.uid()),
    'can_bootstrap', v_can_bootstrap,
    'installation_ready', exists (select 1 from core.installation),
    'membership', case when v_m.id is null then null else jsonb_build_object(
      'id', v_m.id, 'family_id', v_m.family_id, 'family_name', v_m.family_name, 'role', v_m.role_key,
      'status', v_m.status, 'display_name', v_m.display_name, 'auto_lock_minutes', v_m.auto_lock_minutes) end,
    'recovery_codes_left', (select count(*) from core.recovery_codes rc where rc.user_id = auth.uid() and rc.used_at is null));
end $$;

-- ---------------------------------------------------------------------
-- 3. Khởi tạo gia đình đầu tiên — CHỈ email đã khai báo trong core.installation
-- ---------------------------------------------------------------------
create or replace function core.bootstrap_owner(p_family_name text, p_display_name text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_email text; v_family uuid;
begin
  perform pg_advisory_xact_lock(hashtext('core.bootstrap_owner'));
  select email into v_email from auth.users where id = auth.uid();
  if v_email is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  if exists (select 1 from core.families) then
    raise exception 'Hệ thống đã được khởi tạo' using errcode = '42501';
  end if;
  if not exists (select 1 from core.installation where lower(owner_email) = lower(v_email)) then
    raise exception 'Tài khoản này không phải chủ hệ thống đã khai báo khi cài đặt' using errcode = '42501';
  end if;
  insert into core.families (name) values (trim(p_family_name)) returning id into v_family;
  insert into core.memberships (family_id, user_id, role_key, status, display_name, accepted_at)
  values (v_family, auth.uid(), 'owner', 'active', trim(p_display_name), now());
  perform core.write_log(v_family, 'bootstrap', 'core', 'core.families', v_family, jsonb_build_object('name', p_family_name));
  return v_family;
end $$;

-- ---------------------------------------------------------------------
-- 4. Lời mời: Edge Function invite-member tạo tài khoản, rồi gọi hàm này (service_role).
--    Người được mời tự chấp nhận. Lời mời KHÔNG BAO GIỜ cấp quyền quản trị.
-- ---------------------------------------------------------------------
create or replace function core.create_invitation(p_inviter uuid, p_family uuid, p_user uuid,
  p_display_name text, p_role text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_inviter_role text;
begin
  select role_key into v_inviter_role from core.memberships
  where family_id = p_family and user_id = p_inviter and status = 'active';
  if coalesce(v_inviter_role, '') not in ('owner','admin') then
    raise exception 'Chỉ quản trị viên được mời thành viên' using errcode = '42501';
  end if;
  if p_role not in ('adult','child','guest') then
    raise exception 'Lời mời chỉ cấp vai trò Người lớn, Con hoặc Khách. Quyền quản trị cấp riêng sau khi người đó bật 2 lớp.'
      using errcode = '22023';
  end if;
  insert into core.memberships (family_id, user_id, role_key, status, display_name, invited_by)
  values (p_family, p_user, p_role, 'invited', trim(p_display_name), p_inviter)
  on conflict (family_id, user_id) do update set status = 'invited', role_key = excluded.role_key,
    display_name = excluded.display_name, invited_by = excluded.invited_by, updated_at = now()
    where core.memberships.status = 'removed'
  returning id into v_id;
  if v_id is null then raise exception 'Người này đã là thành viên' using errcode = '23505'; end if;
  insert into core.activity_log (family_id, actor, action, module, record_table, record_id, detail)
  values (p_family, p_inviter, 'invite', 'core', 'core.memberships', v_id, jsonb_build_object('role', p_role, 'name', p_display_name));
  return v_id;
end $$;
revoke execute on function core.create_invitation(uuid, uuid, uuid, text, text) from public, anon, authenticated;

create or replace function core.accept_invitation() returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_m record;
begin
  update core.memberships set status = 'active', accepted_at = now(), updated_at = now()
  where user_id = auth.uid() and status = 'invited' returning * into v_m;
  if v_m.id is null then raise exception 'Không có lời mời nào đang chờ' using errcode = 'P0002'; end if;
  perform core.write_log(v_m.family_id, 'accept_invite', 'core', 'core.memberships', v_m.id);
  perform core.notify_admins(v_m.family_id, 'member_joined', v_m.display_name || ' đã tham gia gia đình', '', '/thanh-vien');
  return v_m.family_id;
end $$;

-- ---------------------------------------------------------------------
-- 5. Đổi vai trò. Cấp admin / backup_admin: chỉ Owner, phiên 2 lớp, người nhận đã bật 2 lớp.
--    Không ai đổi được vai trò owner bằng hàm này (dùng quy trình bàn giao).
-- ---------------------------------------------------------------------
create or replace function core.set_member_role(p_membership uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_m record;
begin
  select * into v_m from core.memberships where id = p_membership;
  if v_m.id is null then raise exception 'Không tìm thấy thành viên' using errcode = 'P0002'; end if;
  if not core.is_admin(v_m.family_id) then
    raise exception 'Cần quyền quản trị và phiên đã xác thực 2 lớp' using errcode = '42501';
  end if;
  if v_m.role_key = 'owner' or p_role = 'owner' then
    raise exception 'Quyền chủ hệ thống chỉ chuyển bằng quy trình bàn giao' using errcode = '42501';
  end if;
  if v_m.user_id = auth.uid() then raise exception 'Không tự đổi vai trò của chính mình' using errcode = '42501'; end if;
  if p_role in ('admin','backup_admin') or v_m.role_key in ('admin','backup_admin') then
    if not core.is_owner(v_m.family_id) then
      raise exception 'Chỉ chủ hệ thống được cấp hoặc thu hồi quyền quản trị' using errcode = '42501';
    end if;
  end if;
  if p_role in ('admin','backup_admin') and not core.user_has_verified_mfa(v_m.user_id) then
    raise exception 'Người này cần bật xác thực 2 lớp trước khi nhận quyền quản trị' using errcode = '42501';
  end if;
  if v_m.status <> 'active' then raise exception 'Thành viên chưa kích hoạt' using errcode = '22023'; end if;
  if p_role not in (select key from core.roles) then raise exception 'Vai trò không hợp lệ' using errcode = '22023'; end if;
  update core.memberships set role_key = p_role, updated_at = now() where id = p_membership;
  perform core.write_log(v_m.family_id, 'change_role', 'core', 'core.memberships', p_membership,
    jsonb_build_object('from', v_m.role_key, 'to', p_role));
  perform core.notify(v_m.user_id, v_m.family_id, 'role_changed', 'Vai trò của bạn đã thay đổi',
    'Vai trò mới: ' || (select name from core.roles where key = p_role), '/thanh-vien', null);
end $$;

create or replace function core.set_member_status(p_membership uuid, p_status text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_m record;
begin
  select * into v_m from core.memberships where id = p_membership;
  if v_m.id is null or not core.is_admin(v_m.family_id) then
    raise exception 'Cần quyền quản trị và phiên đã xác thực 2 lớp' using errcode = '42501';
  end if;
  if v_m.role_key = 'owner' then raise exception 'Không thể khóa chủ hệ thống' using errcode = '42501'; end if;
  if v_m.role_key in ('admin','backup_admin') and not core.is_owner(v_m.family_id) then
    raise exception 'Chỉ chủ hệ thống được khóa quản trị viên' using errcode = '42501';
  end if;
  if p_status not in ('active','suspended','removed') then raise exception 'Trạng thái không hợp lệ' using errcode = '22023'; end if;
  update core.memberships set status = p_status, updated_at = now() where id = p_membership;
  if p_status <> 'active' then delete from auth.sessions where user_id = v_m.user_id; end if;
  perform core.write_log(v_m.family_id, 'change_status', 'core', 'core.memberships', p_membership,
    jsonb_build_object('from', v_m.status, 'to', p_status));
end $$;

create or replace function core.update_family_settings(p_family uuid, p_name text, p_quota_mb integer,
  p_auto_lock integer) returns void
language plpgsql security definer set search_path = '' as $$
declare v_old record;
begin
  if not core.is_admin(p_family) then raise exception 'Cần quyền quản trị và phiên 2 lớp' using errcode = '42501'; end if;
  select * into v_old from core.families where id = p_family;
  update core.families set name = coalesce(trim(p_name), name), storage_quota_mb = coalesce(p_quota_mb, storage_quota_mb),
    auto_lock_minutes = coalesce(p_auto_lock, auto_lock_minutes), updated_at = now() where id = p_family;
  perform core.write_log(p_family, 'update_settings', 'core', 'core.families', p_family,
    jsonb_build_object('before', jsonb_build_object('name', v_old.name, 'quota_mb', v_old.storage_quota_mb, 'auto_lock', v_old.auto_lock_minutes),
                       'after', jsonb_build_object('name', p_name, 'quota_mb', p_quota_mb, 'auto_lock', p_auto_lock)));
end $$;

create or replace function core.update_retention(p_family uuid, p_kind text, p_days integer) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not core.is_owner(p_family) then raise exception 'Chỉ chủ hệ thống đổi thời hạn lưu giữ' using errcode = '42501'; end if;
  if p_kind = 'activity' and p_days < 365 then raise exception 'Nhật ký giữ tối thiểu 365 ngày' using errcode = '22023'; end if;
  if p_days < 7 then raise exception 'Thời hạn tối thiểu 7 ngày' using errcode = '22023'; end if;
  update core.retention_policies set trash_days = p_days where data_kind = p_kind;
  perform core.write_log(p_family, 'update_retention', 'core', null, null, jsonb_build_object('kind', p_kind, 'days', p_days));
end $$;

-- ---------------------------------------------------------------------
-- 6. Bàn giao quyền chủ hệ thống: khởi động → người nhận chấp nhận (2 lớp) → chờ 72 giờ → hoàn tất
-- ---------------------------------------------------------------------
create table core.owner_transfers (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  from_user uuid not null references auth.users(id),
  to_user uuid not null references auth.users(id),
  status text not null default 'pending' check (status in ('pending','accepted','cancelled','completed')),
  created_at timestamptz not null default now(),
  accepted_at timestamptz,
  executable_at timestamptz,
  finished_at timestamptz
);
create unique index owner_transfers_one_open on core.owner_transfers (family_id) where status in ('pending','accepted');
alter table core.owner_transfers enable row level security;
create policy transfers_read on core.owner_transfers for select to authenticated
  using (from_user = auth.uid() or to_user = auth.uid() or core.is_admin(family_id));
grant select on core.owner_transfers to authenticated;

create or replace function core.start_owner_transfer(p_to_membership uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_to record; v_id uuid;
begin
  select * into v_to from core.memberships where id = p_to_membership;
  if v_to.id is null or not core.is_owner(v_to.family_id) then
    raise exception 'Chỉ chủ hệ thống (phiên 2 lớp) được bàn giao' using errcode = '42501';
  end if;
  if v_to.status <> 'active' or v_to.role_key not in ('admin','backup_admin','adult') then
    raise exception 'Người nhận phải là thành viên người lớn đang hoạt động' using errcode = '22023';
  end if;
  if not core.user_has_verified_mfa(v_to.user_id) then
    raise exception 'Người nhận cần bật xác thực 2 lớp trước' using errcode = '42501';
  end if;
  insert into core.owner_transfers (family_id, from_user, to_user) values (v_to.family_id, auth.uid(), v_to.user_id)
  returning id into v_id;
  perform core.write_log(v_to.family_id, 'owner_transfer_start', 'core', 'core.owner_transfers', v_id,
    jsonb_build_object('to', v_to.user_id));
  perform core.notify(v_to.user_id, v_to.family_id, 'owner_transfer', 'Bạn được đề nghị nhận quyền chủ hệ thống',
    'Mở mục Bảo mật để chấp nhận hoặc từ chối.', '/bao-mat', 'owner_transfer:' || v_id);
  return v_id;
end $$;

create or replace function core.accept_owner_transfer(p_id uuid) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare v_t record;
begin
  if not core.has_aal2() then raise exception 'Cần phiên đã xác thực 2 lớp' using errcode = '42501'; end if;
  update core.owner_transfers set status = 'accepted', accepted_at = now(), executable_at = now() + interval '72 hours'
  where id = p_id and to_user = auth.uid() and status = 'pending' returning * into v_t;
  if v_t.id is null then raise exception 'Không có yêu cầu bàn giao hợp lệ' using errcode = 'P0002'; end if;
  perform core.write_log(v_t.family_id, 'owner_transfer_accept', 'core', 'core.owner_transfers', p_id);
  perform core.notify(v_t.from_user, v_t.family_id, 'owner_transfer', 'Người nhận đã chấp nhận bàn giao',
    'Bàn giao có hiệu lực sau 72 giờ. Bạn vẫn có thể hủy trong mục Bảo mật.', '/bao-mat', null);
  return v_t.executable_at;
end $$;

create or replace function core.cancel_owner_transfer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t record;
begin
  update core.owner_transfers set status = 'cancelled', finished_at = now()
  where id = p_id and status in ('pending','accepted') and (from_user = auth.uid() or to_user = auth.uid())
  returning * into v_t;
  if v_t.id is null then raise exception 'Không hủy được' using errcode = '42501'; end if;
  perform core.write_log(v_t.family_id, 'owner_transfer_cancel', 'core', 'core.owner_transfers', p_id);
  perform core.notify(case when auth.uid() = v_t.from_user then v_t.to_user else v_t.from_user end, v_t.family_id,
    'owner_transfer', 'Yêu cầu bàn giao đã bị hủy', '', '/bao-mat', null);
end $$;

create or replace function core.complete_owner_transfer(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_t record;
begin
  select * into v_t from core.owner_transfers where id = p_id for update;
  if v_t.id is null or v_t.status <> 'accepted' or auth.uid() is null or (auth.uid() not in (v_t.from_user, v_t.to_user)) then
    raise exception 'Không có bàn giao hợp lệ' using errcode = '42501';
  end if;
  if now() < v_t.executable_at then
    raise exception 'Chưa hết thời gian chờ (hiệu lực từ %)', to_char(v_t.executable_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY')
      using errcode = '42501';
  end if;
  update core.memberships set role_key = 'admin', updated_at = now()
    where family_id = v_t.family_id and user_id = v_t.from_user and role_key = 'owner';
  update core.memberships set role_key = 'owner', updated_at = now()
    where family_id = v_t.family_id and user_id = v_t.to_user and status = 'active';
  if not found then raise exception 'Người nhận không còn là thành viên hoạt động' using errcode = '22023'; end if;
  update core.owner_transfers set status = 'completed', finished_at = now() where id = p_id;
  perform core.write_log(v_t.family_id, 'owner_transfer_complete', 'core', 'core.owner_transfers', p_id,
    jsonb_build_object('from', v_t.from_user, 'to', v_t.to_user));
  perform core.notify_admins(v_t.family_id, 'owner_transfer', 'Đã hoàn tất bàn giao chủ hệ thống', '', '/bao-mat');
end $$;

-- ---------------------------------------------------------------------
-- 7. Mã khôi phục 2 lớp (10 mã dùng một lần, chỉ lưu bản băm bcrypt)
-- ---------------------------------------------------------------------
create table core.recovery_codes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  code_hash text not null,
  created_at timestamptz not null default now(),
  used_at timestamptz
);
alter table core.recovery_codes enable row level security;   -- không policy: không ai đọc trực tiếp được

create or replace function core.set_recovery_codes(p_codes text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not core.has_aal2() then raise exception 'Cần phiên đã xác thực 2 lớp' using errcode = '42501'; end if;
  if array_length(p_codes, 1) <> 10 or exists (select 1 from unnest(p_codes) c where c !~ '^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$') then
    raise exception 'Cần đúng 10 mã dạng XXXX-XXXX-XXXX' using errcode = '22023';
  end if;
  delete from core.recovery_codes where user_id = auth.uid();
  insert into core.recovery_codes (user_id, code_hash)
  select auth.uid(), extensions.crypt(c, extensions.gen_salt('bf', 10)) from unnest(p_codes) c;
  perform core.write_log((select family_id from core.memberships where user_id = auth.uid() and status = 'active' limit 1),
    'recovery_codes_created', 'core');
end $$;

-- Chỉ Edge Function recover-mfa (service_role) gọi được.
create or replace function core.consume_recovery_code(p_user uuid, p_code text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from core.recovery_codes
  where user_id = p_user and used_at is null and code_hash = extensions.crypt(upper(trim(p_code)), code_hash)
  limit 1 for update;
  insert into core.activity_log (family_id, actor, action, module, detail, status)
  values ((select family_id from core.memberships where user_id = p_user and status = 'active' limit 1), p_user,
          'recovery_code_use', 'core', '{}'::jsonb, case when v_id is null then 'failure' else 'success' end);
  if v_id is null then return false; end if;
  update core.recovery_codes set used_at = now() where id = v_id;
  return true;
end $$;
revoke execute on function core.consume_recovery_code(uuid, text) from public, anon, authenticated;

-- Chống dò mã: tối đa 5 lần sai mỗi giờ (Edge Function kiểm tra trước khi thử).
create or replace function core.recovery_attempts_last_hour(p_user uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer from core.activity_log
  where actor = p_user and action = 'recovery_code_use' and status = 'failure' and created_at > now() - interval '1 hour'
$$;
revoke execute on function core.recovery_attempts_last_hour(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 8. Khôi phục khẩn cấp: quản trị dự phòng / quản trị gửi yêu cầu → chờ 48 giờ, chủ tài khoản hủy được
--    → Edge Function emergency-recovery gỡ 2 lớp + gửi email đặt lại mật khẩu cho CHÍNH chủ tài khoản.
-- ---------------------------------------------------------------------
create table core.emergency_requests (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  requested_by uuid not null references auth.users(id),
  target_user uuid not null references auth.users(id),
  reason text not null check (char_length(reason) between 10 and 1000),
  status text not null default 'waiting' check (status in ('waiting','cancelled','executed')),
  created_at timestamptz not null default now(),
  executable_at timestamptz not null default now() + interval '48 hours',
  finished_at timestamptz
);
create unique index emergency_one_open on core.emergency_requests (target_user) where status = 'waiting';
alter table core.emergency_requests enable row level security;
create policy emergency_read on core.emergency_requests for select to authenticated
  using (requested_by = auth.uid() or target_user = auth.uid() or core.is_admin(family_id));
grant select on core.emergency_requests to authenticated;

create or replace function core.request_emergency_recovery(p_target_membership uuid, p_reason text) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_t record; v_me text; v_id uuid;
begin
  select * into v_t from core.memberships where id = p_target_membership and status = 'active';
  if v_t.id is null then raise exception 'Không tìm thấy thành viên' using errcode = 'P0002'; end if;
  v_me := core.my_role(v_t.family_id);
  if coalesce(v_me, '') not in ('owner','admin','backup_admin') or not core.has_aal2() then
    raise exception 'Chỉ quản trị hoặc quản trị dự phòng (phiên 2 lớp) được gửi yêu cầu' using errcode = '42501';
  end if;
  if v_t.user_id = auth.uid() then raise exception 'Không tự gửi cho chính mình' using errcode = '22023'; end if;
  insert into core.emergency_requests (family_id, requested_by, target_user, reason)
  values (v_t.family_id, auth.uid(), v_t.user_id, trim(p_reason)) returning id into v_id;
  perform core.write_log(v_t.family_id, 'emergency_request', 'core', 'core.emergency_requests', v_id,
    jsonb_build_object('target', v_t.user_id));
  perform core.notify(v_t.user_id, v_t.family_id, 'emergency', 'Có yêu cầu khôi phục khẩn cấp tài khoản của bạn',
    'Nếu không phải bạn nhờ, hãy HỦY ngay trong mục Bảo mật. Yêu cầu có hiệu lực sau 48 giờ.', '/bao-mat',
    'emergency:' || v_id);
  return v_id;
end $$;

create or replace function core.cancel_emergency_recovery(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_r record;
begin
  update core.emergency_requests set status = 'cancelled', finished_at = now()
  where id = p_id and status = 'waiting' and (target_user = auth.uid() or requested_by = auth.uid())
  returning * into v_r;
  if v_r.id is null then raise exception 'Không hủy được' using errcode = '42501'; end if;
  perform core.write_log(v_r.family_id, 'emergency_cancel', 'core', 'core.emergency_requests', p_id);
end $$;

-- Gọi từ Edge Function (service_role) ngay trước khi thực hiện.
create or replace function core.claim_emergency_recovery(p_id uuid, p_caller uuid) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_r record;
begin
  update core.emergency_requests set status = 'executed', finished_at = now()
  where id = p_id and status = 'waiting' and requested_by = p_caller and executable_at <= now()
  returning * into v_r;
  if v_r.id is null then raise exception 'Yêu cầu không hợp lệ hoặc chưa hết 48 giờ' using errcode = '42501'; end if;
  insert into core.activity_log (family_id, actor, action, module, record_table, record_id, detail)
  values (v_r.family_id, p_caller, 'emergency_execute', 'core', 'core.emergency_requests', p_id,
          jsonb_build_object('target', v_r.target_user));
  return v_r.target_user;
end $$;
revoke execute on function core.claim_emergency_recovery(uuid, uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 9. Thiết bị & phiên đăng nhập của chính tôi; đăng xuất từ xa
-- ---------------------------------------------------------------------
create or replace function core.my_sessions()
returns table (id uuid, created_at timestamptz, updated_at timestamptz, user_agent text, ip text, aal text)
language sql stable security definer set search_path = '' as $$
  select s.id, s.created_at, s.updated_at, s.user_agent, host(s.ip), s.aal::text
  from auth.sessions s where s.user_id = auth.uid() order by s.updated_at desc nulls last
$$;

create or replace function core.revoke_session(p_session uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from auth.sessions where id = p_session and user_id = auth.uid();
  if not found then raise exception 'Không tìm thấy phiên' using errcode = 'P0002'; end if;
  perform core.write_log((select family_id from core.memberships where user_id = auth.uid() and status = 'active' limit 1),
    'revoke_session', 'core', null, null, jsonb_build_object('session', p_session));
end $$;

-- Ghi nhận đăng nhập; báo khi gặp thiết bị lạ.
create table core.known_devices (
  user_id uuid not null references auth.users(id) on delete cascade,
  device_hash text not null,
  label text not null,
  first_seen timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (user_id, device_hash)
);
alter table core.known_devices enable row level security;
create policy devices_read on core.known_devices for select to authenticated using (user_id = auth.uid());
grant select on core.known_devices to authenticated;

create or replace function core.register_login(p_device_label text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare v_family uuid; v_hash text; v_new boolean;
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  v_hash := encode(extensions.digest(coalesce((current_setting('request.headers', true))::jsonb ->> 'user-agent', p_device_label), 'sha256'), 'hex');
  select family_id into v_family from core.memberships where user_id = auth.uid() and status = 'active' limit 1;
  insert into core.known_devices (user_id, device_hash, label) values (auth.uid(), v_hash, left(p_device_label, 200))
  on conflict (user_id, device_hash) do update set last_seen = now()
  returning (xmax = 0) into v_new;
  perform core.write_log(v_family, 'login', 'core', null, null, jsonb_build_object('device', left(p_device_label, 200), 'new_device', v_new));
  if v_new and (select count(*) from core.known_devices where user_id = auth.uid()) > 1 then
    perform core.notify(auth.uid(), v_family, 'security', 'Đăng nhập từ thiết bị mới',
      left(p_device_label, 200) || '. Nếu không phải bạn, hãy đăng xuất phiên đó và đổi mật khẩu.', '/bao-mat', null);
  end if;
  return v_new;
end $$;

grant execute on all functions in schema core to authenticated;
revoke execute on function core.write_log(uuid, text, text, text, uuid, jsonb, text) from authenticated;
revoke execute on function core.notify(uuid, uuid, text, text, text, text, text) from authenticated;
revoke execute on function core.notify_admins(uuid, text, text, text, text) from authenticated;
revoke execute on function core.record_backup(text, timestamptz, text, text, bigint, text, boolean, jsonb) from authenticated;
revoke execute on function core.create_invitation(uuid, uuid, uuid, text, text) from authenticated;
revoke execute on function core.consume_recovery_code(uuid, text) from authenticated;
revoke execute on function core.recovery_attempts_last_hour(uuid) from authenticated;
revoke execute on function core.claim_emergency_recovery(uuid, uuid) from authenticated;
grant all on all tables in schema core to service_role;
grant execute on all functions in schema core to service_role;
