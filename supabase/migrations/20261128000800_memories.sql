-- =====================================================================
-- Migration 0008 · GIAI ĐOẠN 3 — Kỷ niệm
--   MODULE 04 Album và kỷ niệm (schema album) · MODULE 05 Hành trình của bé (schema baby)
--   MODULE 16 Cây gia đình (dùng dữ liệu people) · MODULE 17 Hộp thời gian (schema time_capsule)
-- Chỉ THÊM: không xóa / sửa dữ liệu cũ.
-- =====================================================================

insert into core.retention_policies values ('memory', 'Hành trình của bé, hộp thời gian', 365) on conflict do nothing;

-- ---------------------------------------------------------------------
-- 0. Nền tảng dùng chung
-- ---------------------------------------------------------------------
-- 0a. Danh sách quyền của tôi (giao diện dùng để ẩn/hiện; quyền thật vẫn do RLS kiểm tra)
create or replace function core.my_permissions(p_family uuid) returns table (module_key text, action text)
language sql stable security definer set search_path = '' as $$
  select m.key, a.action
  from core.modules m cross join unnest(array['view','create','edit','delete','download','share']) a(action)
  where m.enabled and core.can(p_family, m.key, a.action)
$$;
grant execute on function core.my_permissions(uuid) to authenticated;

-- 0b. Cho phép thêm video & ghi âm (giữ bản gốc). Giới hạn 50 MB/tệp là giới hạn của gói Supabase Free.
update storage.buckets set allowed_mime_types = array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf',
  'video/mp4','video/quicktime','video/webm','audio/mpeg','audio/mp4','audio/webm','audio/ogg']
where id = 'family-files';

create or replace function core.allowed_mime(p_mime text) returns boolean language sql immutable as $$
  select p_mime in ('image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf',
                    'video/mp4','video/quicktime','video/webm','audio/mpeg','audio/mp4','audio/webm','audio/ogg')
$$;

create or replace function core.request_upload(p_family uuid, p_name text, p_mime text, p_size bigint,
  p_sha256 text, p_kind text default 'original', p_parent uuid default null, p_visibility text default 'family')
returns table (file_id uuid, object_path text, already_exists boolean)
language plpgsql security definer set search_path = '' as $$
declare v_quota bigint; v_used bigint; v_existing record; v_id uuid := gen_random_uuid(); v_path text; v_ext text;
begin
  if coalesce(core.my_role(p_family), 'guest') in ('guest','child') then
    raise exception 'Không có quyền tải tệp lên' using errcode = '42501';
  end if;
  if not core.allowed_mime(p_mime) then
    raise exception 'Loại tệp chưa được hỗ trợ' using errcode = '22023';
  end if;
  select f.* into v_existing from core.files f
    where f.family_id = p_family and f.sha256 = p_sha256 and f.kind = p_kind and f.status = 'ready'
      and f.deleted_at is null and (f.owner_id = auth.uid() or f.visibility <> 'private')
      and f.visibility = p_visibility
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

-- 0c. Điểm mở rộng quyền đọc tệp: module nào cần cho người khác đọc tệp riêng tư (vd. hộp thời gian đã mở)
--     thì cập nhật hàm này. Mặc định: không ai thêm.
create table core.file_access_rules (
  module_key text primary key references core.modules(key),
  check_function text not null          -- tên hàm (uuid) -> boolean, security definer
);
alter table core.file_access_rules enable row level security;

-- Ngược lại: module có thể KHÓA tệp tạm thời, kể cả với người tải lên (vd. thư trong hộp thời gian đã niêm phong)
create table core.file_lock_rules (
  module_key text primary key references core.modules(key),
  check_function text not null
);
alter table core.file_lock_rules enable row level security;

