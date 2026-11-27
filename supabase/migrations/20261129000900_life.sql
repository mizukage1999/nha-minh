-- =====================================================================
-- Migration 0009 · GIAI ĐOẠN 4 — Cuộc sống hằng ngày
--   06 Sức khỏe (health) · 07 Lịch (calendar) · 08 Nhà cửa & tài sản (home) · 11 Giấy tờ (documents)
--   12 Family Vault (family_vault — mã hóa đầu cuối) · 13 Công việc (tasks) · 15 Thực đơn & sổ tay (notebook)
-- Chỉ THÊM: không xóa / sửa dữ liệu cũ.
-- =====================================================================

insert into core.retention_policies values ('health', 'Sức khỏe', 365), ('vault', 'Family Vault', 365) on conflict do nothing;

-- ---------------------------------------------------------------------
-- 0. Nền tảng dùng chung
-- ---------------------------------------------------------------------
-- 0a. Mã hóa cột nhạy cảm (số giấy tờ, ghi chú khám bệnh) bằng khóa trong Supabase Vault.
--     Khóa KHÔNG nằm trong database dump: mất khóa = không đọc được các cột này → chủ hệ thống giữ bản giấy/USB.
create or replace function core.column_key() returns text
language plpgsql stable security definer set search_path = '' as $$
declare k text;
begin
  select decrypted_secret into k from vault.decrypted_secrets where name = 'column_key';
  if k is null or length(k) < 32 then
    raise exception 'Chưa tạo khóa mã hóa dữ liệu nhạy cảm (xem SETUP bước 15)' using errcode = '55000';
  end if;
  return k;
end $$;
revoke execute on function core.column_key() from public, anon, authenticated;

create or replace function core.enc(p text) returns bytea
language sql volatile security definer set search_path = '' as $$
  select case when p is null or p = '' then null else extensions.pgp_sym_encrypt(p, core.column_key(), 'cipher-algo=aes256') end
$$;
create or replace function core.dec(p bytea) returns text
language sql stable security definer set search_path = '' as $$
  select case when p is null then null else extensions.pgp_sym_decrypt(p, core.column_key()) end
$$;
revoke execute on function core.enc(text), core.dec(bytea) from public, anon;
grant execute on function core.enc(text), core.dec(bytea) to authenticated;

