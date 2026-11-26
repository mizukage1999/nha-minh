-- =====================================================================
-- Migration 0004 · Kho file (Supabase Storage) + việc định kỳ (dọn thùng rác, nhắc sự kiện)
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Bucket riêng tư. Tải lên chỉ được khi đã "xin chỗ" qua core.request_upload.
-- ---------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('family-files', 'family-files', false, 52428800,
        array['image/jpeg','image/png','image/webp','image/heic','image/heif','application/pdf'])
on conflict (id) do nothing;

create policy "nha-minh: upload reserved path" on storage.objects for insert to authenticated
  with check (bucket_id = 'family-files' and exists (
    select 1 from core.files f where f.object_path = name and f.created_by = auth.uid() and f.status = 'pending'));

create policy "nha-minh: read permitted files" on storage.objects for select to authenticated
  using (bucket_id = 'family-files' and exists (
    select 1 from core.files f where f.object_path = name));   -- RLS của core.files quyết định

-- Không có policy UPDATE/DELETE cho người dùng: file chỉ bị xóa thật khi dọn thùng rác quá hạn.

-- ---------------------------------------------------------------------
-- 2. Dọn dữ liệu quá hạn (thùng rác, phiên bản cũ, nhật ký > thời hạn). Bỏ qua mục được bảo vệ.
--    Trả về danh sách object_path của file đã xóa khỏi database để job xóa trong Storage.
-- ---------------------------------------------------------------------
create table core.storage_purge_queue (
  object_path text primary key,
  bucket text not null,
  queued_at timestamptz not null default now()
);
alter table core.storage_purge_queue enable row level security;

create or replace function core.purge_expired() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_t record; v_n int; v_result jsonb := '{}'::jsonb; v_days int;
begin
  for v_t in select t.table_name, r.trash_days from core.trash_tables t join core.retention_policies r using (data_kind)
             order by t.table_name desc loop
    if v_t.table_name = 'core.files' then
      insert into core.storage_purge_queue (object_path, bucket)
      select object_path, bucket from core.files
      where deleted_at < now() - make_interval(days => v_t.trash_days) and not is_protected
      on conflict do nothing;
    end if;
    execute format('delete from %s where deleted_at < now() - make_interval(days => $1) and not is_protected', v_t.table_name)
      using v_t.trash_days;
    get diagnostics v_n = row_count;
    v_result := v_result || jsonb_build_object(v_t.table_name, v_n);
  end loop;
  select trash_days into v_days from core.retention_policies where data_kind = 'version';
  delete from core.record_versions where changed_at < now() - make_interval(days => v_days);
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('versions', v_n);
  -- Tệp "pending" bỏ dở quá 1 ngày: xóa bản ghi giữ chỗ.
  insert into core.storage_purge_queue (object_path, bucket)
    select object_path, bucket from core.files where status = 'pending' and created_at < now() - interval '1 day'
    on conflict do nothing;
  delete from core.files where status = 'pending' and created_at < now() - interval '1 day';
  select trash_days into v_days from core.retention_policies where data_kind = 'activity';
  perform set_config('core.allow_log_purge', 'on', true);
  delete from core.activity_log where created_at < now() - make_interval(days => v_days);
  get diagnostics v_n = row_count; v_result := v_result || jsonb_build_object('activity', v_n);
  perform set_config('core.allow_log_purge', 'off', true);
  insert into core.activity_log (family_id, actor, action, module, detail) values (null, null, 'purge_expired', 'core', v_result);
  return v_result;
end $$;
revoke execute on function core.purge_expired() from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 3. Nhắc sinh nhật / giỗ / kỷ niệm bằng thông báo trong ứng dụng (chạy mỗi sáng)
-- ---------------------------------------------------------------------
create or replace function people.queue_event_reminders(p_today date default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare v_today date := coalesce(p_today, (now() at time zone 'Asia/Ho_Chi_Minh')::date);
        f record; m record; e record; v_n int := 0;
begin
  for f in select id from core.families loop
    for m in select user_id from core.memberships where family_id = f.id and status = 'active' loop
      -- Tính theo quyền của TỪNG thành viên: chỉ nhắc sự kiện người đó được xem.
      perform set_config('request.jwt.claims', jsonb_build_object('sub', m.user_id, 'role', 'authenticated')::text, true);
      for e in select u.*, ev.remind_days_before from people.upcoming_events(f.id, 60, v_today) u
               join people.person_events ev on ev.id = u.event_id
               where people.can_view_person(people.person_by_id(u.person_id)) loop
        if e.days_left in (0, e.remind_days_before) then
          perform core.notify(m.user_id, f.id, 'event_reminder',
            case when e.days_left = 0 then 'Hôm nay: ' else 'Còn ' || e.days_left || ' ngày: ' end || e.title,
            to_char(e.next_date, 'DD/MM/YYYY') || coalesce(' (' || e.lunar_label || ')', '') ||
              case when e.kind = 'birthday' and e.occurrence > 0 then ' · tròn ' || e.occurrence || ' tuổi' else '' end,
            '/thanh-vien/' || e.person_id, 'event:' || e.event_id || ':' || e.next_date || ':' || e.days_left);
          v_n := v_n + 1;
        end if;
      end loop;
    end loop;
  end loop;
  perform set_config('request.jwt.claims', '', true);
  return v_n;
end $$;
revoke execute on function people.queue_event_reminders(date) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- 4. Lên lịch bằng pg_cron nếu có (Supabase có sẵn trên mọi gói; môi trường thử thì bỏ qua)
-- ---------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('nha-minh-purge-expired', '15 19 * * *', 'select core.purge_expired()');           -- 02:15 giờ VN
    perform cron.schedule('nha-minh-event-reminders', '0 0 * * *', 'select people.queue_event_reminders()'); -- 07:00 giờ VN
  else
    raise notice 'pg_cron không có ở môi trường này — bỏ qua lên lịch (bình thường khi chạy kiểm thử).';
  end if;
end $$;