create or replace function core.file_locked(p_file uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare r record; v boolean;
begin
  for r in select check_function from core.file_lock_rules loop
    execute format('select %s($1)', r.check_function) into v using p_file;
    if v then return true; end if;
  end loop;
  return false;
end $$;
grant execute on function core.file_locked(uuid) to authenticated;

create or replace function core.file_extra_access(p_file uuid) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare r record; v boolean;
begin
  for r in select check_function from core.file_access_rules loop
    execute format('select %s($1)', r.check_function) into v using p_file;
    if v then return true; end if;
  end loop;
  return false;
end $$;
grant execute on function core.file_extra_access(uuid) to authenticated;

drop policy files_read on core.files;
create policy files_read on core.files for select to authenticated using (
  core.is_member(family_id) and deleted_at is null and (
    owner_id = auth.uid()
    or (visibility = 'family')
    or (visibility = 'admins' and core.is_admin(family_id))
    or core.is_shared('core.files', id, 'view')
    or core.file_extra_access(id))
  and (not core.file_locked(id) or core.file_extra_access(id)));

-- ---------------------------------------------------------------------
-- 1. Bật module + quyền theo vai trò
--    Người lớn / quản trị dự phòng: đầy đủ. Con: xem album, cây gia đình, hộp thời gian; viết thư vào hộp thời gian.
--    Khách: không có gì (quản trị có thể chia sẻ riêng từng mục).
-- ---------------------------------------------------------------------
update core.modules set enabled = true, version = '1.0.0', updated_at = now()
where key in ('album','baby','family_tree','time_capsule');
insert into core.role_permissions (role_key, module_key, action)
select r, m, a
from unnest(array['backup_admin','adult']) r, unnest(array['album','baby','family_tree','time_capsule']) m,
     unnest(array['view','create','edit','delete','download','share']) a
on conflict do nothing;
insert into core.role_permissions values
  ('child','album','view'), ('child','family_tree','view'), ('child','time_capsule','view'), ('child','time_capsule','create')
on conflict do nothing;

-- =====================================================================
-- 2. MODULE 04 — Album và kỷ niệm
-- =====================================================================
create schema if not exists album;
grant usage on schema album to authenticated, service_role;

create table album.albums (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  title text not null check (char_length(trim(title)) between 1 and 120),
  description text check (char_length(description) <= 2000),
  event_date date,
  place text check (char_length(place) <= 200),
  cover_item_id uuid,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table album.items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  album_id uuid references album.albums(id) on delete set null,
  media_type text not null check (media_type in ('photo','video')),
  file_id uuid not null references core.files(id),                 -- BẢN GỐC, không bao giờ bị nén đè
  preview_file_id uuid references core.files(id) on delete set null, -- bản xem 1600px (ảnh) / ảnh bìa (video)
  thumb_file_id uuid references core.files(id) on delete set null,   -- ô lưới 400px
  taken_at timestamptz,
  width integer, height integer, duration_seconds numeric(8, 1),
  caption text check (char_length(caption) <= 1000),
  place text check (char_length(place) <= 200),
  is_favorite boolean not null default false,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create index on album.items (family_id, taken_at desc) where deleted_at is null;
create index on album.items (album_id) where deleted_at is null;
alter table album.albums add constraint album_cover_fk foreign key (cover_item_id) references album.items(id) on delete set null;

create table album.item_people (
  item_id uuid not null references album.items(id) on delete cascade,
  person_id uuid not null references people.persons(id) on delete cascade,
  family_id uuid not null references core.families(id) on delete cascade,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  primary key (item_id, person_id)
);
create index on album.item_people (person_id);

-- Toàn vẹn: album/tệp/người phải cùng gia đình; tệp phải do chính người thêm tải lên (hoặc đã xem được)
create or replace function album.check_item() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.album_id is not null and not exists (select 1 from album.albums where id = new.album_id and family_id = new.family_id) then
    raise exception 'Album không thuộc gia đình này' using errcode = '23514'; end if;
  if not exists (select 1 from core.files where id = new.file_id and family_id = new.family_id and kind = 'original') then
    raise exception 'Tệp gốc không hợp lệ' using errcode = '23514'; end if;
  if tg_op = 'UPDATE' and new.file_id <> old.file_id then
    raise exception 'Không thay được tệp gốc của ảnh/video' using errcode = '42501'; end if;
  return new;
end $$;
create trigger item_check before insert or update on album.items for each row execute function album.check_item();

create or replace function album.check_tag() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from album.items where id = new.item_id and family_id = new.family_id)
     or not exists (select 1 from people.persons where id = new.person_id and family_id = new.family_id) then
    raise exception 'Gắn tên không hợp lệ' using errcode = '23514'; end if;
  return new;
end $$;
create trigger tag_check before insert on album.item_people for each row execute function album.check_tag();

create trigger al_version before update on album.albums for each row execute function core.touch_and_version();
create trigger al_audit after insert or update on album.albums for each row execute function core.audit_row('album');
create trigger ai_version before update on album.items for each row execute function core.touch_and_version();
create trigger ai_audit after insert or update on album.items for each row execute function core.audit_row('album');

insert into core.trash_tables values ('album.albums', 'album', 'media', 'title'), ('album.items', 'album', 'media', 'caption');
insert into core.trash_children values ('album.albums', 'album.items', 'album_id');

alter table album.albums enable row level security;
create policy al_sel on album.albums for select to authenticated using (deleted_at is null and core.row_visible(family_id, owner_id, visibility, 'album'));
create policy al_ins on album.albums for insert to authenticated with check (deleted_at is null and owner_id = auth.uid() and created_by = auth.uid() and core.can(family_id, 'album', 'create'));
create policy al_upd on album.albums for update to authenticated using (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'album')) with check (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'album'));

