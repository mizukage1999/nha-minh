-- =====================================================================
-- Migration 0015 · RÀ SOÁT BẢO MẬT (không đổi dữ liệu, không đổi quyền người dùng)
--  1. Vá: người đăng nhập tự gọi core.dec() trên cột mã hóa → đọc được số giấy tờ / ghi chú khám
--     mà KHÔNG cần xác thực lại và KHÔNG ghi nhật ký. Nay: cột *_enc không SELECT được, core.enc/dec chỉ dùng nội bộ.
--  2. Vá: people.person_by_id() trả nguyên hồ sơ cho bất kỳ ai (kể cả chưa đăng nhập) nếu biết mã.
--  3. Vá: core.storage_used_bytes() cho biết dung lượng của gia đình khác.
--  4. Người chưa đăng nhập (anon) không gọi được hàm nào, không vào được schema nào của ứng dụng.
--  5. Lệnh "revoke ... from authenticated" trước đây không có tác dụng (PUBLIC vẫn được gọi) → các tác vụ định kỳ
--     (nhắc thuốc, mở hộp thời gian, tạo danh mục mặc định) nay chỉ cron / service_role gọi được.
--  6. Hàm tạo SAU migration này mặc định KHÔNG ai gọi được — phải grant rõ ràng.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Cột mã hóa
-- ---------------------------------------------------------------------
-- Ghi chú khám đã giải mã: đọc lại bản ghi theo mã (không nhận dữ liệu do người gọi đưa vào) và kiểm tra quyền.
create or replace function health.record_notes(p_id uuid) returns text
language plpgsql stable security definer set search_path = '' as $$
declare r record;
begin
  select id, family_id, owner_id, visibility, notes_enc into r from health.records where id = p_id and deleted_at is null;
  if r.id is null or r.notes_enc is null then return null; end if;
  if not (core.row_visible(r.family_id, r.owner_id, r.visibility, 'health') or core.is_shared('health.records', r.id, 'view')) then return null; end if;
  return core.dec(r.notes_enc);
end $$;
grant execute on function health.record_notes(uuid) to authenticated;

create or replace view health.records_v with (security_invoker = true) as
  select r.id, r.family_id, r.owner_id, r.visibility, r.person_id, r.kind, r.title, r.occurred_on, r.facility, r.doctor,
         health.record_notes(r.id) as notes, r.file_ids, r.is_protected, r.version, r.created_by, r.created_at, r.updated_at
  from health.records r where r.deleted_at is null;

-- Cột *_enc: bỏ quyền SELECT cả bảng, cấp lại theo từng cột trừ cột mã hóa.
do $$ declare t text; cols text; begin
  foreach t in array array['documents.documents', 'health.records'] loop
    select string_agg(quote_ident(column_name), ', ' order by ordinal_position) into cols
    from information_schema.columns where table_schema || '.' || table_name = t and column_name not like '%\_enc' escape '\';
    execute format('revoke select on %s from authenticated', t);
    execute format('grant select (%s) on %s to authenticated', cols, t);
  end loop;
end $$;

revoke execute on function core.enc(text), core.dec(bytea) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 2–3. Hàm trả dữ liệu mà không kiểm tra quyền
-- ---------------------------------------------------------------------
-- Dùng trong RLS (quan hệ, trường tùy chỉnh) và nhắc sự kiện: chỉ trả hồ sơ người gọi được xem/sửa, còn lại null.
create or replace function people.person_by_id(p_id uuid) returns people.persons
language plpgsql stable security definer set search_path = '' as $$
declare p people.persons;
begin
  select * into p from people.persons where id = p_id;
  if p.id is null or not (people.can_view_person(p) or people.can_edit_person(p)) then return null; end if;
  return p;
end $$;

create or replace function core.storage_used_bytes(p_family uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select case when core.is_member(p_family) or auth.uid() is null
              then (select coalesce(sum(size_bytes), 0)::bigint from core.files where family_id = p_family) else 0 end
$$;

-- ---------------------------------------------------------------------
-- 4–6. Quyền gọi hàm
-- ---------------------------------------------------------------------
do $$
declare f record; s text;
  schemas text[] := array['core','finance','bills','calendar','people','documents','health','album','baby','tasks','shopping','home','notebook','inbox','ai','time_capsule','family_vault'];
  internal text[] := array['finance.ensure_default_categories','health.queue_med_reminders','time_capsule.queue_openings'];
begin
  for f in
    select p.oid::regprocedure as sig, n.nspname || '.' || p.proname as name,
      -- Trước đây ai được gọi: proacl null = mặc định PUBLIC (ứng dụng gọi); có mục 'authenticated' = đã cấp rõ ràng
      p.proacl is null or exists (select 1 from aclexplode(p.proacl) a where a.grantee = 'authenticated'::regrole) as app_used
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = any(schemas) and p.prokind = 'f'
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to service_role', f.sig);
    if f.app_used and not f.name = any(internal) then
      execute format('grant execute on function %s to authenticated', f.sig);
    else
      execute format('revoke execute on function %s from authenticated', f.sig);
    end if;
  end loop;
  foreach s in array schemas loop
    execute format('revoke usage on schema %I from anon', s);
    execute format('revoke all on all tables in schema %I from anon', s);
  end loop;
end $$;
-- Mặc định toàn cục (PostgreSQL không cho thu hồi theo từng schema): hàm do vai trò chạy migration tạo ra
-- từ nay KHÔNG ai gọi được cho đến khi grant rõ ràng.
alter default privileges revoke execute on functions from public;
