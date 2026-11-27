-- =====================================================================
-- Migration 0011 · GIAI ĐOẠN 6 — Hoàn thiện
--   Tìm kiếm toàn hệ thống · Bảng phân quyền chỉnh tay (chỉ chủ hệ thống) · Tình trạng hệ thống
-- Chỉ THÊM: không xóa / sửa dữ liệu cũ.
-- =====================================================================

-- Bỏ dấu tiếng Việt để tìm "pho bo" ra "Phở bò"
create or replace function core.fold(p text) returns text language sql immutable parallel safe as $$
  select lower(translate(coalesce(p, ''),
    'àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ',
    'aaaaaaaaaaaaaaaaaeeeeeeeeeeeiiiiiooooooooooooooooouuuuuuuuuuuyyyyydAAAAAAAAAAAAAAAAAEEEEEEEEEEEIIIIIOOOOOOOOOOOOOOOOOUUUUUUUUUUUYYYYYD'))
$$;

-- ---------------------------------------------------------------------
-- 1. Tìm kiếm toàn hệ thống — chạy với quyền NGƯỜI TÌM (security invoker): RLS từng bảng quyết định thấy gì.
--    Không tìm trong: Family Vault (mã hóa đầu cuối), số giấy tờ, ghi chú khám (đã mã hóa), thư hộp thời gian.
-- ---------------------------------------------------------------------
create or replace function core.search(p_family uuid, p_q text, p_limit int default 60)
returns table (module text, title text, snippet text, link text, at timestamptz)
language plpgsql stable security invoker set search_path = '' as $$
declare q text := '%' || core.fold(trim(p_q)) || '%';
begin
  if char_length(trim(coalesce(p_q, ''))) < 2 then return; end if;
  return query
  select * from (
    select 'people', coalesce(p.nickname, p.full_name), p.relation_label, '/thanh-vien/' || p.id, p.updated_at
      from people.persons p where p.family_id = p_family and core.fold(p.full_name || ' ' || coalesce(p.nickname, '')) like q
    union all select 'finance', coalesce(t.note, t.counterparty, 'Giao dịch'), to_char(t.amount, 'FM999G999G999G999') || ' đ · ' || to_char(t.occurred_on, 'DD/MM/YYYY'), '/tai-chinh?tab=transactions', t.created_at
      from finance.transactions t where t.family_id = p_family and core.fold(coalesce(t.note, '') || ' ' || coalesce(t.counterparty, '')) like q
    union all select 'bills', u.name, u.provider, '/hoa-don', u.updated_at from bills.utility_accounts u where u.family_id = p_family and core.fold(u.name || ' ' || coalesce(u.provider, '')) like q
    union all select 'shopping', i.name, case when i.bought then 'đã mua' else 'cần mua' end, '/mua-sam', i.updated_at from shopping.items i where i.family_id = p_family and core.fold(i.name) like q
    union all select 'album', a.title, 'Album', '/album?album=' || a.id, a.updated_at from album.albums a where a.family_id = p_family and core.fold(a.title || ' ' || coalesce(a.description, '')) like q
    union all select 'album', coalesce(i.caption, 'Ảnh'), i.place, '/album?anh=' || i.id, i.taken_at from album.items i where i.family_id = p_family and core.fold(coalesce(i.caption, '') || ' ' || coalesce(i.place, '')) like q
    union all select 'baby', m.title, to_char(m.occurred_on, 'DD/MM/YYYY'), '/hanh-trinh-cua-be?be=' || m.person_id, m.updated_at from baby.milestones m where m.family_id = p_family and core.fold(m.title || ' ' || coalesce(m.note, '')) like q
    union all select 'baby', left(d.body, 80), to_char(d.entry_date, 'DD/MM/YYYY'), '/hanh-trinh-cua-be?be=' || d.person_id, d.updated_at from baby.diary d where d.family_id = p_family and core.fold(d.body) like q
    union all select 'calendar', e.title, to_char(e.starts_at at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM/YYYY'), '/lich', e.updated_at from calendar.events e where e.family_id = p_family and core.fold(e.title || ' ' || coalesce(e.location, '') || ' ' || coalesce(e.notes, '')) like q
    union all select 'tasks', t.title, case t.status when 'done' then 'đã xong' else 'chưa xong' end, '/cong-viec', t.updated_at from tasks.tasks t where t.family_id = p_family and core.fold(t.title || ' ' || coalesce(t.notes, '')) like q
    union all select 'health', r.title, to_char(r.occurred_on, 'DD/MM/YYYY') || coalesce(' · ' || r.facility, ''), '/suc-khoe', r.updated_at from health.records r where r.family_id = p_family and core.fold(r.title || ' ' || coalesce(r.facility, '') || ' ' || coalesce(r.doctor, '')) like q
    union all select 'health', m.name, m.dosage_text, '/suc-khoe', m.updated_at from health.medications m where m.family_id = p_family and core.fold(m.name) like q
    union all select 'documents', d.title, coalesce('•••• ' || d.number_last4, '') || coalesce(' · cất ở ' || d.storage_place, ''), '/giay-to', d.updated_at from documents.documents d where d.family_id = p_family and core.fold(d.title || ' ' || coalesce(d.storage_place, '') || ' ' || coalesce(d.notes, '')) like q
    union all select 'home', h.name, concat_ws(' ', h.brand, h.model, h.location), '/nha-cua', h.updated_at from home.items h where h.family_id = p_family and core.fold(h.name || ' ' || coalesce(h.brand, '') || ' ' || coalesce(h.model, '') || ' ' || coalesce(h.serial_no, '')) like q
    union all select 'notebook', r.title, 'Công thức', '/so-tay', r.updated_at from notebook.recipes r where r.family_id = p_family and core.fold(r.title || ' ' || coalesce(r.ingredients, '')) like q
    union all select 'notebook', n.title, left(n.body, 80), '/so-tay', n.updated_at from notebook.notes n where n.family_id = p_family and core.fold(n.title || ' ' || coalesce(n.body, '')) like q
    union all select 'inbox', left(coalesce(i.body, i.url), 80), i.status, '/hop-thu', i.created_at from inbox.items i where i.family_id = p_family and core.fold(coalesce(i.body, '') || ' ' || coalesce(i.url, '')) like q
  ) x order by 5 desc nulls last limit least(greatest(p_limit, 1), 200);
end $$;
grant execute on function core.search(uuid, text, int) to authenticated;
grant execute on function core.fold(text) to authenticated;

-- ---------------------------------------------------------------------
-- 2. Bảng phân quyền: chủ hệ thống (2 lớp) bật/tắt từng quyền theo vai trò × module. Không có gì tự cấp.
--    Giới hạn cứng: không cấp Trợ lý AI cho trẻ em/khách; không đổi quyền của owner/admin (đã toàn quyền);
--    không cấp quyền "delete" / "share" cho khách.
-- ---------------------------------------------------------------------
create or replace function core.set_role_permission(p_family uuid, p_role text, p_module text, p_action text, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if core.my_role(p_family) is distinct from 'owner' or coalesce(auth.jwt() ->> 'aal', 'aal1') <> 'aal2' then
    raise exception 'Chỉ chủ hệ thống (đăng nhập 2 lớp) mới đổi phân quyền' using errcode = '42501'; end if;
  if p_role not in ('backup_admin','adult','child','guest') then raise exception 'Không đổi quyền của vai trò này' using errcode = '22023'; end if;
  if not exists (select 1 from core.modules where key = p_module) then raise exception 'Module không tồn tại' using errcode = '22023'; end if;
  if p_on and p_module = 'assistant' and p_role in ('child','guest') then raise exception 'Trẻ em và khách không dùng Trợ lý AI' using errcode = '42501'; end if;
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
grant execute on function core.set_role_permission(uuid, text, text, text, boolean) to authenticated;

create or replace function core.permission_matrix(p_family uuid)
returns table (role_key text, module_key text, module_name text, module_no smallint, actions text[])
language sql stable security definer set search_path = '' as $$
  select r.key, m.key, m.name, m.no,
    coalesce((select array_agg(rp.action order by rp.action) from core.role_permissions rp where rp.role_key = r.key and rp.module_key = m.key), '{}')
  from core.roles r cross join core.modules m
  where core.is_member(p_family) and r.key in ('backup_admin','adult','child','guest') and m.enabled
  order by r.key, m.no
$$;
grant execute on function core.permission_matrix(uuid) to authenticated;

-- ---------------------------------------------------------------------
-- 3. Tình trạng hệ thống (quản trị): dung lượng, sao lưu, khóa mã hóa, thông báo đẩy, AI, số bản ghi.
-- ---------------------------------------------------------------------
create or replace function core.system_health(p_family uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb; v_key boolean; v_cron boolean;
begin
  if not core.is_admin(p_family) then raise exception 'Chỉ quản trị viên' using errcode = '42501'; end if;
  begin select exists (select 1 from vault.decrypted_secrets where name = 'column_key') into v_key; exception when others then v_key := false; end;
  v_cron := exists (select 1 from pg_extension where extname = 'pg_cron');
  select jsonb_build_object(
    'db_bytes', pg_database_size(current_database()),
    'db_limit_bytes', 500 * 1024 * 1024,
    'storage_bytes', core.storage_used_bytes(p_family),
    'storage_quota_bytes', (select storage_quota_mb::bigint * 1048576 from core.families where id = p_family),
    'files', (select count(*) from core.files where family_id = p_family and deleted_at is null and kind = 'original'),
    'last_backup', (select jsonb_build_object('at', finished_at, 'status', status, 'verified', verified, 'kind', kind) from core.backups order by finished_at desc limit 1),
    'last_verified_backup_at', (select max(finished_at) from core.backups where status = 'success' and verified),
    'column_key', v_key,
    'cron', v_cron,
    'push_devices', (select count(*) from core.push_subscriptions s join core.memberships m on m.user_id = s.user_id and m.family_id = p_family),
    'push_pending', (select count(*) from core.notifications where family_id = p_family and push_state = 'pending'),
    'ai_enabled', coalesce((select enabled from ai.settings where family_id = p_family), false),
    'ai_month_spent_usd', ai.month_spent(p_family),
    'trash_items', (select count(*) from core.list_trash(p_family)),
    'members', (select count(*) from core.memberships where family_id = p_family and status = 'active'),
    'admins_with_mfa', (select count(*) from core.memberships m where m.family_id = p_family and m.status = 'active' and m.role_key in ('owner','admin','backup_admin')
                          and exists (select 1 from auth.mfa_factors f where f.user_id = m.user_id and f.status = 'verified')),
    'admins', (select count(*) from core.memberships m where m.family_id = p_family and m.status = 'active' and m.role_key in ('owner','admin','backup_admin')),
    'has_backup_admin', exists (select 1 from core.memberships where family_id = p_family and status = 'active' and role_key = 'backup_admin'),
    'modules_enabled', (select count(*) from core.modules where enabled),
    'activity_chain_ok', core.verify_activity_chain() is null
  ) into r;
  return r;
end $$;
grant execute on function core.system_health(uuid) to authenticated;

update core.modules set version = '1.1.0', updated_at = now() where key = 'notifications';