alter table album.items enable row level security;
create policy ai_sel on album.items for select to authenticated using (deleted_at is null and core.row_visible(family_id, owner_id, visibility, 'album')
  and (album_id is null or exists (select 1 from album.albums a where a.id = album_id)));
create policy ai_ins on album.items for insert to authenticated with check (deleted_at is null and owner_id = auth.uid() and created_by = auth.uid()
  and core.can(family_id, 'album', 'create') and (album_id is null or exists (select 1 from album.albums a where a.id = album_id)));
create policy ai_upd on album.items for update to authenticated using (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'album'))
  with check (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'album'));

alter table album.item_people enable row level security;
create policy ap_sel on album.item_people for select to authenticated using (exists (select 1 from album.items i where i.id = item_id));
create policy ap_ins on album.item_people for insert to authenticated with check (created_by = auth.uid()
  and exists (select 1 from album.items i where i.id = item_id and core.row_editable(i.family_id, i.owner_id, i.visibility, 'album')));
create policy ap_del on album.item_people for delete to authenticated
  using (exists (select 1 from album.items i where i.id = item_id and core.row_editable(i.family_id, i.owner_id, i.visibility, 'album')));

grant select, insert, update on album.albums, album.items to authenticated;
grant select, insert, delete on album.item_people to authenticated;
grant all on all tables in schema album to service_role;

-- Album kèm số ảnh, ảnh bìa, khoảng thời gian (theo quyền của người xem)
create or replace function album.album_summary(p_family uuid)
returns table (album_id uuid, title text, event_date date, visibility text, owner_id uuid, item_count bigint,
               cover_thumb uuid, first_at timestamptz, last_at timestamptz, is_protected boolean)
language sql stable security invoker set search_path = '' as $$
  select a.id, a.title, a.event_date, a.visibility, a.owner_id, count(i.id),
    coalesce((select c.thumb_file_id from album.items c where c.id = a.cover_item_id),
             (array_agg(i.thumb_file_id order by i.taken_at desc nulls last) filter (where i.thumb_file_id is not null))[1]),
    min(i.taken_at), max(i.taken_at), a.is_protected
  from album.albums a left join album.items i on i.album_id = a.id and i.deleted_at is null
  where a.family_id = p_family
  group by a.id
  order by coalesce(a.event_date, max(i.taken_at)::date, a.created_at::date) desc
$$;

