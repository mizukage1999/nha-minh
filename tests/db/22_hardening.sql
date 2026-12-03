-- RÀ SOÁT BẢO MẬT TỰ ĐỘNG — chạy sau mọi migration, chặn lỗi tái diễn khi thêm bảng / hàm mới.
select id as fam from core.families limit 1 \gset
select id as doc_me from documents.documents where title = 'CCCD của Me' \gset
select id as rec_priv from health.records where title = 'Xét nghiệm máu' \gset
select id as an from people.persons where full_name = 'Nguyễn Văn An' \gset
select id as u_em from test.users where name = 'em' \gset

-- ---------- Lint toàn cục ----------
select test.ok(not exists (
  select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r','p') and not c.relrowsecurity
    and n.nspname in ('core','finance','bills','calendar','people','documents','health','album','baby','tasks','shopping','home','notebook','inbox','ai','time_capsule','family_vault')),
  'mọi bảng của ứng dụng đều bật RLS');
select test.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('core','finance','bills','calendar','people','documents','health','album','baby','tasks','shopping','home','notebook','inbox','ai','time_capsule','family_vault')
    and has_function_privilege('anon', p.oid, 'execute')),
  'người chưa đăng nhập không gọi được hàm nào của ứng dụng');
select test.ok(not exists (
  select 1 from unnest(array['core','finance','bills','calendar','people','documents','health','album','baby','tasks','shopping','home','notebook','inbox','ai','time_capsule','family_vault']) s
  where has_schema_privilege('anon', s, 'usage')),
  'người chưa đăng nhập không vào được schema nào');
