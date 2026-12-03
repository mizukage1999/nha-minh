-- =====================================================================
-- Migration 0016 · TĂNG TỐC KIỂM TRA QUYỀN TỆP
-- Quy tắc "tệp đi theo bản ghi chứa nó" (0014) trước đây dò 15 bảng cho MỖI tệp → album lớn chậm.
-- Nay giữ một chỉ mục nhỏ tệp → bản ghi (core.file_ref_index), tự cập nhật bằng trigger;
-- mỗi tệp chỉ cần đọc đúng bản ghi chứa nó (theo khóa chính, vẫn qua RLS của người gọi).
-- Chỉ mục là dữ liệu dẫn xuất — không đổi dữ liệu người dùng, không đổi quyền.
-- =====================================================================

create table core.file_ref_index (
  file_id uuid not null,
  family_id uuid not null,
  record_table text not null,
  record_id uuid not null,
  primary key (file_id, record_table, record_id)
);
create index file_ref_index_record_idx on core.file_ref_index (record_table, record_id);
alter table core.file_ref_index enable row level security;
create policy file_ref_index_read on core.file_ref_index for select to authenticated using (core.is_member(family_id));
grant select on core.file_ref_index to authenticated;
grant all on core.file_ref_index to service_role;

-- Đồng bộ chỉ mục khi bản ghi chứa tệp thay đổi.
create or replace function core.sync_file_refs() returns trigger
language plpgsql security definer set search_path = '' as $$
declare tbl text := tg_table_schema || '.' || tg_table_name; r record; v jsonb; ids uuid[] := '{}'; rec jsonb;
begin
  if tg_op in ('UPDATE', 'DELETE') then
    delete from core.file_ref_index where record_table = tbl and record_id = old.id;
  end if;
  if tg_op = 'DELETE' then return old; end if;
  rec := to_jsonb(new);
  for r in select column_name, is_array from core.file_refs where table_name = tbl loop
    v := rec -> r.column_name;
    if v is null or jsonb_typeof(v) = 'null' then continue; end if;
    if jsonb_typeof(v) = 'array' then
      ids := ids || array(select x::uuid from jsonb_array_elements_text(v) x);
    else
      ids := ids || (v #>> '{}')::uuid;
    end if;
  end loop;
  insert into core.file_ref_index (file_id, family_id, record_table, record_id)
  select distinct f.id, f.family_id, tbl, new.id from core.files f where f.id = any(ids)
  on conflict do nothing;
  return new;
end $$;
revoke execute on function core.sync_file_refs() from public, anon, authenticated;

do $$ declare t text; begin
  for t in select distinct table_name from core.file_refs loop
    execute format('drop trigger if exists file_refs_sync on %s', t);
    execute format('create trigger file_refs_sync after insert or update or delete on %s for each row execute function core.sync_file_refs()', t);
  end loop;
end $$;

-- Dựng chỉ mục cho dữ liệu đang có.
do $$ declare r record; begin
  for r in select * from core.file_refs loop
    if r.is_array then
      execute format($q$insert into core.file_ref_index (file_id, family_id, record_table, record_id)
        select f.id, f.family_id, %L, t.id from %s t cross join lateral unnest(t.%I) x(fid) join core.files f on f.id = x.fid
        on conflict do nothing$q$, r.table_name, r.table_name, r.column_name);
    else
      execute format($q$insert into core.file_ref_index (file_id, family_id, record_table, record_id)
        select f.id, f.family_id, %L, t.id from %s t join core.files f on f.id = t.%I
        on conflict do nothing$q$, r.table_name, r.table_name, r.column_name);
    end if;
  end loop;
end $$;

-- Kiểm tra: người gọi đọc được ÍT NHẤT MỘT bản ghi chứa tệp (hoặc tệp gốc của ảnh thu nhỏ) — RLS của người gọi quyết định.
create or replace function core.file_ref_visible(p_id uuid, p_parent uuid, p_file_owner uuid, p_private boolean) returns boolean
language plpgsql stable security invoker set search_path = '' as $$
declare r record; v boolean;
begin
  for r in select distinct i.record_table, i.record_id from core.file_ref_index i
           where i.file_id = p_id or (p_parent is not null and i.file_id = p_parent) loop
    v := false;
    begin
      -- Truy vấn tĩnh (kế hoạch được lưu sẵn) cho từng bảng; RLS của người gọi áp dụng.
      if r.record_table = 'album.items' then
        select exists (select 1 from album.items x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'bills.periods' then
        select exists (select 1 from bills.periods x where x.id = r.record_id and (not p_private or x.created_by = p_file_owner)) into v;
      elsif r.record_table = 'documents.documents' then
        select exists (select 1 from documents.documents x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'family_vault.items' then
        select exists (select 1 from family_vault.items x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'finance.transactions' then
        select exists (select 1 from finance.transactions x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'health.records' then
        select exists (select 1 from health.records x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'health.vaccinations' then
        select exists (select 1 from health.vaccinations x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'home.items' then
        select exists (select 1 from home.items x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'home.service_log' then
        select exists (select 1 from home.service_log x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'inbox.items' then
        select exists (select 1 from inbox.items x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'notebook.recipes' then
        select exists (select 1 from notebook.recipes x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'people.persons' then
        select exists (select 1 from people.persons x where x.id = r.record_id and (not p_private or x.owner_id = p_file_owner)) into v;
      elsif r.record_table = 'time_capsule.entries' then
        select exists (select 1 from time_capsule.entries x where x.id = r.record_id and (not p_private or x.author_id = p_file_owner)) into v;
      else
        -- Bảng mới đăng ký sau này (chưa có nhánh riêng): truy vấn động.
        execute format('select exists (select 1 from %s where id = $1 and (not $2 or %I = $3))', r.record_table,
          (select owner_column from core.file_refs where table_name = r.record_table limit 1)) into v using r.record_id, p_private, p_file_owner;
      end if;
    exception when insufficient_privilege then v := false;
    end;
    if v then return true; end if;
  end loop;
  return false;
end $$;
-- Đắt hơn so sánh chủ tệp → để bộ lập kế hoạch kiểm tra sau cùng.
alter function core.file_ref_visible(uuid, uuid, uuid, boolean) cost 500;
alter function core.file_locked(uuid) cost 200;
grant execute on function core.file_ref_visible(uuid, uuid, uuid, boolean) to authenticated;

-- Khóa tệp giấy tờ được bảo vệ: dùng chỉ mục thay vì quét mảng.
create or replace function documents.file_lock(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select not core.recent_auth(10) and exists (
    select 1 from core.files f
    join core.file_ref_index i on i.record_table = 'documents.documents' and (i.file_id = f.id or i.file_id = f.parent_file)
    join documents.documents d on d.id = i.record_id and d.deleted_at is null and d.is_protected
    where f.id = p_file)
$$;
revoke execute on function documents.file_lock(uuid) from public, anon, authenticated;
grant execute on function documents.file_lock(uuid) to service_role;

-- Khóa tệp: phần lớn tệp (ảnh album…) không thuộc bảng nào có quy tắc khóa → trả lời ngay, không gọi từng quy tắc.
alter table core.file_lock_rules add column if not exists record_table text;
update core.file_lock_rules set record_table = 'documents.documents' where module_key = 'documents';
update core.file_lock_rules set record_table = 'time_capsule.entries' where module_key = 'time_capsule';
create or replace function core.file_locked(p_file uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare r record; v boolean; v_parent uuid;
begin
  if not exists (select 1 from core.file_lock_rules where record_table is null) then
    select parent_file into v_parent from core.files where id = p_file;
    if not exists (select 1 from core.file_ref_index i join core.file_lock_rules l on l.record_table = i.record_table
                   where i.file_id = p_file or (v_parent is not null and i.file_id = v_parent)) then
      return false;
    end if;
  end if;
  for r in select check_function from core.file_lock_rules loop
    execute format('select %s($1)', r.check_function) into v using p_file;
    if v then return true; end if;
  end loop;
  return false;
end $$;
alter function core.file_locked(uuid) cost 200;