-- "Ngày này năm xưa": ảnh/video cùng ngày–tháng ở các năm trước
create or replace function album.on_this_day(p_family uuid, p_date date default null)
returns table (item_id uuid, years_ago integer, taken_at timestamptz, thumb_file_id uuid, caption text, media_type text)
language sql stable security invoker set search_path = '' as $$
  with d as (select coalesce(p_date, (now() at time zone 'Asia/Ho_Chi_Minh')::date) as day)
  select i.id, (extract(year from d.day) - extract(year from (i.taken_at at time zone 'Asia/Ho_Chi_Minh')))::int,
         i.taken_at, i.thumb_file_id, i.caption, i.media_type
  from album.items i, d
  where i.family_id = p_family and i.taken_at is not null
    and to_char(i.taken_at at time zone 'Asia/Ho_Chi_Minh', 'MM-DD') = to_char(d.day, 'MM-DD')
    and (i.taken_at at time zone 'Asia/Ho_Chi_Minh')::date < d.day
  order by i.taken_at desc
  limit 30
$$;

-- Gắn / bỏ gắn người trong ảnh hàng loạt
create or replace function album.set_people(p_item uuid, p_people uuid[]) returns void
language plpgsql security invoker set search_path = '' as $$
declare v_fam uuid;
begin
  select family_id into v_fam from album.items i where i.id = p_item and core.row_editable(i.family_id, i.owner_id, i.visibility, 'album');
  if v_fam is null then raise exception 'Không có quyền gắn tên cho ảnh này' using errcode = '42501'; end if;
  delete from album.item_people where item_id = p_item and not (person_id = any(coalesce(p_people, '{}')));
  insert into album.item_people (item_id, person_id, family_id)
  select p_item, unnest(coalesce(p_people, '{}')), v_fam on conflict do nothing;
end $$;
grant execute on all functions in schema album to authenticated, service_role;

-- =====================================================================
-- 3. MODULE 05 — Hành trình của bé
-- =====================================================================
create schema if not exists baby;
grant usage on schema baby to authenticated, service_role;

