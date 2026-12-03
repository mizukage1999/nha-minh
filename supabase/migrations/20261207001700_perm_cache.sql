-- =====================================================================
-- Migration 0017 · TĂNG TỐC RLS — NHỚ TẠM KẾT QUẢ KIỂM TRA QUYỀN TRONG MỘT GIAO DỊCH
-- Mỗi dòng dữ liệu được RLS kiểm tra bằng ~10 truy vấn nhỏ (vai trò, quản trị, quyền module, chia sẻ…),
-- trong khi kết quả chỉ phụ thuộc (người dùng, gia đình, module) — không đổi giữa các dòng.
-- Nay kết quả được nhớ trong biến cục bộ của GIAO DỊCH (set_config(..., true)):
--   • khóa gồm toàn bộ JWT claims (sub, aal, amr…) → khác người / khác mức đăng nhập là khác khóa;
--   • tự xóa khi giao dịch kết thúc;
--   • bị vô hiệu ngay khi vai trò, quyền, chia sẻ hoặc module thay đổi (trigger tăng số thế hệ).
-- Ngữ nghĩa quyền KHÔNG đổi — toàn bộ kiểm thử phân quyền vẫn chạy.
-- =====================================================================

create or replace function core.perm_cache_key(p_parts text) returns text
language sql stable set search_path = '' as $$
  select 'nm.p' || md5(coalesce(current_setting('request.jwt.claims', true), '') || '|' ||
                       coalesce(current_setting('nm.gen', true), '') || '|' || p_parts)
$$;

-- Thay đổi quyền → thế hệ mới → mọi kết quả đã nhớ trong giao dịch hết hiệu lực.
create or replace function core.perm_cache_bump() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('nm.gen', coalesce(current_setting('nm.gen', true), '') || 'x', true);
  return null;
end $$;
revoke execute on function core.perm_cache_bump() from public, anon, authenticated;
do $$ declare t text; begin
  foreach t in array array['core.memberships','core.role_permissions','core.member_permissions','core.record_shares','core.modules'] loop
    execute format('drop trigger if exists perm_cache_bump on %s', t);
    execute format('create trigger perm_cache_bump after insert or update or delete or truncate on %s for each statement execute function core.perm_cache_bump()', t);
  end loop;
end $$;

create or replace function core.my_role(p_family uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare k text := core.perm_cache_key('role|' || coalesce(p_family::text, '')); v text; r text;
begin
  v := current_setting(k, true);
  if v is not null and v <> '' then return nullif(v, '-'); end if;
  select m.role_key into r from core.memberships m
  where m.family_id = p_family and m.user_id = auth.uid() and m.status = 'active';
  perform set_config(k, coalesce(r, '-'), true);
  return r;
end $$;

create or replace function core.can(p_family uuid, p_module text, p_action text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare k text := core.perm_cache_key('can|' || coalesce(p_family::text, '') || '|' || p_module || '|' || p_action); v text; r boolean; role text;
begin
  v := current_setting(k, true);
  if v is not null and v <> '' then return v = 't'; end if;
  role := core.my_role(p_family);
  r := case
    when role is null then false
    when role in ('child','guest') and core.child_locked(p_module) then false
    when core.is_admin(p_family) then true
    else core.can_user(p_family, auth.uid(), p_module, p_action) end;
  perform set_config(k, case when r then 't' else 'f' end, true);
  return r;
end $$;

-- Chia sẻ riêng: phần lớn người dùng không được chia sẻ gì → trả lời ngay mà không tra từng dòng.
create or replace function core.is_shared(p_table text, p_id uuid, p_action text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare k text := core.perm_cache_key('anyshare'); v text; r boolean;
begin
  v := current_setting(k, true);
  if v is null or v = '' then
    r := exists (select 1 from core.record_shares s where s.grantee_user = auth.uid() and (s.expires_at is null or s.expires_at > now()));
    v := case when r then 't' else 'f' end;
    perform set_config(k, v, true);
  end if;
  if v = 'f' then return false; end if;
  return exists (select 1 from core.record_shares s
    where s.record_table = p_table and s.record_id = p_id and s.grantee_user = auth.uid()
      and p_action = any(s.actions) and (s.expires_at is null or s.expires_at > now())
      and core.is_member(s.family_id));
end $$;

create index if not exists record_shares_grantee_idx on core.record_shares (grantee_user);
