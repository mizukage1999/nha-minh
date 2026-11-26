-- =====================================================================
-- Migration 0007 · Notification Hub: kênh thông báo đẩy (Web Push) cho website đã ghim ra màn hình
-- Gửi bằng Edge Function send-push, được pg_cron gọi mỗi 5 phút. Có lịch sử gửi, gửi lại, chống trùng.
-- =====================================================================

-- Mỗi trình duyệt / thiết bị đã bật thông báo = một subscription
create table core.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique check (endpoint ~ '^https://'),
  p256dh text not null,
  auth_key text not null,
  device_label text not null default '',
  created_at timestamptz not null default now(),
  last_success_at timestamptz,
  failures integer not null default 0
);
alter table core.push_subscriptions enable row level security;
create policy push_sub_read on core.push_subscriptions for select to authenticated using (user_id = auth.uid());
grant select on core.push_subscriptions to authenticated;

-- Tùy chọn của từng người: bật/tắt đẩy, giờ yên lặng, loại thông báo muốn nhận
create table core.notification_prefs (
  user_id uuid primary key references auth.users(id) on delete cascade,
  push_enabled boolean not null default true,
  quiet_start time default '22:00',
  quiet_end time default '06:30',
  muted_kinds text[] not null default '{}',
  updated_at timestamptz not null default now()
);
alter table core.notification_prefs enable row level security;
create policy prefs_read on core.notification_prefs for select to authenticated using (user_id = auth.uid());
grant select on core.notification_prefs to authenticated;

-- Lịch sử gửi theo kênh
create table core.notification_deliveries (
  id bigint generated always as identity primary key,
  notification_id uuid not null references core.notifications(id) on delete cascade,
  subscription_id uuid references core.push_subscriptions(id) on delete set null,
  channel text not null default 'push' check (channel in ('push','email','telegram','zalo')),
  status text not null check (status in ('sent','failed','skipped')),
  detail text,
  attempted_at timestamptz not null default now()
);
create index on core.notification_deliveries (notification_id);
alter table core.notification_deliveries enable row level security;
create policy deliveries_read on core.notification_deliveries for select to authenticated
  using (exists (select 1 from core.notifications n where n.id = notification_id));   -- RLS của notifications: chỉ của mình
grant select on core.notification_deliveries to authenticated;

alter table core.notifications add column push_state text not null default 'pending'
  check (push_state in ('pending','done','skipped'));
alter table core.notifications add column push_attempts integer not null default 0;
create index on core.notifications (created_at) where push_state = 'pending';