create table baby.milestones (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  person_id uuid not null references people.persons(id) on delete cascade,
  kind text not null check (kind in ('cuoi','lay','ngoi','bo','dung','di','noi','rang','an_dam','di_hoc','sinh_nhat','khac')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  occurred_on date not null,
  note text check (char_length(note) <= 4000),
  album_item_id uuid references album.items(id) on delete set null,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create index on baby.milestones (person_id, occurred_on) where deleted_at is null;

-- Cân nặng / chiều cao: chỉ ghi lại và vẽ biểu đồ. KHÔNG chẩn đoán, KHÔNG đánh giá suy dinh dưỡng.
create table baby.growth (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  person_id uuid not null references people.persons(id) on delete cascade,
  measured_on date not null,
  weight_kg numeric(5, 2) check (weight_kg between 0.3 and 250),
  height_cm numeric(5, 1) check (height_cm between 20 and 250),
  head_cm numeric(4, 1) check (head_cm between 20 and 70),
  note text check (char_length(note) <= 500),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check (weight_kg is not null or height_cm is not null or head_cm is not null)
);
create unique index growth_one_per_day on baby.growth (person_id, measured_on) where deleted_at is null;

create table baby.diary (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  person_id uuid not null references people.persons(id) on delete cascade,
  entry_date date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  body text not null check (char_length(trim(body)) between 1 and 10000),
  mood text check (mood in ('vui','binh_thuong','quay','met','om')),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create index on baby.diary (person_id, entry_date desc) where deleted_at is null;

create or replace function baby.check_person() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from people.persons where id = new.person_id and family_id = new.family_id) then
    raise exception 'Người này không thuộc gia đình' using errcode = '23514'; end if;
  return new;
end $$;

do $$ declare t text; begin
  foreach t in array array['milestones','growth','diary'] loop
    execute format('create trigger %s_person before insert or update on baby.%I for each row execute function baby.check_person()', t, t);
    execute format('create trigger %s_version before update on baby.%I for each row execute function core.touch_and_version()', t, t);
    execute format('create trigger %s_audit after insert or update on baby.%I for each row execute function core.audit_row(''baby'')', t, t);
    execute format('alter table baby.%I enable row level security', t);
    execute format($p$create policy %s_sel on baby.%I for select to authenticated using (deleted_at is null
      and core.row_visible(family_id, owner_id, visibility, 'baby') and exists (select 1 from people.persons p where p.id = person_id))$p$, t, t);
    execute format($p$create policy %s_ins on baby.%I for insert to authenticated with check (deleted_at is null and owner_id = auth.uid()
      and created_by = auth.uid() and core.can(family_id, 'baby', 'create') and exists (select 1 from people.persons p where p.id = person_id))$p$, t, t);
    execute format($p$create policy %s_upd on baby.%I for update to authenticated
      using (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'baby'))
      with check (deleted_at is null and core.row_editable(family_id, owner_id, visibility, 'baby'))$p$, t, t);
    execute format('grant select, insert, update on baby.%I to authenticated', t);
  end loop;
end $$;
grant all on all tables in schema baby to service_role;
insert into core.trash_tables values ('baby.milestones', 'baby', 'memory', 'title'), ('baby.growth', 'baby', 'memory', 'note'),
  ('baby.diary', 'baby', 'memory', 'body');

-- Dòng thời gian của bé: cột mốc + nhật ký + số đo + ảnh có gắn tên bé, theo quyền người xem
create or replace function baby.timeline(p_person uuid, p_limit int default 200)
returns table (kind text, record_id uuid, on_date date, title text, body text, thumb_file_id uuid, sub_kind text)
language sql stable security invoker set search_path = '' as $$
  (select 'milestone', m.id, m.occurred_on, m.title, m.note, i.thumb_file_id, m.kind
     from baby.milestones m left join album.items i on i.id = m.album_item_id where m.person_id = p_person)
  union all
  (select 'diary', d.id, d.entry_date, null, d.body, null, d.mood from baby.diary d where d.person_id = p_person)
  union all
  (select 'growth', g.id, g.measured_on, null,
          concat_ws(' · ', case when g.weight_kg is not null then trim(to_char(g.weight_kg, 'FM990.99')) || ' kg' end,
                           case when g.height_cm is not null then trim(to_char(g.height_cm, 'FM990.9')) || ' cm' end,
                           case when g.head_cm is not null then 'vòng đầu ' || trim(to_char(g.head_cm, 'FM990.9')) || ' cm' end), null, null
     from baby.growth g where g.person_id = p_person)
  union all
  (select 'photo', i.id, (i.taken_at at time zone 'Asia/Ho_Chi_Minh')::date, null, i.caption, i.thumb_file_id, i.media_type
     from album.items i join album.item_people ip on ip.item_id = i.id where ip.person_id = p_person and i.taken_at is not null)
  order by 3 desc, 1
  limit p_limit
$$;
grant execute on all functions in schema baby to authenticated, service_role;

-- =====================================================================
-- 4. MODULE 16 — Cây gia đình: dùng people.persons + people.relationships (đã có từ Giai đoạn 1).
--    Thêm: thứ tự anh chị em và kiểm tra vòng lặp cha–con.
-- =====================================================================
create or replace function people.check_no_cycle() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.kind = 'parent' then
    if new.person_a = new.person_b then raise exception 'Một người không thể là cha/mẹ của chính mình' using errcode = '23514'; end if;
    if exists (
      with recursive anc(id) as (
        select r.person_a from people.relationships r where r.person_b = new.person_a and r.kind = 'parent' and r.deleted_at is null
        union
        select r.person_a from people.relationships r join anc on r.person_b = anc.id where r.kind = 'parent' and r.deleted_at is null)
      select 1 from anc where id = new.person_b) then
      raise exception 'Quan hệ này tạo vòng lặp trong cây gia đình (con cháu không thể là tổ tiên)' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger rel_no_cycle before insert or update on people.relationships for each row execute function people.check_no_cycle();

-- Dữ liệu vẽ cây (theo quyền xem hồ sơ của từng người)
create or replace function people.tree_data(p_family uuid)
returns table (persons jsonb, relationships jsonb)
language sql stable security invoker set search_path = '' as $$
  select
    coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'full_name', p.full_name, 'nickname', p.nickname, 'gender', p.gender,
      'birth_date', p.birth_date, 'death_date', p.death_date, 'is_deceased', p.is_deceased, 'side', p.side,
      'relation_label', p.relation_label, 'avatar_file_id', p.avatar_file_id, 'sort_order', p.sort_order) order by p.sort_order, p.birth_date nulls last)
      from people.persons p where p.family_id = p_family), '[]'),
    coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'a', r.person_a, 'b', r.person_b, 'kind', r.kind, 'label', r.label))
      from people.relationships r where r.family_id = p_family), '[]')
