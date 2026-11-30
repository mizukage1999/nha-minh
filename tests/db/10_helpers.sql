-- Công cụ kiểm thử: đóng vai người dùng, khẳng định kết quả, khẳng định lỗi.
create schema if not exists test;
grant usage on schema test to authenticated;

create table test.users (name text primary key, id uuid not null);
grant select on test.users to authenticated;

create or replace function test.uid(p_name text) returns uuid language sql stable as $$
  select id from test.users where name = p_name $$;

-- Đóng vai: đặt claims giống JWT Supabase. Sau đó chạy "set role authenticated".
-- Phiên bình thường: đăng nhập cách đây 1 giờ (amr giống JWT Supabase).
create or replace function test.act_as(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', test.uid(p_name), 'role', 'authenticated', 'aal', p_aal,
      'amr', jsonb_build_array(jsonb_build_object('method', 'password', 'timestamp', extract(epoch from now())::bigint - 3600)))::text, false) $$;
-- Vừa xác thực lại (nhập mật khẩu / mã 2 lớp ngay bây giờ).
create or replace function test.reauth(p_name text, p_aal text default 'aal1') returns void language sql as $$
  select set_config('request.jwt.claims',
    jsonb_build_object('sub', test.uid(p_name), 'role', 'authenticated', 'aal', p_aal,
      'amr', jsonb_build_array(jsonb_build_object('method', case when p_aal = 'aal2' then 'totp' else 'password' end, 'timestamp', extract(epoch from now())::bigint)))::text, false) $$;

create or replace function test.ok(p_cond boolean, p_msg text) returns void language plpgsql as $$
begin
  if p_cond is distinct from true then raise exception 'KIỂM THỬ HỎNG: %', p_msg; end if;
  raise notice 'đạt: %', p_msg;
end $$;

-- Khẳng định câu lệnh bị lỗi với mã lỗi mong đợi (hoặc bất kỳ lỗi nào nếu p_code null).
create or replace function test.throws(p_sql text, p_code text, p_msg text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if p_code is null or sqlstate = p_code then raise notice 'đạt (bị chặn đúng): %', p_msg; return; end if;
    raise exception 'KIỂM THỬ HỎNG: % — lỗi % thay vì %: %', p_msg, sqlstate, p_code, sqlerrm;
  end;
  raise exception 'KIỂM THỬ HỎNG: % — câu lệnh lẽ ra phải bị chặn', p_msg;
end $$;
grant execute on all functions in schema test to authenticated;

-- Người dùng mẫu (chỉ trong cơ sở dữ liệu kiểm thử)
insert into auth.users (email) values
  ('chu@nhaminh.test'), ('alice@nhaminh.test'), ('bob@nhaminh.test'), ('be@nhaminh.test'),
  ('khach@nhaminh.test'), ('nguoila@nhaminh.test');
insert into test.users select split_part(email, '@', 1), id from auth.users where email like '%@nhaminh.test';
-- chu = chủ hệ thống, alice = người lớn → quản trị, bob = người lớn, be = con, khach = khách, nguoila = người ngoài