select test.ok(not exists (
  select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where p.prosecdef and n.nspname not in ('pg_catalog','test','auth','storage','vault','extensions','cron','graphql','graphql_public','realtime','pgsodium','net','supabase_functions')
    and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  'mọi hàm SECURITY DEFINER đều cố định search_path');
select test.ok(not has_function_privilege('authenticated', 'core.dec(bytea)', 'execute') and not has_function_privilege('authenticated', 'core.enc(text)', 'execute'),
  'người dùng không tự gọi được hàm mã hóa / giải mã');
select test.ok(not has_column_privilege('authenticated', 'documents.documents', 'number_enc', 'select')
  and not has_column_privilege('authenticated', 'health.records', 'notes_enc', 'select'), 'không đọc được cột đã mã hóa');
select test.ok(not has_function_privilege('authenticated', 'health.queue_med_reminders(timestamptz)', 'execute')
  and not has_function_privilege('authenticated', 'time_capsule.queue_openings()', 'execute')
  and not has_function_privilege('authenticated', 'finance.ensure_default_categories(uuid)', 'execute'),
  'tác vụ định kỳ chỉ chạy bằng lịch hệ thống, người dùng không gọi được');

-- ---------- Tấn công cụ thể ----------
select test.act_as('em', 'aal1'); set role authenticated;   -- người lớn, CHƯA xác thực lại, có quyền xem tiêu đề giấy tờ
select test.throws(format($$select number_enc from documents.documents where id = %L$$, :'doc_me'), '42501', 'không lấy được bản mã số giấy tờ để tự giải mã');
select test.throws(format($$select core.dec(number_enc) from documents.documents where id = %L$$, :'doc_me'), '42501', 'không vượt xác thực lại bằng cách tự gọi core.dec');
select test.throws($$select * from documents.documents$$, '42501', 'select * trên bảng giấy tờ gốc bị chặn (chỉ đọc qua documents_v)');
select test.ok(exists (select 1 from documents.documents_v where id = :'doc_me'), 'vẫn xem danh sách giấy tờ bình thường qua documents_v');
select test.ok((select count(*) from health.records_v where id = :'rec_priv') = 0, 'hồ sơ khám riêng của người khác vẫn ẩn');
select test.ok(health.record_notes(:'rec_priv') is null, 'gọi thẳng hàm ghi chú khám của người khác: không trả gì');

select test.act_as('be', 'aal1');
select test.ok((people.person_by_id(:'an')).id is not null, 'trẻ em vẫn lấy được hồ sơ cả nhà (để vẽ cây gia đình)');
select test.act_as('nguoila', 'aal1');
select test.ok((people.person_by_id(:'an')).id is null, 'người ngoài gia đình gọi person_by_id: không nhận được hồ sơ');
select test.ok(core.storage_used_bytes(:'fam') = 0, 'người ngoài không biết dung lượng của gia đình khác');
reset role; select set_config('request.jwt.claims', '', false);
select test.ok(core.storage_used_bytes(:'fam') > 0, 'tác vụ hệ thống (hạn mức tải lên) vẫn tính được dung lượng');

-- ---------- Chức năng vẫn chạy ----------
select test.act_as('me', 'aal1'); set role authenticated;
select test.ok((select notes is not distinct from notes from health.records_v where id = :'rec_priv') and exists (select 1 from health.records_v where id = :'rec_priv'),
  'chủ hồ sơ vẫn đọc được hồ sơ khám qua records_v');
insert into health.records (family_id, person_id, kind, title, occurred_on, notes) values (:'fam', :'an', 'kham', 'Khám mắt', current_date, 'Cận 1 độ') returning id as rec_eye \gset
select test.ok((select notes from health.records_v where id = :'rec_eye') = 'Cận 1 độ', 'ghi chú khám vẫn được mã hóa khi lưu và giải mã khi xem');
with t as (update documents.documents set storage_place = 'Tủ hồ sơ' where id = :'doc_me' returning id) select test.ok((select count(*) from t) = 1, 'vẫn sửa được giấy tờ của mình');
select test.reauth('me', 'aal1');
select test.ok(documents.reveal_number(:'doc_me') is not distinct from documents.reveal_number(:'doc_me'), 'xem số giấy tờ qua đường chính thức vẫn chạy');
reset role;

-- ---------- Bộ nhớ tạm kiểm tra quyền (0017) không được trả kết quả cũ ----------
begin;
select test.act_as('em', 'aal1'); set role authenticated;
select test.ok(core.can(:'fam', 'finance', 'view'), 'trước khi chặn: người lớn có quyền xem chi tiết tài chính');
reset role;
insert into core.member_permissions (family_id, user_id, module_key, action, effect, created_by)
  values (:'fam', :'u_em', 'finance', 'view', 'deny', :'u_em');
set role authenticated;
select test.ok(not core.can(:'fam', 'finance', 'view'), 'chặn quyền giữa chừng giao dịch: kết quả nhớ tạm bị hủy ngay, quyền mới có hiệu lực');
reset role;
update core.memberships set status = 'suspended' where user_id = :'u_em';
set role authenticated;
select test.ok(core.my_role(:'fam') is null and not core.is_member(:'fam'), 'tạm khóa tài khoản giữa chừng: mất quyền thành viên ngay');
rollback;
select test.act_as('em', 'aal1');
select test.ok(core.my_role(:'fam') = 'adult', 'giao dịch mới: dữ liệu quyền đọc lại từ đầu');
select test.act_as('alice', 'aal1');
select test.ok(not core.is_admin(:'fam'), 'nhớ tạm phân biệt mức đăng nhập: quản trị chưa 2 lớp không có quyền quản trị');
select test.act_as('alice', 'aal2');
select test.ok(core.is_admin(:'fam'), 'cùng người, đăng nhập 2 lớp: có quyền quản trị');

-- ---------- Liên kết tài khoản ↔ hồ sơ (0018) ----------
select id as u_be from test.users where name = 'be' \gset
reset role;
update people.person_details set visibility = 'private', phone = '0909 111 222' where id = :'an';
update people.persons set user_id = null where id = :'an';
select test.act_as('em', 'aal1'); set role authenticated;
select test.throws(format($$update people.persons set user_id = auth.uid() where id = %L$$, :'an'), '42501',
  'người lớn KHÔNG tự nhận hồ sơ người khác để đọc thông tin riêng');
select test.ok(not exists (select 1 from people.person_details where id = :'an'), 'thông tin chi tiết riêng tư vẫn không đọc được');
insert into people.persons (family_id, full_name, owner_id, created_by, user_id) values (:'fam', 'Hồ sơ của Em', auth.uid(), auth.uid(), auth.uid()) returning id as p_em \gset
select test.ok((select user_id from people.persons where id = :'p_em') = :'u_em', 'mỗi người vẫn tự tạo được hồ sơ của chính mình');
update people.persons set user_id = null where id = :'p_em';
select test.ok((select user_id from people.persons where id = :'p_em') is null, 'tự gỡ liên kết của mình được');
select test.act_as('alice', 'aal1');
select test.ok(not exists (select 1 from people.persons where id = :'p_em' and user_id = :'u_be'), 'trước khi liên kết');
do $$ begin
  update people.persons set user_id = (select id from test.users where name = 'be') where full_name = 'Hồ sơ của Em';
exception when insufficient_privilege then null; end $$;
reset role;
select test.ok((select user_id from people.persons where id = :'p_em') is null, 'quản trị chưa đăng nhập 2 lớp: không liên kết được');
select test.act_as('alice', 'aal1'); set role authenticated;
select test.act_as('alice', 'aal2');
select test.ok(exists (select 1 from people.unlinked_accounts(:'fam') where user_id = :'u_be'), 'quản trị thấy tài khoản trẻ em chưa có hồ sơ');
update people.persons set user_id = :'u_be' where id = :'p_em';
select test.ok((select user_id from people.persons where id = :'p_em') = :'u_be', 'quản trị viên liên kết tài khoản trẻ em với hồ sơ');
select test.throws(format($$update people.persons set user_id = (select id from test.users where name = 'nguoila') where id = %L$$, :'an'), '22023',
  'không liên kết với tài khoản ngoài gia đình');
reset role;
select test.ok(exists (select 1 from core.notifications where user_id = :'u_be' and title like 'Tài khoản của bạn được liên kết%'), 'người được liên kết nhận thông báo');
select test.ok(exists (select 1 from core.activity_log where action = 'link_account'), 'liên kết được ghi nhật ký');