$$;
grant execute on function people.tree_data(uuid) to authenticated;

-- =====================================================================
-- 5. MODULE 17 — Hộp thời gian
--   Trước khi niêm phong: mỗi người chỉ thấy thư mình viết.
--   Sau khi niêm phong: KHÔNG AI đọc được nội dung (kể cả người tạo, kể cả quản trị) cho tới ngày mở.
--   (Người quản lý máy chủ database vẫn có quyền kỹ thuật — xem SECURITY.md.)
-- =====================================================================
create schema if not exists time_capsule;
grant usage on schema time_capsule to authenticated, service_role;

create table time_capsule.capsules (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  title text not null check (char_length(trim(title)) between 1 and 160),
  for_person_id uuid references people.persons(id) on delete set null,   -- "Gửi Bin năm 18 tuổi"
  recipients uuid[] not null default '{}',     -- tài khoản được mở; rỗng = cả nhà
  open_on date not null,
  sealed_at timestamptz,
  opened_notified boolean not null default false,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);

create table time_capsule.entries (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  capsule_id uuid not null references time_capsule.capsules(id) on delete cascade,
  author_id uuid not null default auth.uid() references auth.users(id),
  body text check (char_length(body) <= 20000),
  file_id uuid references core.files(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check (body is not null or file_id is not null)
);
create index on time_capsule.entries (capsule_id);

create or replace function time_capsule.today() returns date language sql stable as $$
  select (now() at time zone 'Asia/Ho_Chi_Minh')::date $$;

create or replace function time_capsule.is_recipient(c time_capsule.capsules) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(c.family_id) and (c.owner_id = auth.uid() or cardinality(c.recipients) = 0 or auth.uid() = any(c.recipients))
$$;

create or replace function time_capsule.capsule_visible(p_capsule uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from time_capsule.capsules c where c.id = p_capsule and c.deleted_at is null
    and core.can(c.family_id, 'time_capsule', 'view')
    and (time_capsule.is_recipient(c) or core.is_admin(c.family_id)))
$$;

-- Ai đọc được NỘI DUNG một thư
create or replace function time_capsule.entry_readable(p_capsule uuid, p_author uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from time_capsule.capsules c where c.id = p_capsule and c.deleted_at is null and core.is_member(c.family_id) and (
      (c.sealed_at is null and p_author = auth.uid())
   or (c.sealed_at is not null and c.open_on <= time_capsule.today() and time_capsule.is_recipient(c))))
$$;

-- Tệp đính kèm trong thư (lưu dạng riêng tư) được mở cho người nhận khi tới ngày
create or replace function time_capsule.file_access(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from time_capsule.entries e where e.file_id = p_file and e.deleted_at is null
    and time_capsule.entry_readable(e.capsule_id, e.author_id))
$$;
create or replace function time_capsule.file_lock(p_file uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from time_capsule.entries e join time_capsule.capsules c on c.id = e.capsule_id
    where e.file_id = p_file and e.deleted_at is null and c.sealed_at is not null)
$$;
insert into core.file_access_rules values ('time_capsule', 'time_capsule.file_access');
insert into core.file_lock_rules values ('time_capsule', 'time_capsule.file_lock');

-- Sau niêm phong: không sửa được nội dung, ngày mở, người nhận
create or replace function time_capsule.guard_capsule() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    if new.sealed_at is not null then raise exception 'Hãy niêm phong bằng nút Niêm phong' using errcode = '42501'; end if;
    return new;
  end if;
  if old.sealed_at is not null and (new.open_on <> old.open_on or new.recipients <> old.recipients or new.title <> old.title
     or new.sealed_at is distinct from old.sealed_at or new.for_person_id is distinct from old.for_person_id) then
    raise exception 'Hộp đã niêm phong, không sửa được' using errcode = '42501';
  end if;
  if old.sealed_at is null and new.sealed_at is not null and current_setting('time_capsule.sealing', true) is distinct from 'on' then
    raise exception 'Hãy niêm phong bằng nút Niêm phong' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger capsule_guard before insert or update on time_capsule.capsules for each row execute function time_capsule.guard_capsule();

create or replace function time_capsule.guard_entry() returns trigger
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select * into c from time_capsule.capsules where id = new.capsule_id;
  if c.id is null or c.family_id <> new.family_id then raise exception 'Hộp không thuộc gia đình này' using errcode = '23514'; end if;
  if c.sealed_at is not null and (tg_op = 'INSERT' or new.body is distinct from old.body or new.file_id is distinct from old.file_id) then
    raise exception 'Hộp đã niêm phong, không thêm/sửa thư được' using errcode = '42501';
  end if;
  if new.file_id is not null and not exists (select 1 from core.files f where f.id = new.file_id and f.created_by = new.author_id) then
    raise exception 'Tệp đính kèm phải do chính người viết tải lên' using errcode = '42501';
  end if;
  new.updated_at := now();
  return new;
end $$;
create trigger entry_guard before insert or update on time_capsule.entries for each row execute function time_capsule.guard_entry();

create trigger cap_version before update on time_capsule.capsules for each row execute function core.touch_and_version();
create trigger cap_audit after insert or update on time_capsule.capsules for each row execute function core.audit_row('time_capsule');
create trigger ent_audit after insert or update on time_capsule.entries for each row execute function core.audit_row('time_capsule', 'redact');

insert into core.trash_tables values ('time_capsule.capsules', 'time_capsule', 'memory', 'title');

alter table time_capsule.capsules enable row level security;
create policy cap_sel on time_capsule.capsules for select to authenticated using (deleted_at is null and core.is_member(family_id)
  and core.can(family_id, 'time_capsule', 'view')
  and (owner_id = auth.uid() or cardinality(recipients) = 0 or auth.uid() = any(recipients) or core.is_admin(family_id)));
create policy cap_ins on time_capsule.capsules for insert to authenticated with check (deleted_at is null and owner_id = auth.uid()
  and created_by = auth.uid() and core.can(family_id, 'time_capsule', 'create') and open_on > time_capsule.today());
create policy cap_upd on time_capsule.capsules for update to authenticated using (deleted_at is null and owner_id = auth.uid())
  with check (deleted_at is null and owner_id = auth.uid());

alter table time_capsule.entries enable row level security;
-- Thấy "có thư" (để đếm) nếu thấy hộp; nội dung lấy qua time_capsule.read_entries (ẩn nội dung khi chưa được đọc)
create policy ent_sel on time_capsule.entries for select to authenticated using (deleted_at is null and time_capsule.entry_readable(capsule_id, author_id));
create policy ent_ins on time_capsule.entries for insert to authenticated with check (deleted_at is null and author_id = auth.uid()
  and core.can(family_id, 'time_capsule', 'create') and time_capsule.capsule_visible(capsule_id));
create policy ent_upd on time_capsule.entries for update to authenticated using (deleted_at is null and author_id = auth.uid())
  with check (author_id = auth.uid());

grant select, insert, update on time_capsule.capsules, time_capsule.entries to authenticated;
grant all on all tables in schema time_capsule to service_role;

-- Danh sách hộp: trạng thái, số thư, đã mở chưa (không lộ nội dung)
create or replace function time_capsule.list(p_family uuid)
returns table (capsule_id uuid, title text, owner_id uuid, for_person_id uuid, recipients uuid[], open_on date, sealed_at timestamptz,
               entry_count bigint, my_entries bigint, is_open boolean, can_read boolean, days_left integer, is_protected boolean)
language sql stable security definer set search_path = '' as $$
  select c.id, c.title, c.owner_id, c.for_person_id, c.recipients, c.open_on, c.sealed_at,
    (select count(*) from time_capsule.entries e where e.capsule_id = c.id and e.deleted_at is null),
    (select count(*) from time_capsule.entries e where e.capsule_id = c.id and e.deleted_at is null and e.author_id = auth.uid()),
    c.sealed_at is not null and c.open_on <= time_capsule.today(),
    c.sealed_at is not null and c.open_on <= time_capsule.today() and time_capsule.is_recipient(c),
    (c.open_on - time_capsule.today())::int, c.is_protected
  from time_capsule.capsules c
  where c.family_id = p_family and c.deleted_at is null and time_capsule.capsule_visible(c.id)
  order by c.sealed_at is null desc, c.open_on
$$;

create or replace function time_capsule.seal(p_capsule uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c record;
begin
  select * into c from time_capsule.capsules where id = p_capsule and deleted_at is null for update;
  if c.id is null or c.owner_id is distinct from auth.uid() then raise exception 'Chỉ người tạo hộp mới niêm phong được' using errcode = '42501'; end if;
  if c.sealed_at is not null then raise exception 'Hộp đã niêm phong' using errcode = '22023'; end if;
  if c.open_on <= time_capsule.today() then raise exception 'Ngày mở phải ở tương lai' using errcode = '22023'; end if;
  if not exists (select 1 from time_capsule.entries where capsule_id = p_capsule and deleted_at is null) then
    raise exception 'Hộp chưa có thư nào' using errcode = '22023'; end if;
  perform set_config('time_capsule.sealing', 'on', true);
  update time_capsule.capsules set sealed_at = now(), is_protected = true where id = p_capsule;
  perform set_config('time_capsule.sealing', '', true);
  perform core.write_log(c.family_id, 'seal', 'time_capsule', 'time_capsule.capsules', p_capsule, jsonb_build_object('open_on', c.open_on));
end $$;

-- Hằng ngày: báo người nhận khi hộp tới ngày mở
create or replace function time_capsule.queue_openings() returns integer
language plpgsql security definer set search_path = '' as $$
declare c record; u uuid; v_n int := 0;
begin
  for c in select * from time_capsule.capsules where deleted_at is null and sealed_at is not null and not opened_notified
           and open_on <= time_capsule.today() loop
    for u in select m.user_id from core.memberships m where m.family_id = c.family_id and m.status = 'active'
             and (m.user_id = c.owner_id or cardinality(c.recipients) = 0 or m.user_id = any(c.recipients)) loop
      perform core.notify(u, c.family_id, 'time_capsule', 'Hộp thời gian đã mở: ' || c.title,
        'Niêm phong ngày ' || to_char(c.sealed_at at time zone 'Asia/Ho_Chi_Minh', 'DD/MM/YYYY'), '/hop-thoi-gian', 'capsule:' || c.id);
      v_n := v_n + 1;
    end loop;
    update time_capsule.capsules set opened_notified = true where id = c.id;
  end loop;
  return v_n;
end $$;

grant execute on all functions in schema time_capsule to authenticated, service_role;
revoke execute on function time_capsule.queue_openings() from authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('nha-minh-time-capsule', '0 1 * * *', 'select time_capsule.queue_openings()');   -- 08:00 giờ VN
  end if;
end $$;
