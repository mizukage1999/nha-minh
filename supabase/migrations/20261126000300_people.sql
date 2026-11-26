-- =====================================================================
-- Migration 0003 · MODULE 01 – Hồ sơ thành viên gia đình (schema people)
-- + Âm lịch Việt Nam (thuật toán Hồ Ngọc Đức, múi giờ +7) cho ngày giỗ / sinh nhật âm.
-- =====================================================================
create schema if not exists people;
grant usage on schema people to authenticated, service_role;

-- ---------------------------------------------------------------------
-- 1. Âm lịch
-- ---------------------------------------------------------------------
create or replace function people.jd_from_date(dd int, mm int, yy int) returns int
language plpgsql immutable as $$
declare a int; y int; m int; jd int;
begin
  a := div(14 - mm, 12); y := yy + 4800 - a; m := mm + 12 * a - 3;
  jd := dd + div(153 * m + 2, 5) + 365 * y + div(y, 4) - div(y, 100) + div(y, 400) - 32045;
  if jd < 2299161 then jd := dd + div(153 * m + 2, 5) + 365 * y + div(y, 4) - 32083; end if;
  return jd;
end $$;

create or replace function people.jd_to_date(jd int) returns date
language plpgsql immutable as $$
declare a int; b int; c int; d int; e int; m int;
begin
  if jd > 2299160 then a := jd + 32044; b := div(4 * a + 3, 146097); c := a - div(b * 146097, 4);
  else b := 0; c := jd + 32082; end if;
  d := div(4 * c + 3, 1461); e := c - div(1461 * d, 4); m := div(5 * e + 2, 153);
  return make_date((b * 100 + d - 4800 + div(m, 10))::int, (m + 3 - 12 * div(m, 10))::int, (e - div(153 * m + 2, 5) + 1)::int);
end $$;

create or replace function people.new_moon_day(k int, tz double precision default 7) returns int
language plpgsql immutable as $$
declare t double precision := k / 1236.85; t2 double precision; t3 double precision; dr double precision := pi() / 180;
        jd1 double precision; m double precision; mpr double precision; f double precision; c1 double precision; deltat double precision;
begin
  t2 := t * t; t3 := t2 * t;
  jd1 := 2415020.75933 + 29.53058868 * k + 0.0001178 * t2 - 0.000000155 * t3;
  jd1 := jd1 + 0.00033 * sin((166.56 + 132.87 * t - 0.009173 * t2) * dr);
  m := 359.2242 + 29.10535608 * k - 0.0000333 * t2 - 0.00000347 * t3;
  mpr := 306.0253 + 385.81691806 * k + 0.0107306 * t2 + 0.00001236 * t3;
  f := 21.2964 + 390.67050646 * k - 0.0016528 * t2 - 0.00000239 * t3;
  c1 := (0.1734 - 0.000393 * t) * sin(m * dr) + 0.0021 * sin(2 * dr * m);
  c1 := c1 - 0.4068 * sin(mpr * dr) + 0.0161 * sin(dr * 2 * mpr);
  c1 := c1 - 0.0004 * sin(dr * 3 * mpr);
  c1 := c1 + 0.0104 * sin(dr * 2 * f) - 0.0051 * sin(dr * (m + mpr));
  c1 := c1 - 0.0074 * sin(dr * (m - mpr)) + 0.0004 * sin(dr * (2 * f + m));
  c1 := c1 - 0.0004 * sin(dr * (2 * f - m)) - 0.0006 * sin(dr * (2 * f + mpr));
  c1 := c1 + 0.0010 * sin(dr * (2 * f - mpr)) + 0.0005 * sin(dr * (2 * mpr + m));
  if t < -11 then deltat := 0.001 + 0.000839 * t + 0.0002261 * t2 - 0.00000845 * t3 - 0.000000081 * t * t3;
  else deltat := -0.000278 + 0.000265 * t + 0.000262 * t2; end if;
  return floor(jd1 + c1 - deltat + 0.5 + tz / 24)::int;
end $$;