create or replace function core.save_push_subscription(p_endpoint text, p_p256dh text, p_auth text, p_label text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  insert into core.push_subscriptions (user_id, endpoint, p256dh, auth_key, device_label)
  values (auth.uid(), p_endpoint, p_p256dh, p_auth, left(coalesce(p_label, ''), 120))
  on conflict (endpoint) do update set user_id = auth.uid(), p256dh = excluded.p256dh, auth_key = excluded.auth_key,
    device_label = excluded.device_label, failures = 0;
end $$;

create or replace function core.remove_push_subscription(p_endpoint text) returns void
language sql security definer set search_path = '' as $$
  delete from core.push_subscriptions where endpoint = p_endpoint and user_id = auth.uid()
$$;

create or replace function core.set_notification_prefs(p_push boolean, p_quiet_start time, p_quiet_end time, p_muted text[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null then raise exception 'Chưa đăng nhập' using errcode = '42501'; end if;
  insert into core.notification_prefs (user_id, push_enabled, quiet_start, quiet_end, muted_kinds, updated_at)
  values (auth.uid(), p_push, p_quiet_start, p_quiet_end, coalesce(p_muted, '{}'), now())
  on conflict (user_id) do update set push_enabled = excluded.push_enabled, quiet_start = excluded.quiet_start,
    quiet_end = excluded.quiet_end, muted_kinds = excluded.muted_kinds, updated_at = now();
end $$;

-- Giờ yên lặng (giờ Việt Nam). Khoảng có thể vắt qua nửa đêm (22:00 → 06:30).
create or replace function core.in_quiet_hours(p_start time, p_end time, p_at timestamptz default now()) returns boolean
language sql stable as $$
  select case when p_start is null or p_end is null then false
              when p_start <= p_end then (p_at at time zone 'Asia/Ho_Chi_Minh')::time between p_start and p_end
              else (p_at at time zone 'Asia/Ho_Chi_Minh')::time >= p_start or (p_at at time zone 'Asia/Ho_Chi_Minh')::time < p_end end
$$;

-- Lấy lô thông báo cần đẩy (Edge Function gọi bằng service_role). Bỏ qua: quá 2 ngày, đã thử 3 lần,
-- người dùng tắt đẩy / tắt loại đó (→ skipped); đang giờ yên lặng (→ để lần sau).
create or replace function core.claim_push_batch(p_limit int default 100)
returns table (notification_id uuid, user_id uuid, title text, body text, link text, kind text)
language plpgsql security definer set search_path = '' as $$
begin
  update core.notifications n set push_state = 'skipped'
  where n.push_state = 'pending' and (n.created_at < now() - interval '2 days' or n.push_attempts >= 3
    or not exists (select 1 from core.push_subscriptions s where s.user_id = n.user_id)
    or exists (select 1 from core.notification_prefs p where p.user_id = n.user_id and (not p.push_enabled or n.kind = any(p.muted_kinds))));
  return query
  with batch as (
    select n.id from core.notifications n
    left join core.notification_prefs p on p.user_id = n.user_id
    where n.push_state = 'pending' and not core.in_quiet_hours(coalesce(p.quiet_start, '22:00'), coalesce(p.quiet_end, '06:30'))
    order by n.created_at limit p_limit
    for update of n skip locked)
  update core.notifications n set push_attempts = n.push_attempts + 1 from batch where n.id = batch.id
  returning n.id, n.user_id, n.title, n.body, n.link, n.kind;
end $$;

-- Ghi kết quả gửi cho từng subscription. Hết hạn (404/410) → xóa subscription.
create or replace function core.record_push_result(p_notification uuid, p_subscription uuid, p_ok boolean, p_detail text, p_gone boolean)
returns void language plpgsql security definer set search_path = '' as $$
begin
  insert into core.notification_deliveries (notification_id, subscription_id, channel, status, detail)
  values (p_notification, case when p_gone then null else p_subscription end, 'push', case when p_ok then 'sent' else 'failed' end, left(p_detail, 300));
  if p_gone then delete from core.push_subscriptions where id = p_subscription;
  elsif p_ok then update core.push_subscriptions set last_success_at = now(), failures = 0 where id = p_subscription;
  else update core.push_subscriptions set failures = failures + 1 where id = p_subscription; end if;
end $$;

-- Đánh dấu một thông báo đã đẩy xong (ít nhất một thiết bị nhận). Thất bại hết thì để 'pending' — lần sau thử lại.
create or replace function core.finish_push(p_notification uuid, p_any_ok boolean) returns void
language sql security definer set search_path = '' as $$
  update core.notifications set push_state = case when p_any_ok then 'done' else push_state end where id = p_notification
$$;

revoke execute on function core.claim_push_batch(int), core.record_push_result(uuid, uuid, boolean, text, boolean),
  core.finish_push(uuid, boolean) from public, anon, authenticated;
grant execute on function core.save_push_subscription(text, text, text, text), core.remove_push_subscription(text),
  core.set_notification_prefs(boolean, time, time, text[]), core.in_quiet_hours(time, time, timestamptz) to authenticated;
grant all on core.push_subscriptions, core.notification_prefs, core.notification_deliveries to service_role;
grant execute on all functions in schema core to service_role;

-- Lịch gọi Edge Function mỗi 5 phút (chỉ khi có pg_net + Vault và đã khai báo bí mật — xem docs/SETUP.md bước 11)
do $$ begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') and exists (select 1 from pg_available_extensions where name = 'pg_net') then
    create extension if not exists pg_net;
    perform cron.schedule('nha-minh-send-push', '*/5 * * * *', $job$
      select net.http_post(
        url := (select decrypted_secret from vault.decrypted_secrets where name = 'send_push_url'),
        headers := jsonb_build_object('Content-Type', 'application/json',
                   'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'cron_secret')),
        body := '{}'::jsonb)
      where exists (select 1 from vault.decrypted_secrets where name = 'send_push_url')
        and exists (select 1 from core.notifications where push_state = 'pending')
    $job$);
  end if;
end $$;