-- 0b. Thiết lập chuẩn cho một bảng nghiệp vụ: trigger phiên bản + nhật ký, thùng rác, RLS theo owner/visibility,
--     kiểm tra người (person_id) cùng gia đình. Dùng cho mọi bảng mới từ Giai đoạn 4.
create or replace function core.check_row_family() returns trigger
language plpgsql security definer set search_path = '' as $$
declare j jsonb := to_jsonb(new); v uuid;
begin
  if j ? 'person_id' and (j ->> 'person_id') is not null then
    if not exists (select 1 from people.persons where id = (j ->> 'person_id')::uuid and family_id = new.family_id) then
      raise exception 'Người này không thuộc gia đình' using errcode = '23514'; end if;
  end if;
  if j ? 'file_ids' and jsonb_typeof(j -> 'file_ids') = 'array' then
    for v in select (x #>> '{}')::uuid from jsonb_array_elements(j -> 'file_ids') x loop
      if not exists (select 1 from core.files where id = v and family_id = new.family_id) then
        raise exception 'Tệp đính kèm không hợp lệ' using errcode = '23514'; end if;
    end loop;
  end if;
  return new;
end $$;

create or replace function core.setup_std_table(p_table text, p_module text, p_kind text, p_title text, p_redact boolean default false)
returns void language plpgsql security definer set search_path = '' as $$
declare s text := split_part(p_table, '.', 1); t text := split_part(p_table, '.', 2); n text := replace(p_table, '.', '_');
        has_person boolean;
        person_sql text;
begin
  has_person := exists (select 1 from information_schema.columns where table_schema = s and table_name = t and column_name = 'person_id');
  person_sql := case when has_person then ' and (person_id is null or exists (select 1 from people.persons p where p.id = person_id))' else '' end;
  execute format('create trigger %I before insert or update on %s for each row execute function core.check_row_family()', n || '_family', p_table);
  execute format('create trigger %I before update on %s for each row execute function core.touch_and_version()', n || '_version', p_table);
  execute format('create trigger %I after insert or update on %s for each row execute function core.audit_row(%L%s)', n || '_audit', p_table, p_module,
                 case when p_redact then ', ''redact''' else '' end);
  execute format('alter table %s enable row level security', p_table);
  execute format('create policy %I on %s for select to authenticated using (deleted_at is null and core.row_visible(family_id, owner_id, visibility, %L)%s)',
                 n || '_sel', p_table, p_module, person_sql);
  execute format('create policy %I on %s for insert to authenticated with check (deleted_at is null and owner_id = auth.uid() and created_by = auth.uid() and core.can(family_id, %L, ''create'')%s)',
                 n || '_ins', p_table, p_module, person_sql);
  execute format('create policy %I on %s for update to authenticated using (deleted_at is null and core.row_editable(family_id, owner_id, visibility, %L)) with check (deleted_at is null and core.row_editable(family_id, owner_id, visibility, %L))',
                 n || '_upd', p_table, p_module, p_module);
  execute format('grant select, insert, update on %s to authenticated', p_table);
  execute format('grant all on %s to service_role', p_table);
  insert into core.trash_tables values (p_table, p_module, p_kind, p_title) on conflict do nothing;
end $$;
revoke execute on function core.setup_std_table(text, text, text, text, boolean) from public, anon, authenticated;

-- 0c. Gửi thông báo cho mọi thành viên XEM ĐƯỢC một bản ghi (theo đúng quyền của từng người)
create or replace function core.notify_visible(p_family uuid, p_owner uuid, p_vis text, p_module text, p_kind text,
  p_title text, p_body text, p_link text, p_dedupe text) returns integer
language plpgsql security definer set search_path = '' as $$
declare m record; v_n int := 0; v_old text := current_setting('request.jwt.claims', true);
begin
  for m in select user_id from core.memberships where family_id = p_family and status = 'active' loop
    perform set_config('request.jwt.claims', jsonb_build_object('sub', m.user_id, 'role', 'authenticated', 'aal', 'aal1')::text, true);
    if core.row_visible(p_family, p_owner, p_vis, p_module) then
      perform core.notify(m.user_id, p_family, p_kind, p_title, p_body, p_link, p_dedupe || ':' || m.user_id);
      v_n := v_n + 1;
    end if;
  end loop;
  perform set_config('request.jwt.claims', coalesce(v_old, ''), true);
  return v_n;
end $$;
revoke execute on function core.notify_visible(uuid, uuid, text, text, text, text, text, text, text) from public, anon, authenticated;

-- 0d. Cho phép tệp đã mã hóa (Family Vault): application/octet-stream
create or replace function core.allowed_mime(p_mime text) returns boolean language sql immutable as $$
  select p_mime in ('image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf',
                    'video/mp4','video/quicktime','video/webm','audio/mpeg','audio/mp4','audio/webm','audio/ogg','application/octet-stream')
$$;
update storage.buckets set allowed_mime_types = array_append(allowed_mime_types, 'application/octet-stream')
where id = 'family-files' and not ('application/octet-stream' = any(allowed_mime_types));

-- ---------------------------------------------------------------------
-- 1. Bật module + quyền
--   Người lớn / quản trị dự phòng: đầy đủ 7 module.
--   Trẻ em: xem lịch, xem + sửa công việc (đánh dấu xong việc được giao), tạo việc của mình, xem thực đơn & sổ tay.
--   Khách: không có gì. Family Vault: mỗi người một kho riêng, quản trị cũng không mở được.
-- ---------------------------------------------------------------------
update core.modules set enabled = true, version = '1.0.0', updated_at = now()
where key in ('health','calendar','home','documents','vault','tasks','notebook');
insert into core.role_permissions (role_key, module_key, action)
select r, m, a
from unnest(array['backup_admin','adult']) r, unnest(array['health','calendar','home','documents','vault','tasks','notebook']) m,
     unnest(array['view','create','edit','delete','download','share']) a
on conflict do nothing;
insert into core.role_permissions values
  ('child','calendar','view'), ('child','tasks','view'), ('child','tasks','edit'), ('child','tasks','create'),
  ('child','notebook','view')
on conflict do nothing;

-- =====================================================================
-- 2. MODULE 06 — Sức khỏe gia đình
--    Ghi lại, nhắc lịch. KHÔNG chẩn đoán, KHÔNG kê đơn, KHÔNG đổi liều: liều thuốc là chữ người dùng chép từ đơn bác sĩ.
--    Mặc định "Chỉ mình tôi".
-- =====================================================================
create schema if not exists health;
grant usage on schema health to authenticated, service_role;

create or replace function health.valid_times(p text[]) returns boolean language sql immutable as $$
  select coalesce(bool_and(t ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'), true) from unnest(p) t $$;

create table health.records (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'private' check (visibility in ('private','admins','family')),
  person_id uuid not null references people.persons(id) on delete cascade,
  kind text not null check (kind in ('kham','xet_nghiem','chan_doan_hinh_anh','di_ung','benh_man_tinh','phau_thuat','nhap_vien','khac')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  occurred_on date not null,
  facility text check (char_length(facility) <= 200),
  doctor text check (char_length(doctor) <= 120),
  notes text,                                     -- không lưu: trigger mã hóa vào notes_enc rồi xóa
  notes_enc bytea,
  file_ids uuid[] not null default '{}',
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create index on health.records (person_id, occurred_on desc) where deleted_at is null;

create table health.medications (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'private' check (visibility in ('private','admins','family')),
  person_id uuid not null references people.persons(id) on delete cascade,
  name text not null check (char_length(trim(name)) between 1 and 160),
  dosage_text text not null check (char_length(trim(dosage_text)) between 1 and 300),   -- chép đúng theo đơn
  times text[] not null default '{}' check (health.valid_times(times) and cardinality(times) <= 8),
  start_on date not null default ((now() at time zone 'Asia/Ho_Chi_Minh')::date),
  end_on date,
  prescribed_by text check (char_length(prescribed_by) <= 160),
  record_id uuid references health.records(id) on delete set null,
  notes text check (char_length(notes) <= 1000),
  active boolean not null default true,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check (end_on is null or end_on >= start_on)
);

create table health.vaccinations (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'private' check (visibility in ('private','admins','family')),
  person_id uuid not null references people.persons(id) on delete cascade,
  vaccine text not null check (char_length(trim(vaccine)) between 1 and 160),
  dose_no smallint check (dose_no between 1 and 10),
  given_on date,
  next_due_on date,
  place text check (char_length(place) <= 200),
  batch_no text check (char_length(batch_no) <= 60),
  notes text check (char_length(notes) <= 1000),
  file_ids uuid[] not null default '{}',
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check (given_on is not null or next_due_on is not null)
);

create or replace function health.encrypt_notes() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.notes = '' then            -- chuỗi rỗng = xóa ghi chú
    new.notes_enc := null; new.notes := null;
  elsif new.notes is not null then
    new.notes_enc := core.enc(new.notes);
    new.notes := null;
  end if;
  return new;
end $$;
create trigger records_encrypt before insert or update on health.records for each row execute function health.encrypt_notes();

select core.setup_std_table('health.records', 'health', 'health', 'title', true);
select core.setup_std_table('health.medications', 'health', 'health', 'name', true);
select core.setup_std_table('health.vaccinations', 'health', 'health', 'vaccine', true);

-- Đọc hồ sơ khám kèm ghi chú đã giải mã (quyền theo RLS của bảng gốc)
create view health.records_v with (security_invoker = true) as
  select r.id, r.family_id, r.owner_id, r.visibility, r.person_id, r.kind, r.title, r.occurred_on, r.facility, r.doctor,
         core.dec(r.notes_enc) as notes, r.file_ids, r.is_protected, r.version, r.created_by, r.created_at, r.updated_at
  from health.records r where r.deleted_at is null;
grant select on health.records_v to authenticated;

-- Nhắc uống thuốc theo giờ đã nhập (chạy mỗi 15 phút). Gửi cho người tạo và chính người dùng thuốc (nếu có tài khoản).
create or replace function health.queue_med_reminders(p_now timestamptz default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_now timestamp := (coalesce(p_now, now()) at time zone 'Asia/Ho_Chi_Minh'); r record; t text; v_n int := 0; u uuid;
begin
  for r in select m.*, p.full_name, p.nickname, p.user_id as person_user from health.medications m join people.persons p on p.id = m.person_id
           where m.deleted_at is null and m.active and m.start_on <= v_now::date and (m.end_on is null or m.end_on >= v_now::date) loop
    foreach t in array r.times loop
      if (v_now::date + t::time) > v_now - interval '15 minutes' and (v_now::date + t::time) <= v_now then
        for u in select distinct x from unnest(array[r.owner_id, r.person_user]) x where x is not null loop
          if exists (select 1 from core.memberships where family_id = r.family_id and user_id = u and status = 'active') then
            perform set_config('request.jwt.claims', jsonb_build_object('sub', u, 'role', 'authenticated', 'aal', 'aal1')::text, true);
            if core.row_visible(r.family_id, r.owner_id, r.visibility, 'health') then
              perform core.notify(u, r.family_id, 'medication', 'Đến giờ thuốc: ' || coalesce(r.nickname, r.full_name),
                r.name || ' — ' || r.dosage_text || ' (theo đơn bác sĩ)', '/suc-khoe', 'med:' || r.id || ':' || v_now::date || ':' || t);
              v_n := v_n + 1;
            end if;
          end if;
        end loop;
      end if;
    end loop;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return v_n;
end $$;
grant execute on all functions in schema health to authenticated, service_role;
revoke execute on function health.queue_med_reminders(timestamptz) from authenticated;

-- =====================================================================
-- 3. MODULE 07 — Lịch và kế hoạch
-- =====================================================================
create schema if not exists calendar;
grant usage on schema calendar to authenticated, service_role;

create table calendar.events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  category text not null default 'gia_dinh' check (category in ('gia_dinh','kham','hoc','cong_viec','ky_niem','du_lich','khac')),
  starts_at timestamptz not null,
  ends_at timestamptz,
  all_day boolean not null default false,
  location text check (char_length(location) <= 300),
  notes text check (char_length(notes) <= 4000),
  person_ids uuid[] not null default '{}',
  recurrence text not null default 'none' check (recurrence in ('none','daily','weekly','monthly','yearly')),
  recur_until date,
  remind_minutes integer[] not null default '{60}',
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check (ends_at is null or ends_at >= starts_at),
  check (cardinality(remind_minutes) <= 5 and remind_minutes <@ array[0,5,10,15,30,60,120,180,1440,2880,10080])
);
create index on calendar.events (family_id, starts_at) where deleted_at is null;
select core.setup_std_table('calendar.events', 'calendar', 'plan', 'title');

create or replace function calendar.step(p_rec text) returns interval language sql immutable as $$
  select case p_rec when 'daily' then interval '1 day' when 'weekly' then interval '7 days' when 'monthly' then interval '1 month'
                    when 'yearly' then interval '1 year' end $$;

-- Lịch tổng hợp trong khoảng [p_from, p_to]: sự kiện (đã mở rộng lặp lại) + sinh nhật/giỗ + hóa đơn + giấy tờ hết hạn
-- + tiêm chủng + việc nhà + hộp thời gian. Mỗi nguồn theo quyền của người xem.
create or replace function calendar.agenda(p_family uuid, p_from date, p_to date)
returns table (source text, ref_id uuid, title text, starts_at timestamptz, ends_at timestamptz, all_day boolean, category text, link text, detail text)
language plpgsql stable security invoker set search_path = '' as $$
begin
  if p_to < p_from or p_to - p_from > 400 then raise exception 'Khoảng ngày không hợp lệ (tối đa 400 ngày)' using errcode = '22023'; end if;
  return query
  select 'event', e.id, e.title, occ.s, occ.s + coalesce(e.ends_at - e.starts_at, interval '0'), e.all_day, e.category, '/lich?su-kien=' || e.id, e.location
  from calendar.events e
  cross join lateral (
    select e.starts_at + n * coalesce(calendar.step(e.recurrence), interval '0') as s
    from generate_series(0, case when e.recurrence = 'none' then 0 else 2000 end) n
    where e.recurrence <> 'none' or n = 0
    limit case when e.recurrence = 'none' then 1 else 2001 end) occ
  where e.family_id = p_family
    and occ.s < (p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh'
    and occ.s + coalesce(e.ends_at - e.starts_at, interval '0') >= p_from::timestamp at time zone 'Asia/Ho_Chi_Minh'
    and (e.recur_until is null or (occ.s at time zone 'Asia/Ho_Chi_Minh')::date <= e.recur_until);

  if core.can(p_family, 'people', 'view') or core.is_member(p_family) then
    return query
    select 'person_event', u.event_id, u.title, (u.next_date::timestamp at time zone 'Asia/Ho_Chi_Minh'), null::timestamptz, true,
           case when u.kind = 'death_anniversary' then 'ky_niem' else 'gia_dinh' end, '/thanh-vien/' || u.person_id,
           coalesce(u.lunar_label, '')
    from people.upcoming_events(p_family, (p_to - least(p_from, (now() at time zone 'Asia/Ho_Chi_Minh')::date))::int + 1,
                                least(p_from, (now() at time zone 'Asia/Ho_Chi_Minh')::date)) u
    where u.next_date between p_from and p_to;
  end if;

  return query
  select 'bill', bp.id, u.name || ' tháng ' || to_char(bp.period_month, 'MM/YYYY'), (bp.due_date::timestamp at time zone 'Asia/Ho_Chi_Minh'), null::timestamptz, true,
         'khac', '/hoa-don', to_char(bp.amount, 'FM999G999G999') || ' đ'
  from bills.periods bp join bills.utility_accounts u on u.id = bp.utility_id
  where bp.family_id = p_family and bp.paid_on is null and bp.due_date between p_from and p_to;

  return query
  select 'vaccine', v.id, 'Tiêm: ' || v.vaccine || coalesce(' (mũi ' || v.dose_no || ')', ''), (v.next_due_on::timestamp at time zone 'Asia/Ho_Chi_Minh'), null::timestamptz, true,
         'kham', '/suc-khoe', null
  from health.vaccinations v where v.family_id = p_family and v.next_due_on between p_from and p_to and v.given_on is distinct from v.next_due_on;

  return query
  select 'document', d.id, 'Hết hạn: ' || d.title, (d.expires_on::timestamp at time zone 'Asia/Ho_Chi_Minh'), null::timestamptz, true,
         'khac', '/giay-to', null
  from documents.documents d where d.family_id = p_family and d.expires_on between p_from and p_to;

  return query
  select 'task', t.id, t.title, (t.due_on::timestamp at time zone 'Asia/Ho_Chi_Minh'), null::timestamptz, true, 'gia_dinh', '/cong-viec', null
  from tasks.tasks t where t.family_id = p_family and t.status <> 'done' and t.due_on between p_from and p_to;

  return query
  select 'capsule', c.capsule_id, 'Mở hộp thời gian: ' || c.title, (c.open_on::timestamp at time zone 'Asia/Ho_Chi_Minh'), null::timestamptz, true,
         'ky_niem', '/hop-thoi-gian', null
  from time_capsule.list(p_family) c where c.sealed_at is not null and c.open_on between p_from and p_to;
end $$;

-- Nhắc sự kiện trước giờ hẹn (chạy mỗi 5 phút, cùng nhịp gửi thông báo đẩy)
create or replace function calendar.queue_reminders(p_now timestamptz default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_now timestamptz := coalesce(p_now, now()); e record; s timestamptz; m int; v_n int := 0;
begin
  for e in select * from calendar.events where deleted_at is null and cardinality(remind_minutes) > 0
           and (recurrence <> 'none' or starts_at between v_now - interval '1 day' and v_now + interval '8 days') loop
    for s in select e.starts_at + n * coalesce(calendar.step(e.recurrence), interval '0')
             from generate_series(0, case when e.recurrence = 'none' then 0 else 3000 end) n
             where e.starts_at + n * coalesce(calendar.step(e.recurrence), interval '0') between v_now - interval '5 minutes' and v_now + interval '7 days 5 minutes'
               and (e.recur_until is null or ((e.starts_at + n * coalesce(calendar.step(e.recurrence), interval '0')) at time zone 'Asia/Ho_Chi_Minh')::date <= e.recur_until) loop
      foreach m in array e.remind_minutes loop
        if s - make_interval(mins => m) > v_now - interval '5 minutes' and s - make_interval(mins => m) <= v_now then
          v_n := v_n + core.notify_visible(e.family_id, e.owner_id, e.visibility, 'calendar', 'calendar',
            case when m = 0 then 'Bắt đầu: ' else 'Sắp tới: ' end || e.title,
            to_char(s at time zone 'Asia/Ho_Chi_Minh', 'HH24:MI DD/MM') || coalesce(' · ' || e.location, ''), '/lich',
            'ev:' || e.id || ':' || extract(epoch from s)::bigint || ':' || m);
        end if;
      end loop;
    end loop;
  end loop;
  return v_n;
end $$;

-- =====================================================================
-- 4. MODULE 08 — Nhà cửa và tài sản (đồ dùng, bảo hành, bảo dưỡng)
-- =====================================================================
create schema if not exists home;
grant usage on schema home to authenticated, service_role;

create table home.items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  name text not null check (char_length(trim(name)) between 1 and 160),
  category text not null default 'dien_tu' check (category in ('dien_tu','dien_lanh','noi_that','bep','xe','nha','dung_cu','khac')),
  brand text check (char_length(brand) <= 80),
  model text check (char_length(model) <= 80),
  serial_no text check (char_length(serial_no) <= 80),
  location text check (char_length(location) <= 120),
  purchased_on date,
  price bigint check (price >= 0),
  shop text check (char_length(shop) <= 160),
  warranty_until date,
  file_ids uuid[] not null default '{}',     -- hóa đơn mua, phiếu bảo hành, sách hướng dẫn
  notes text check (char_length(notes) <= 2000),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create table home.maintenance (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  item_id uuid references home.items(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 160),   -- "Vệ sinh máy lạnh", "Thay lõi lọc nước"
  every_months smallint check (every_months between 1 and 120),
  next_due_on date,
  last_done_on date,
  notes text check (char_length(notes) <= 1000),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create table home.service_log (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  item_id uuid references home.items(id) on delete cascade,
  maintenance_id uuid references home.maintenance(id) on delete set null,
  done_on date not null,
  title text not null check (char_length(trim(title)) between 1 and 200),
  cost bigint check (cost >= 0),
  vendor text check (char_length(vendor) <= 160),
  transaction_id uuid references finance.transactions(id) on delete set null,
  notes text check (char_length(notes) <= 1000),
  file_ids uuid[] not null default '{}',
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
select core.setup_std_table('home.items', 'home', 'document', 'name');
select core.setup_std_table('home.maintenance', 'home', 'plan', 'title');
select core.setup_std_table('home.service_log', 'home', 'document', 'title');
insert into core.trash_children values ('home.items', 'home.maintenance', 'item_id'), ('home.items', 'home.service_log', 'item_id');

-- Ghi nhận đã bảo dưỡng: lưu nhật ký, dời hạn kế tiếp, (tùy chọn) ghi một khoản chi vào Tài chính
create or replace function home.record_service(p_maintenance uuid, p_done_on date, p_cost bigint default null,
  p_vendor text default null, p_account uuid default null, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare m record; v_tx uuid; v_log uuid;
begin
  select * into m from home.maintenance where id = p_maintenance and deleted_at is null for update;
  if m.id is null or not core.row_editable(m.family_id, m.owner_id, m.visibility, 'home') then
    raise exception 'Không có quyền' using errcode = '42501'; end if;
  if p_account is not null and coalesce(p_cost, 0) > 0 then
    if not core.can(m.family_id, 'finance', 'create') then raise exception 'Không có quyền ghi thu chi' using errcode = '42501'; end if;
    insert into finance.transactions (family_id, owner_id, visibility, kind, amount, occurred_on, account_id, category_id, counterparty, note, source, source_ref, created_by)
    values (m.family_id, auth.uid(), m.visibility, 'expense', p_cost, p_done_on, p_account,
            (select id from finance.categories where family_id = m.family_id and system_key = 'nha_cua'), p_vendor, m.title, 'home', m.id, auth.uid())
    returning id into v_tx;
  end if;
  insert into home.service_log (family_id, owner_id, visibility, item_id, maintenance_id, done_on, title, cost, vendor, transaction_id, notes, created_by)
  values (m.family_id, auth.uid(), m.visibility, m.item_id, m.id, p_done_on, m.title, p_cost, p_vendor, v_tx, p_note, auth.uid()) returning id into v_log;
  update home.maintenance set last_done_on = p_done_on,
    next_due_on = case when every_months is not null then (p_done_on + make_interval(months => every_months))::date else null end
  where id = m.id;
  return v_log;
end $$;
grant execute on all functions in schema home to authenticated, service_role;

alter table finance.transactions drop constraint transactions_source_check;
alter table finance.transactions add constraint transactions_source_check
  check (source in ('manual','offline','recurring','bill','shopping','debt','import','bank','home'));

-- =====================================================================
-- 5. MODULE 11 — Giấy tờ và tài liệu. Số giấy tờ được MÃ HÓA (number_enc). Mặc định "Chỉ mình tôi".
-- =====================================================================
create schema if not exists documents;
grant usage on schema documents to authenticated, service_role;

create table documents.documents (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'private' check (visibility in ('private','admins','family')),
  person_id uuid references people.persons(id) on delete set null,
  kind text not null check (kind in ('cccd','ho_chieu','khai_sinh','ket_hon','ho_khau','bang_lai','dang_ky_xe','bao_hiem_y_te','bao_hiem',
                                     'so_do','hop_dong','bang_cap','hoc_ba','so_tiem','khac')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  number text,                   -- không lưu: trigger mã hóa vào number_enc
  number_enc bytea,
  number_last4 text check (char_length(number_last4) <= 4),   -- để nhận ra giấy tờ mà không cần giải mã
  issued_on date,
  expires_on date,
  issuer text check (char_length(issuer) <= 200),
  storage_place text check (char_length(storage_place) <= 200),   -- "Tủ sắt phòng ngủ, ngăn 2"
  notes text check (char_length(notes) <= 2000),
  file_ids uuid[] not null default '{}',
  remind_days integer[] not null default '{60,30,7}',
  is_protected boolean not null default true,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check (expires_on is null or issued_on is null or expires_on >= issued_on)
);
create or replace function documents.encrypt_number() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.number is not null then
    new.number := regexp_replace(trim(new.number), '\s+', ' ', 'g');
    new.number_last4 := right(regexp_replace(new.number, '\s', '', 'g'), 4);
    new.number_enc := core.enc(new.number);
    new.number := null;
  end if;
  return new;
end $$;
create trigger documents_encrypt before insert or update on documents.documents for each row execute function documents.encrypt_number();
select core.setup_std_table('documents.documents', 'documents', 'document', 'title', true);

create view documents.documents_v with (security_invoker = true) as
  select d.id, d.family_id, d.owner_id, d.visibility, d.person_id, d.kind, d.title, d.number_last4, d.issued_on, d.expires_on, d.issuer,
         d.storage_place, d.notes, d.file_ids, d.remind_days, d.is_protected, d.version, d.created_by, d.created_at, d.updated_at,
         case when d.expires_on is null then null else d.expires_on - (now() at time zone 'Asia/Ho_Chi_Minh')::date end as days_to_expiry
  from documents.documents d where d.deleted_at is null;
grant select on documents.documents_v to authenticated;

-- Xem số giấy tờ đầy đủ: phải gọi riêng, được ghi nhật ký (ai xem, lúc nào)
create or replace function documents.reveal_number(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
declare d record;
begin
  select * into d from documents.documents where id = p_id and deleted_at is null;
  if d.id is null or not core.row_visible(d.family_id, d.owner_id, d.visibility, 'documents') then
    raise exception 'Không có quyền' using errcode = '42501'; end if;
  perform core.write_log(d.family_id, 'reveal', 'documents', 'documents.documents', p_id, '{}'::jsonb);
  return core.dec(d.number_enc);
end $$;
grant execute on all functions in schema documents to authenticated, service_role;

-- =====================================================================
-- 6. MODULE 12 — Family Vault: MÃ HÓA ĐẦU CUỐI trên thiết bị.
--    Máy chủ chỉ giữ dữ liệu đã mã hóa + khóa đã bọc. Không có mật khẩu kho → không ai giải được, kể cả quản trị
--    và người quản lý máy chủ. Quên mật khẩu kho và mất mã khôi phục 24 tiếng = mất dữ liệu kho (có cảnh báo rõ).
-- =====================================================================
create schema if not exists family_vault;
grant usage on schema family_vault to authenticated, service_role;

create table family_vault.keys (
  user_id uuid primary key references auth.users(id) on delete cascade,
  family_id uuid not null references core.families(id) on delete cascade,
  kdf text not null default 'PBKDF2-SHA256' check (kdf = 'PBKDF2-SHA256'),
  kdf_iterations integer not null check (kdf_iterations >= 300000),
  salt text not null check (char_length(salt) between 16 and 64),
  wrapped_key text not null,           -- khóa kho (AES-256) bọc bằng khóa từ mật khẩu (AES-GCM), base64
  wrap_iv text not null,
  recovery_wrapped_key text not null,  -- khóa kho bọc bằng mã khôi phục 24 tiếng
  recovery_iv text not null,
  recovery_salt text not null,
  auto_lock_minutes smallint not null default 5 check (auto_lock_minutes between 1 and 60),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  failed_unlocks integer not null default 0,
  locked_until timestamptz
);

create table family_vault.items (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  ciphertext text not null check (char_length(ciphertext) <= 400000),   -- JSON {kind,title,fields,...} đã mã hóa, base64
  iv text not null,
  file_ids uuid[] not null default '{}',                                  -- tệp đã mã hóa trên thiết bị
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create trigger fv_family before insert or update on family_vault.items for each row execute function core.check_row_family();
create trigger fv_version before update on family_vault.items for each row execute function core.touch_and_version();
create trigger fv_audit after insert or update on family_vault.items for each row execute function core.audit_row('vault', 'redact');
insert into core.trash_tables values ('family_vault.items', 'vault', 'vault', 'iv');

alter table family_vault.keys enable row level security;
create policy fvk_own on family_vault.keys for all to authenticated
  using (user_id = auth.uid() and core.is_member(family_id))
  with check (user_id = auth.uid() and core.is_member(family_id) and core.can(family_id, 'vault', 'create'));
alter table family_vault.items enable row level security;
-- Chỉ chủ kho. Không có nhánh cho quản trị.
create policy fvi_sel on family_vault.items for select to authenticated using (deleted_at is null and owner_id = auth.uid() and core.is_member(family_id));
create policy fvi_ins on family_vault.items for insert to authenticated with check (deleted_at is null and owner_id = auth.uid() and created_by = auth.uid()
  and core.can(family_id, 'vault', 'create') and exists (select 1 from family_vault.keys k where k.user_id = auth.uid()));
create policy fvi_upd on family_vault.items for update to authenticated using (deleted_at is null and owner_id = auth.uid()) with check (owner_id = auth.uid());
grant select, insert, update, delete on family_vault.keys to authenticated;
grant select, insert, update on family_vault.items to authenticated;
grant all on all tables in schema family_vault to service_role;

-- Chống dò mật khẩu kho: máy khách báo mở thất bại → khóa tạm tăng dần; mở được → xóa bộ đếm.
create or replace function family_vault.report_unlock(p_ok boolean) returns timestamptz
language plpgsql security definer set search_path = '' as $$
declare k record;
begin
  select * into k from family_vault.keys where user_id = auth.uid() for update;
  if k.user_id is null then raise exception 'Chưa tạo kho' using errcode = 'P0002'; end if;
  if p_ok then
    update family_vault.keys set failed_unlocks = 0, locked_until = null where user_id = auth.uid();
    perform core.write_log(k.family_id, 'unlock', 'vault', null, null, '{}'::jsonb);
    return null;
  end if;
  update family_vault.keys set failed_unlocks = failed_unlocks + 1,
    locked_until = case when failed_unlocks + 1 >= 5 then now() + make_interval(mins => least(60, power(2, failed_unlocks + 1 - 5)::int)) else null end
  where user_id = auth.uid() returning * into k;
  perform core.write_log(k.family_id, 'unlock_failed', 'vault', null, null, jsonb_build_object('count', k.failed_unlocks), 'failure');
  if k.failed_unlocks = 5 then
    perform core.notify(auth.uid(), k.family_id, 'security', 'Nhập sai mật khẩu Family Vault 5 lần', 'Kho tạm khóa. Nếu không phải bạn, hãy đổi mật khẩu tài khoản.', '/kho-bao-mat', null);
  end if;
  return k.locked_until;
end $$;
grant execute on all functions in schema family_vault to authenticated, service_role;

-- Đếm số mục cho chính chủ (không lộ nội dung)
create or replace function family_vault.status() returns table (has_vault boolean, item_count bigint, locked_until timestamptz, auto_lock_minutes smallint)
language sql stable security invoker set search_path = '' as $$
  select exists (select 1 from family_vault.keys where user_id = auth.uid()),
         (select count(*) from family_vault.items where owner_id = auth.uid() and deleted_at is null),
         (select k.locked_until from family_vault.keys k where k.user_id = auth.uid()),
         (select k.auto_lock_minutes from family_vault.keys k where k.user_id = auth.uid())
$$;

-- =====================================================================
-- 7. MODULE 13 — Công việc gia đình (việc nhà, việc của con, có lặp lại và điểm thưởng)
-- =====================================================================
create schema if not exists tasks;
grant usage on schema tasks to authenticated, service_role;

create table tasks.tasks (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  notes text check (char_length(notes) <= 2000),
  category text not null default 'viec_nha' check (category in ('viec_nha','hoc','mua_sam','giay_to','suc_khoe','khac')),
  assignee uuid references auth.users(id),
  due_on date,
  priority smallint not null default 2 check (priority between 1 and 3),     -- 1 gấp · 2 thường · 3 khi rảnh
  status text not null default 'todo' check (status in ('todo','doing','done')),
  recurrence text not null default 'none' check (recurrence in ('none','daily','weekly','monthly')),
  points smallint not null default 0 check (points between 0 and 100),
  done_at timestamptz, done_by uuid references auth.users(id),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create index on tasks.tasks (family_id, status, due_on) where deleted_at is null;
select core.setup_std_table('tasks.tasks', 'tasks', 'plan', 'title');
-- Người được giao được đánh dấu xong việc dù không phải chủ việc
create policy tasks_tasks_assignee on tasks.tasks for update to authenticated
  using (deleted_at is null and assignee = auth.uid() and core.can(family_id, 'tasks', 'view') and core.row_visible(family_id, owner_id, visibility, 'tasks'))
  with check (deleted_at is null and assignee = auth.uid());

create or replace function tasks.on_status() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and old.assignee is not distinct from auth.uid() and old.owner_id <> auth.uid()
     and not core.row_editable(old.family_id, old.owner_id, old.visibility, 'tasks')
     and (new.title, new.notes, new.due_on, new.assignee, new.points, new.recurrence, new.visibility, new.priority, new.category)
         is distinct from (old.title, old.notes, old.due_on, old.assignee, old.points, old.recurrence, old.visibility, old.priority, old.category) then
    raise exception 'Người được giao chỉ đổi được trạng thái việc' using errcode = '42501';
  end if;
  if new.status = 'done' and (tg_op = 'INSERT' or old.status <> 'done') then
    new.done_at := now(); new.done_by := auth.uid();
  elsif new.status <> 'done' then
    new.done_at := null; new.done_by := null;
  end if;
  return new;
end $$;
create trigger tasks_status before insert or update on tasks.tasks for each row execute function tasks.on_status();

-- Việc lặp lại: xong việc này thì tạo sẵn việc kỳ sau
create or replace function tasks.spawn_next() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'done' and old.status <> 'done' and new.recurrence <> 'none' then
    insert into tasks.tasks (family_id, owner_id, visibility, title, notes, category, assignee, due_on, priority, recurrence, points, created_by)
    values (new.family_id, new.owner_id, new.visibility, new.title, new.notes, new.category, new.assignee,
            (coalesce(new.due_on, (now() at time zone 'Asia/Ho_Chi_Minh')::date) + case new.recurrence when 'daily' then interval '1 day'
              when 'weekly' then interval '7 days' else interval '1 month' end)::date,
            new.priority, new.recurrence, new.points, new.owner_id);
  end if;
  return null;
end $$;
create trigger tasks_spawn after update on tasks.tasks for each row execute function tasks.spawn_next();

create or replace function tasks.points_board(p_family uuid, p_from date default null)
returns table (user_id uuid, display_name text, done_count bigint, points bigint)
language sql stable security invoker set search_path = '' as $$
  select t.done_by, m.display_name, count(*), coalesce(sum(t.points), 0)
  from tasks.tasks t join core.memberships m on m.user_id = t.done_by and m.family_id = t.family_id
  where t.family_id = p_family and t.status = 'done'
    and t.done_at >= coalesce(p_from, date_trunc('month', now() at time zone 'Asia/Ho_Chi_Minh')::date)::timestamp at time zone 'Asia/Ho_Chi_Minh'
  group by t.done_by, m.display_name order by 4 desc, 3 desc
$$;
grant execute on all functions in schema tasks to authenticated, service_role;

-- =====================================================================
-- 8. MODULE 15 — Thực đơn và sổ tay
-- =====================================================================
create schema if not exists notebook;
grant usage on schema notebook to authenticated, service_role;

create table notebook.recipes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  title text not null check (char_length(trim(title)) between 1 and 160),
  ingredients text check (char_length(ingredients) <= 5000),    -- mỗi dòng một nguyên liệu
  steps text check (char_length(steps) <= 20000),
  servings smallint check (servings between 1 and 50),
  minutes smallint check (minutes between 1 and 1440),
  tags text[] not null default '{}',
  for_baby boolean not null default false,
  photo_file_id uuid references core.files(id) on delete set null,
  source text check (char_length(source) <= 300),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
create table notebook.meal_plans (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  plan_date date not null,
  meal text not null check (meal in ('sang','trua','toi','phu')),
  recipe_id uuid references notebook.recipes(id) on delete set null,
  title text check (char_length(title) <= 160),
  note text check (char_length(note) <= 300),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid,
  check (recipe_id is not null or title is not null)
);
create index on notebook.meal_plans (family_id, plan_date) where deleted_at is null;
create table notebook.notes (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  title text not null check (char_length(trim(title)) between 1 and 200),
  body text check (char_length(body) <= 50000),
  pinned boolean not null default false,
  color text not null default 'kem' check (color in ('kem','vang','xanh','hong','nau')),
  tags text[] not null default '{}',
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(), created_at timestamptz not null default now(),
  updated_by uuid, updated_at timestamptz not null default now(),
  deleted_at timestamptz, deleted_by uuid, delete_batch uuid
);
select core.setup_std_table('notebook.recipes', 'notebook', 'plan', 'title');
select core.setup_std_table('notebook.meal_plans', 'notebook', 'plan', 'title');
select core.setup_std_table('notebook.notes', 'notebook', 'plan', 'title');

-- Đưa nguyên liệu của các món trong thực đơn vào một danh sách mua sắm (mỗi dòng nguyên liệu → một món)
create or replace function notebook.add_to_shopping(p_list uuid, p_recipes uuid[]) returns integer
language plpgsql security invoker set search_path = '' as $$
declare v_fam uuid; v_n int;
begin
  select family_id into v_fam from shopping.lists where id = p_list;
  if v_fam is null then raise exception 'Không tìm thấy danh sách' using errcode = 'P0002'; end if;
  insert into shopping.items (family_id, list_id, name, note, created_by)
  select v_fam, p_list, left(trim(line), 120), 'Cho món: ' || r.title, auth.uid()
  from notebook.recipes r, regexp_split_to_table(coalesce(r.ingredients, ''), E'\n') line
  where r.id = any(p_recipes) and trim(line) <> '';
  get diagnostics v_n = row_count;
  return v_n;
end $$;
grant execute on all functions in schema notebook to authenticated, service_role;

-- =====================================================================
-- 9. Nhắc việc hằng ngày cho Giai đoạn 4 (07:15 giờ VN)
-- =====================================================================
create or replace function core.queue_life_reminders(p_today date default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_today date := coalesce(p_today, (now() at time zone 'Asia/Ho_Chi_Minh')::date); r record; v_n int := 0; d int;
begin
  -- Giấy tờ sắp hết hạn
  for r in select * from documents.documents where deleted_at is null and expires_on is not null loop
    d := r.expires_on - v_today;
    if d = any(r.remind_days) or d = 0 then
      v_n := v_n + core.notify_visible(r.family_id, r.owner_id, r.visibility, 'documents', 'document_expiry',
        case when d = 0 then 'Hết hạn hôm nay: ' else 'Còn ' || d || ' ngày hết hạn: ' end || r.title,
        'Hết hạn ' || to_char(r.expires_on, 'DD/MM/YYYY'), '/giay-to', 'doc:' || r.id || ':' || d);
    end if;
  end loop;
  -- Tiêm chủng tới hạn
  for r in select v.*, p.nickname, p.full_name from health.vaccinations v join people.persons p on p.id = v.person_id
           where v.deleted_at is null and v.next_due_on is not null and v.next_due_on - v_today in (7, 1, 0) loop
    v_n := v_n + core.notify_visible(r.family_id, r.owner_id, r.visibility, 'health', 'vaccine',
      'Lịch tiêm của ' || coalesce(r.nickname, r.full_name) || ': ' || r.vaccine, 'Ngày ' || to_char(r.next_due_on, 'DD/MM/YYYY'), '/suc-khoe',
      'vac:' || r.id || ':' || (r.next_due_on - v_today));
  end loop;
  -- Bảo hành sắp hết, bảo dưỡng tới hạn
  for r in select * from home.items where deleted_at is null and warranty_until is not null and warranty_until - v_today in (30, 0) loop
    v_n := v_n + core.notify_visible(r.family_id, r.owner_id, r.visibility, 'home', 'warranty',
      'Bảo hành ' || r.name || case when r.warranty_until = v_today then ' hết hôm nay' else ' còn 30 ngày' end,
      'Hết bảo hành ' || to_char(r.warranty_until, 'DD/MM/YYYY'), '/nha-cua', 'war:' || r.id || ':' || (r.warranty_until - v_today));
  end loop;
  for r in select * from home.maintenance where deleted_at is null and next_due_on is not null and next_due_on - v_today in (3, 0) loop
    v_n := v_n + core.notify_visible(r.family_id, r.owner_id, r.visibility, 'home', 'maintenance',
      'Tới hạn: ' || r.title, 'Ngày ' || to_char(r.next_due_on, 'DD/MM/YYYY'), '/nha-cua', 'mnt:' || r.id || ':' || r.next_due_on);
  end loop;
  -- Việc đến hạn hôm nay: báo người được giao (hoặc chủ việc)
  for r in select * from tasks.tasks where deleted_at is null and status <> 'done' and due_on = v_today loop
    perform core.notify(coalesce(r.assignee, r.owner_id), r.family_id, 'task', 'Việc hôm nay: ' || r.title, '', '/cong-viec', 'task:' || r.id || ':' || v_today);
    v_n := v_n + 1;
  end loop;
  return v_n;
end $$;
revoke execute on function core.queue_life_reminders(date) from public, anon, authenticated;
revoke execute on function calendar.queue_reminders(timestamptz) from public, anon, authenticated;
grant execute on function calendar.agenda(uuid, date, date), calendar.step(text) to authenticated;

do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.schedule('nha-minh-life-reminders', '15 0 * * *', 'select core.queue_life_reminders()');      -- 07:15 giờ VN
    perform cron.schedule('nha-minh-med-reminders', '*/15 * * * *', 'select health.queue_med_reminders()');
    perform cron.schedule('nha-minh-calendar-reminders', '*/5 * * * *', 'select calendar.queue_reminders()');
  end if;
end $$;