create or replace function people.sun_longitude_sector(day_number int, tz double precision default 7) returns int
language plpgsql immutable as $$
declare jdn double precision := day_number - 0.5 - tz / 24; t double precision; t2 double precision;
        dr double precision := pi() / 180; m double precision; l0 double precision; dl double precision; l double precision;
begin
  t := (jdn - 2451545.0) / 36525; t2 := t * t;
  m := 357.52910 + 35999.05030 * t - 0.0001559 * t2 - 0.00000048 * t * t2;
  l0 := 280.46645 + 36000.76983 * t + 0.0003032 * t2;
  dl := (1.914600 - 0.004817 * t - 0.000014 * t2) * sin(dr * m);
  dl := dl + (0.019993 - 0.000101 * t) * sin(dr * 2 * m) + 0.000290 * sin(dr * 3 * m);
  l := (l0 + dl) * dr;
  l := l - pi() * 2 * floor(l / (pi() * 2));
  return floor(l / pi() * 6)::int;
end $$;

create or replace function people.lunar_month11(yy int, tz double precision default 7) returns int
language plpgsql immutable as $$
declare off int; k int; nm int;
begin
  off := people.jd_from_date(31, 12, yy) - 2415021;
  k := floor(off / 29.530588853)::int;
  nm := people.new_moon_day(k, tz);
  if people.sun_longitude_sector(nm, tz) >= 9 then nm := people.new_moon_day(k - 1, tz); end if;
  return nm;
end $$;

create or replace function people.leap_month_offset(a11 int, tz double precision default 7) returns int
language plpgsql immutable as $$
declare k int; last int; i int := 1; arc int;
begin
  k := floor((a11 - 2415021.076998695) / 29.530588853 + 0.5)::int;
  arc := people.sun_longitude_sector(people.new_moon_day(k + i, tz), tz);
  loop
    last := arc; i := i + 1;
    arc := people.sun_longitude_sector(people.new_moon_day(k + i, tz), tz);
    exit when arc = last or i >= 14;
  end loop;
  return i - 1;
end $$;

-- Dương → âm. Trả về (ngày, tháng, năm âm, nhuận?)
create or replace function people.solar_to_lunar(p_date date, tz double precision default 7,
  out lunar_day int, out lunar_month int, out lunar_year int, out is_leap boolean)
language plpgsql immutable as $$
declare day_number int; k int; month_start int; a11 int; b11 int; diff int; leap_diff int;
        yy int := extract(year from p_date);
begin
  day_number := people.jd_from_date(extract(day from p_date)::int, extract(month from p_date)::int, yy);
  k := floor((day_number - 2415021.076998695) / 29.530588853)::int;
  month_start := people.new_moon_day(k + 1, tz);
  if month_start > day_number then month_start := people.new_moon_day(k, tz); end if;
  a11 := people.lunar_month11(yy, tz); b11 := a11;
  if a11 >= month_start then lunar_year := yy; a11 := people.lunar_month11(yy - 1, tz);
  else lunar_year := yy + 1; b11 := people.lunar_month11(yy + 1, tz); end if;
  lunar_day := day_number - month_start + 1;
  diff := floor((month_start - a11) / 29.0)::int;
  is_leap := false; lunar_month := diff + 11;
  if b11 - a11 > 365 then
    leap_diff := people.leap_month_offset(a11, tz);
    if diff >= leap_diff then
      lunar_month := diff + 10;
      if diff = leap_diff then is_leap := true; end if;
    end if;
  end if;
  if lunar_month > 12 then lunar_month := lunar_month - 12; end if;
  if lunar_month >= 11 and diff < 4 then lunar_year := lunar_year - 1; end if;
end $$;

-- Âm → dương. NULL nếu tháng nhuận không tồn tại.
create or replace function people.lunar_to_solar(p_day int, p_month int, p_year int, p_leap boolean default false,
  tz double precision default 7) returns date
