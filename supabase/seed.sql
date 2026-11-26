-- =====================================================================
-- DỮ LIỆU MẪU — CHỈ DÙNG KHI CHẠY THỬ TRÊN MÁY (`supabase start` / `supabase db reset`).
-- KHÔNG chạy trên dự án thật. Mật khẩu ở đây là công khai.
-- Tài khoản thử (mật khẩu chung: NhaMinh2026):
--   chu@nhaminh.test   — Chủ hệ thống (cần bật 2 lớp ở lần đăng nhập đầu)
--   bo@nhaminh.test    — Người lớn
--   be@nhaminh.test    — Con
-- =====================================================================
insert into core.installation (owner_email) values ('chu@nhaminh.test') on conflict do nothing;

insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change)
select '00000000-0000-0000-0000-000000000000', id, 'authenticated', 'authenticated', email,
       extensions.crypt('NhaMinh2026', extensions.gen_salt('bf')), now(), now(), now(),
       '{"provider":"email","providers":["email"]}', '{}', '', '', '', ''
from (values ('11111111-1111-1111-1111-111111111111'::uuid, 'chu@nhaminh.test'),
             ('22222222-2222-2222-2222-222222222222'::uuid, 'bo@nhaminh.test'),
             ('33333333-3333-3333-3333-333333333333'::uuid, 'be@nhaminh.test')) v(id, email)
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
select gen_random_uuid(), id, id::text, jsonb_build_object('sub', id::text, 'email', email), 'email', now(), now(), now()
from auth.users where email like '%@nhaminh.test'
on conflict do nothing;

do $$
declare v_fam uuid;
begin
  insert into core.families (name) values ('Nhà Mình (dữ liệu mẫu)') returning id into v_fam;
  insert into core.memberships (family_id, user_id, role_key, status, display_name, accepted_at) values
    (v_fam, '11111111-1111-1111-1111-111111111111', 'owner', 'active', 'Mẹ', now()),
    (v_fam, '22222222-2222-2222-2222-222222222222', 'adult', 'active', 'Bố', now()),
    (v_fam, '33333333-3333-3333-3333-333333333333', 'child', 'active', 'Bé', now());
  perform set_config('request.jwt.claims', '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated","aal":"aal2"}', true);
  insert into people.persons (family_id, owner_id, created_by, user_id, full_name, nickname, birth_date, relation_label, side, gender) values
    (v_fam, '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Nguyễn Thị Mẫu', 'Mẹ', '1999-03-12', 'Mẹ', 'nha_minh', 'nu'),
    (v_fam, '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222', 'Trần Văn Mẫu', 'Bố', '1996-11-30', 'Bố', 'nha_minh', 'nam'),
    (v_fam, '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', null, 'Trần Minh Bé', 'Bé Bin', '2026-02-10', 'Con trai', 'nha_minh', 'nam');
  insert into people.persons (family_id, owner_id, created_by, full_name, birth_date, birth_date_lunar, relation_label, side, is_deceased, death_date)
  values (v_fam, '11111111-1111-1111-1111-111111111111', '11111111-1111-1111-1111-111111111111', 'Lê Thị Bà', '1938-05-01', true, 'Bà ngoại', 'ngoai', true, '2019-04-16');
  insert into people.person_events (family_id, person_id, kind, title, is_lunar, lunar_day, lunar_month, origin_year, created_by)
  select v_fam, id, 'death_anniversary', 'Giỗ bà ngoại', true, 12, 10, 2019, '11111111-1111-1111-1111-111111111111'
  from people.persons where full_name = 'Lê Thị Bà';
end $$;