language plpgsql immutable as $$
declare a11 int; b11 int; k int; off int; leap_off int; leap_month int; month_start int;
begin
  if p_month < 11 then a11 := people.lunar_month11(p_year - 1, tz); b11 := people.lunar_month11(p_year, tz);
  else a11 := people.lunar_month11(p_year, tz); b11 := people.lunar_month11(p_year + 1, tz); end if;
  k := floor(0.5 + (a11 - 2415021.076998695) / 29.530588853)::int;
  off := p_month - 11; if off < 0 then off := off + 12; end if;
  if b11 - a11 > 365 then
    leap_off := people.leap_month_offset(a11, tz);
    leap_month := leap_off - 2; if leap_month < 0 then leap_month := leap_month + 12; end if;
    if p_leap and p_month <> leap_month then return null;
    elsif p_leap or off >= leap_off then off := off + 1; end if;
  elsif p_leap then return null;
  end if;
  month_start := people.new_moon_day(k + off, tz);
  return people.jd_to_date(month_start + p_day - 1);
end $$;

-- Ngày dương của một ngày âm (tháng thường) trong năm âm cho trước; tháng thiếu thì ngày 30 → ngày 29.
create or replace function people.lunar_anniversary(p_day int, p_month int, p_lunar_year int) returns date
language plpgsql immutable as $$
declare d date; chk record;
begin
  d := people.lunar_to_solar(p_day, p_month, p_lunar_year, false);
  chk := people.solar_to_lunar(d);
  if chk.lunar_month <> p_month then d := people.lunar_to_solar(29, p_month, p_lunar_year, false); end if;
  return d;
end $$;

-- ---------------------------------------------------------------------
-- 2. Bảng hồ sơ
-- persons: thông tin cơ bản (mặc định cả nhà xem được)
-- person_details: thông tin cá nhân (mặc định RIÊNG TƯ: người tạo + chính người đó)
-- ---------------------------------------------------------------------
create table people.persons (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  owner_id uuid not null default auth.uid() references auth.users(id),
  visibility text not null default 'family' check (visibility in ('private','admins','family')),
  user_id uuid references auth.users(id) on delete set null,     -- tài khoản của chính người này (nếu có)
  full_name text not null check (char_length(trim(full_name)) between 1 and 120),
  nickname text check (char_length(nickname) <= 60),
  avatar_file_id uuid references core.files(id) on delete set null,
  birth_date date check (birth_date between '1850-01-01' and current_date + 1),
  birth_date_lunar boolean not null default false,               -- gia đình quen mừng sinh nhật theo âm lịch
  gender text check (gender in ('nam','nu','khac')),
  hometown text check (char_length(hometown) <= 200),
  relation_label text check (char_length(relation_label) <= 60),  -- "Bố", "Mẹ", "Bà ngoại"...
  side text check (side in ('noi','ngoai','nha_minh','khac')),
  is_deceased boolean not null default false,
  death_date date,
  sort_order integer not null default 0,
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid,
  delete_batch uuid,
  check (death_date is null or birth_date is null or death_date >= birth_date)
);
create unique index persons_one_per_user on people.persons (family_id, user_id) where user_id is not null and deleted_at is null;
create index on people.persons (family_id) where deleted_at is null;

create table people.person_details (
  id uuid primary key references people.persons(id) on delete cascade,
  family_id uuid not null references core.families(id) on delete cascade,
  visibility text not null default 'private' check (visibility in ('private','admins','family')),
  birth_time time,
  birth_place text check (char_length(birth_place) <= 200),
  phone text check (phone ~ '^[0-9 +().-]{6,20}$'),
  email text check (email ~* '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  address text check (char_length(address) <= 300),
  occupation text check (char_length(occupation) <= 120),
  workplace text check (char_length(workplace) <= 200),
  hobbies text check (char_length(hobbies) <= 1000),
  notes text check (char_length(notes) <= 10000),
  custom jsonb not null default '{}'::jsonb,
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

create table people.relationships (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  person_a uuid not null references people.persons(id) on delete cascade,
  person_b uuid not null references people.persons(id) on delete cascade,
  kind text not null check (kind in ('parent','spouse','sibling','other')),  -- parent: A là cha/mẹ của B
  label text check (char_length(label) <= 60),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid,
  delete_batch uuid,
  check (person_a <> person_b)
);
create unique index relationships_unique on people.relationships (person_a, person_b, kind) where deleted_at is null;

create table people.person_events (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  person_id uuid not null references people.persons(id) on delete cascade,
  kind text not null check (kind in ('birthday','wedding','death_anniversary','anniversary','other')),
  title text not null check (char_length(title) between 1 and 120),
  is_lunar boolean not null default false,
  solar_date date,                       -- dùng khi is_lunar = false (lấy ngày/tháng lặp lại hằng năm)
  lunar_day smallint check (lunar_day between 1 and 30),
  lunar_month smallint check (lunar_month between 1 and 12),
  origin_year integer,                   -- năm bắt đầu (để tính "lần thứ N")
  remind_days_before smallint not null default 3 check (remind_days_before between 0 and 60),
  auto_generated boolean not null default false,
  note text check (char_length(note) <= 2000),
  is_protected boolean not null default false,
  version integer not null default 1,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  updated_by uuid,
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  deleted_by uuid,
  delete_batch uuid,
  check ((is_lunar and lunar_day is not null and lunar_month is not null) or (not is_lunar and solar_date is not null))
);
create unique index person_events_one_birthday on people.person_events (person_id) where kind = 'birthday' and auto_generated and deleted_at is null;

-- Trường tùy chỉnh cho hồ sơ (do quản trị định nghĩa)
create table people.custom_fields (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  field_key text not null check (field_key ~ '^[a-z][a-z0-9_]{1,40}$'),
  label text not null check (char_length(label) between 1 and 80),
  field_type text not null check (field_type in ('text','long_text','number','date','select')),
  options jsonb not null default '[]'::jsonb,
  sort_order integer not null default 0,
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now(),
  archived boolean not null default false,
  unique (family_id, field_key)
);

insert into core.trash_tables values
  ('people.persons', 'people', 'person', 'full_name'),
  ('people.relationships', 'people', 'person', 'label'),
  ('people.person_events', 'people', 'person', 'title');

-- ---------------------------------------------------------------------
-- 3. Trigger: phiên bản, kiểm toán, toàn vẹn
-- ---------------------------------------------------------------------
create trigger persons_version before update on people.persons for each row execute function core.touch_and_version();
create trigger persons_audit after insert or update on people.persons for each row execute function core.audit_row('people');
create trigger details_version before update on people.person_details for each row execute function core.touch_and_version();
-- Thông tin cá nhân: nhật ký chỉ ghi TÊN trường thay đổi, không ghi giá trị.
create trigger details_audit after insert or update on people.person_details for each row execute function core.audit_row('people', 'redact');
create trigger rel_version before update on people.relationships for each row execute function core.touch_and_version();
create trigger rel_audit after insert or update on people.relationships for each row execute function core.audit_row('people');
create trigger events_version before update on people.person_events for each row execute function core.touch_and_version();
create trigger events_audit after insert or update on people.person_events for each row execute function core.audit_row('people');

-- Cờ bảo vệ chỉ đổi qua people.set_protected (người tạo / quản trị), không qua lệnh sửa thường.
create or replace function people.guard_protected() returns trigger
language plpgsql set search_path = '' as $$
begin
  if new.is_protected is distinct from old.is_protected and current_setting('people.allow_protect', true) is distinct from 'on' then
    raise exception 'Dùng chức năng "Bảo vệ lâu dài" để đổi cờ bảo vệ' using errcode = '42501';
  end if;
  return new;
end $$;
create trigger persons_guard_protected before update of is_protected on people.persons
  for each row when (current_user not in ('postgres', 'service_role', 'supabase_admin'))
  execute function people.guard_protected();

-- Hai đầu quan hệ phải cùng gia đình; details phải cùng gia đình với hồ sơ.
create or replace function people.check_same_family() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'relationships' then
    if (select count(*) from people.persons where id in (new.person_a, new.person_b) and family_id = new.family_id) <> 2 then
      raise exception 'Hai người phải thuộc cùng gia đình' using errcode = '23514';
    end if;
  elsif tg_table_name in ('person_events') then
    if not exists (select 1 from people.persons where id = new.person_id and family_id = new.family_id) then
      raise exception 'Hồ sơ không thuộc gia đình này' using errcode = '23514';
    end if;
  elsif tg_table_name = 'person_details' then
    if not exists (select 1 from people.persons where id = new.id and family_id = new.family_id) then
      raise exception 'Hồ sơ không thuộc gia đình này' using errcode = '23514';
    end if;
  end if;
  return new;
end $$;
create trigger rel_family before insert or update on people.relationships for each row execute function people.check_same_family();
create trigger events_family before insert or update on people.person_events for each row execute function people.check_same_family();
create trigger details_family before insert or update on people.person_details for each row execute function people.check_same_family();

-- Trường tùy chỉnh: chỉ nhận khóa đã định nghĩa, đúng kiểu.
create or replace function people.validate_custom() returns trigger
language plpgsql security definer set search_path = '' as $$
declare k text; v jsonb; f record;
begin
  for k, v in select * from jsonb_each(new.custom) loop
    select * into f from people.custom_fields where family_id = new.family_id and field_key = k and not archived;
    if f.id is null then raise exception 'Trường tùy chỉnh "%" chưa được định nghĩa', k using errcode = '23514'; end if;
    if v = 'null'::jsonb then continue; end if;
    if f.field_type = 'number' and jsonb_typeof(v) <> 'number' then raise exception 'Trường "%" phải là số', f.label using errcode = '23514'; end if;
    if f.field_type in ('text','long_text','date','select') and jsonb_typeof(v) <> 'string' then
      raise exception 'Trường "%" không đúng kiểu', f.label using errcode = '23514'; end if;
    if f.field_type = 'date' and (v #>> '{}') !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'Trường "%" phải là ngày', f.label using errcode = '23514'; end if;
    if f.field_type = 'select' and not (f.options ? (v #>> '{}')) then raise exception 'Giá trị không có trong danh sách của "%"', f.label using errcode = '23514'; end if;
    if f.field_type in ('text','long_text') and char_length(v #>> '{}') > 5000 then raise exception 'Trường "%" quá dài', f.label using errcode = '23514'; end if;
  end loop;
  return new;
end $$;
create trigger details_custom before insert or update of custom on people.person_details for each row execute function people.validate_custom();

-- Tự tạo / cập nhật sự kiện sinh nhật khi có ngày sinh.
create or replace function people.sync_birthday() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ld smallint; v_lm smallint; l record;
begin
  -- Khôi phục từ thùng rác: sự kiện được khôi phục theo cùng lô, không tạo mới.
  if tg_op = 'UPDATE' and old.deleted_at is not null and new.deleted_at is null then return new; end if;
  if new.birth_date is null or new.deleted_at is not null then
    update people.person_events set deleted_at = now(), deleted_by = auth.uid(), delete_batch = coalesce(new.delete_batch, gen_random_uuid())
    where person_id = new.id and kind = 'birthday' and auto_generated and deleted_at is null;
    return new;
  end if;
  if new.birth_date_lunar then
    l := people.solar_to_lunar(new.birth_date);
    v_ld := l.lunar_day; v_lm := l.lunar_month;
  end if;
  update people.person_events set
    title = 'Sinh nhật ' || coalesce(new.nickname, new.full_name),
    is_lunar = new.birth_date_lunar,
    solar_date = case when new.birth_date_lunar then null else new.birth_date end,
    lunar_day = v_ld, lunar_month = v_lm,
    origin_year = extract(year from new.birth_date)
  where person_id = new.id and kind = 'birthday' and auto_generated and deleted_at is null;
  if not found then
    insert into people.person_events (family_id, person_id, kind, title, is_lunar, solar_date, lunar_day, lunar_month,
      origin_year, auto_generated, created_by)
    values (new.family_id, new.id, 'birthday', 'Sinh nhật ' || coalesce(new.nickname, new.full_name), new.birth_date_lunar,
      case when new.birth_date_lunar then null else new.birth_date end, v_ld, v_lm,
      extract(year from new.birth_date), true, coalesce(auth.uid(), new.created_by));
  end if;
  return new;
end $$;
create trigger persons_birthday after insert or update of birth_date, birth_date_lunar, full_name, nickname, deleted_at
  on people.persons for each row execute function people.sync_birthday();

-- ---------------------------------------------------------------------
-- 4. Phân quyền (RLS)
-- ---------------------------------------------------------------------
create or replace function people.can_view_person(p people.persons) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p.family_id) and (
       p.owner_id = auth.uid() or p.user_id = auth.uid()
    or (p.visibility = 'family' and core.can(p.family_id, 'people', 'view'))
    or (p.visibility = 'admins' and core.is_admin(p.family_id))
    or core.is_shared('people.persons', p.id, 'view'))
$$;

create or replace function people.can_edit_person(p people.persons) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(p.family_id) and (
       p.owner_id = auth.uid() or p.user_id = auth.uid()
    or (p.visibility = 'family' and core.can(p.family_id, 'people', 'edit'))
    or (p.visibility = 'admins' and core.is_admin(p.family_id))
    or core.is_shared('people.persons', p.id, 'edit'))
$$;

create or replace function people.person_by_id(p_id uuid) returns people.persons
language sql stable security definer set search_path = '' as $$ select * from people.persons where id = p_id $$;

alter table people.persons enable row level security;
create policy persons_select on people.persons for select to authenticated
  using (deleted_at is null and people.can_view_person(persons));
create policy persons_insert on people.persons for insert to authenticated
  with check (core.can(family_id, 'people', 'create') and owner_id = auth.uid() and created_by = auth.uid()
              and deleted_at is null and (user_id is null or core.is_admin(family_id) or user_id = auth.uid()));
create policy persons_update on people.persons for update to authenticated
  using (deleted_at is null and people.can_edit_person(persons))
  with check (deleted_at is null and people.can_edit_person(persons));
-- Không có policy DELETE: không ai xóa cứng được từ giao diện (chỉ qua thùng rác).

-- Thông tin cá nhân: riêng tư theo mức hiển thị của CHÍNH bảng details.
create or replace function people.can_view_details(d people.person_details) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(d.family_id) and exists (select 1 from people.persons p where p.id = d.id and p.deleted_at is null and (
       p.owner_id = auth.uid() or p.user_id = auth.uid()
    or (d.visibility = 'family' and core.can(d.family_id, 'people', 'view'))
    or (d.visibility = 'admins' and core.is_admin(d.family_id))
    or core.is_shared('people.person_details', d.id, 'view')))
$$;
create or replace function people.can_edit_details(d people.person_details) returns boolean
language sql stable security definer set search_path = '' as $$
  select core.is_member(d.family_id) and exists (select 1 from people.persons p where p.id = d.id and p.deleted_at is null and (
       p.owner_id = auth.uid() or p.user_id = auth.uid()
    or (d.visibility = 'family' and core.can(d.family_id, 'people', 'edit'))
    or (d.visibility = 'admins' and core.is_admin(d.family_id))))
$$;

alter table people.person_details enable row level security;
create policy details_select on people.person_details for select to authenticated
  using (deleted_at is null and people.can_view_details(person_details));
create policy details_insert on people.person_details for insert to authenticated
  with check (created_by = auth.uid() and deleted_at is null and exists (
    select 1 from people.persons p where p.id = person_details.id and people.can_edit_person(p)));
create policy details_update on people.person_details for update to authenticated
  using (deleted_at is null and people.can_edit_details(person_details))
  with check (deleted_at is null and people.can_edit_details(person_details));

alter table people.relationships enable row level security;
create policy rel_select on people.relationships for select to authenticated using (
  deleted_at is null and core.is_member(family_id)
  and people.can_view_person(people.person_by_id(person_a)) and people.can_view_person(people.person_by_id(person_b)));
create policy rel_insert on people.relationships for insert to authenticated with check (
  created_by = auth.uid() and deleted_at is null and core.can(family_id, 'people', 'create')
  and people.can_view_person(people.person_by_id(person_a)) and people.can_view_person(people.person_by_id(person_b)));
create policy rel_update on people.relationships for update to authenticated
  using (deleted_at is null and core.can(family_id, 'people', 'edit'))
  with check (deleted_at is null and core.can(family_id, 'people', 'edit'));

alter table people.person_events enable row level security;
create policy events_select on people.person_events for select to authenticated using (
  deleted_at is null and people.can_view_person(people.person_by_id(person_id)));
create policy events_insert on people.person_events for insert to authenticated with check (
  created_by = auth.uid() and deleted_at is null and not auto_generated
  and people.can_edit_person(people.person_by_id(person_id)));
create policy events_update on people.person_events for update to authenticated
  using (deleted_at is null and not auto_generated and people.can_edit_person(people.person_by_id(person_id)))
  with check (deleted_at is null and not auto_generated and people.can_edit_person(people.person_by_id(person_id)));

alter table people.custom_fields enable row level security;
create policy cf_select on people.custom_fields for select to authenticated using (core.is_member(family_id));
create policy cf_insert on people.custom_fields for insert to authenticated with check (core.is_admin(family_id) and created_by = auth.uid());
create policy cf_update on people.custom_fields for update to authenticated using (core.is_admin(family_id)) with check (core.is_admin(family_id));

grant select, insert, update on people.persons, people.person_details, people.relationships,
  people.person_events, people.custom_fields to authenticated;
grant all on all tables in schema people to service_role;

-- ---------------------------------------------------------------------
-- 5. Xóa vào thùng rác (kéo theo quan hệ, sự kiện, thông tin chi tiết cùng một lô)
-- ---------------------------------------------------------------------
create or replace function people.trash(p_table text, p_ids uuid[], p_confirm text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v_batch uuid := gen_random_uuid(); v_n int := 0; v_family uuid; r record;
begin
  if p_table not in ('persons','relationships','person_events') then raise exception 'Bảng không hợp lệ' using errcode = '22023'; end if;
  if coalesce(array_length(p_ids, 1), 0) = 0 then raise exception 'Chưa chọn mục nào' using errcode = '22023'; end if;
  if array_length(p_ids, 1) > 20 and p_confirm is distinct from 'XOA HANG LOAT' then
    raise exception 'Xóa hơn 20 mục cần gõ "XOA HANG LOAT" để xác nhận' using errcode = '22023';
  end if;
  if p_table = 'persons' then
    for r in select * from people.persons where id = any(p_ids) and deleted_at is null loop
      if not (r.owner_id = auth.uid() or (r.visibility <> 'private' and core.can(r.family_id, 'people', 'delete'))
              or core.is_admin(r.family_id)) then
        raise exception 'Không có quyền xóa hồ sơ "%"', r.full_name using errcode = '42501';
      end if;
      if r.is_protected then raise exception 'Hồ sơ "%" đang được bảo vệ. Bỏ bảo vệ trước khi xóa.', r.full_name using errcode = '42501'; end if;
      if r.user_id is not null and r.user_id <> auth.uid() and exists (select 1 from core.memberships m
          where m.user_id = r.user_id and m.family_id = r.family_id and m.role_key = 'owner') then
        raise exception 'Không xóa hồ sơ của chủ hệ thống' using errcode = '42501';
      end if;
      v_family := r.family_id;
      update people.persons set deleted_at = now(), deleted_by = auth.uid(), delete_batch = v_batch where id = r.id;
      update people.person_details set deleted_at = now(), deleted_by = auth.uid(), delete_batch = v_batch where id = r.id and deleted_at is null;
      update people.relationships set deleted_at = now(), deleted_by = auth.uid(), delete_batch = v_batch
        where (person_a = r.id or person_b = r.id) and deleted_at is null;
      update people.person_events set deleted_at = now(), deleted_by = auth.uid(), delete_batch = v_batch
        where person_id = r.id and deleted_at is null;
      v_n := v_n + 1;
    end loop;
  else
    for r in execute format('select id, family_id, is_protected from people.%I where id = any($1) and deleted_at is null', p_table) using p_ids loop
      if not core.can(r.family_id, 'people', 'delete') then raise exception 'Không có quyền xóa' using errcode = '42501'; end if;
      if r.is_protected then raise exception 'Mục đang được bảo vệ' using errcode = '42501'; end if;
      v_family := r.family_id;
      execute format('update people.%I set deleted_at = now(), deleted_by = auth.uid(), delete_batch = $1 where id = $2', p_table)
        using v_batch, r.id;
      v_n := v_n + 1;
    end loop;
  end if;
  if v_n = 0 then raise exception 'Không có mục nào để xóa' using errcode = 'P0002'; end if;
  if v_n > 20 then
    perform core.notify_admins(v_family, 'bulk_delete', 'Có thao tác xóa hàng loạt',
      v_n || ' mục trong Hồ sơ thành viên vừa được chuyển vào thùng rác.', '/thung-rac');
  end if;
  return v_batch;
end $$;

-- Bật/tắt bảo vệ lâu dài (không bị tự dọn, không xóa được khi đang bật).
create or replace function people.set_protected(p_person uuid, p_on boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r people.persons;
begin
  select * into r from people.persons where id = p_person and deleted_at is null;
  if r.id is null or not (r.owner_id = auth.uid() or core.is_admin(r.family_id)) then
    raise exception 'Chỉ người tạo hoặc quản trị được đổi bảo vệ' using errcode = '42501';
  end if;
  perform set_config('people.allow_protect', 'on', true);
  update people.persons set is_protected = p_on where id = p_person;
  perform set_config('people.allow_protect', 'off', true);
end $$;

-- ---------------------------------------------------------------------
-- 6. Sự kiện sắp tới (sinh nhật, giỗ, kỷ niệm) — tính cả âm lịch
-- ---------------------------------------------------------------------
create or replace function people.upcoming_events(p_family uuid, p_days int default 30, p_today date default null)
returns table (event_id uuid, person_id uuid, person_name text, kind text, title text, next_date date,
               days_left int, is_lunar boolean, lunar_label text, occurrence int)
language plpgsql stable security invoker set search_path = '' as $$
declare v_today date := coalesce(p_today, (now() at time zone 'Asia/Ho_Chi_Minh')::date);
        e record; v_next date; v_ly int; v_occ int;
begin
  for e in select ev.*, p.full_name, p.nickname from people.person_events ev join people.persons p on p.id = ev.person_id
           where ev.family_id = p_family loop   -- RLS của người gọi áp dụng cho cả hai bảng
    if e.is_lunar then
      v_ly := (people.solar_to_lunar(v_today)).lunar_year;
      v_next := people.lunar_anniversary(e.lunar_day, e.lunar_month, v_ly);
      if v_next < v_today then v_next := people.lunar_anniversary(e.lunar_day, e.lunar_month, v_ly + 1); v_ly := v_ly + 1; end if;
      v_occ := case when e.origin_year is null then null else v_ly - e.origin_year end;
    else
      v_next := make_date(extract(year from v_today)::int, extract(month from e.solar_date)::int,
                          least(extract(day from e.solar_date)::int,
                                extract(day from (make_date(extract(year from v_today)::int, extract(month from e.solar_date)::int, 1)
                                                  + interval '1 month - 1 day'))::int));
      if v_next < v_today then
        v_next := make_date(extract(year from v_today)::int + 1, extract(month from e.solar_date)::int,
                            least(extract(day from e.solar_date)::int,
                                  extract(day from (make_date(extract(year from v_today)::int + 1, extract(month from e.solar_date)::int, 1)
                                                    + interval '1 month - 1 day'))::int));
      end if;
      v_occ := extract(year from v_next)::int - coalesce(e.origin_year, extract(year from e.solar_date)::int);
    end if;
    if v_next - v_today <= p_days then
      event_id := e.id; person_id := e.person_id; person_name := coalesce(e.nickname, e.full_name); kind := e.kind;
      title := e.title; next_date := v_next; days_left := v_next - v_today; is_lunar := e.is_lunar;
      lunar_label := case when e.is_lunar then e.lunar_day || '/' || e.lunar_month || ' âm lịch' end;
      occurrence := v_occ;
      return next;
    end if;
  end loop;
end $$;

grant execute on all functions in schema people to authenticated, service_role;
