-- KIỂM THỬ GIAI ĐOẠN 6: tìm kiếm, phân quyền chỉnh tay, tình trạng hệ thống
select id as fam from core.families limit 1 \gset
select test.ok(core.fold('Phở Bò ĐẶC BIỆT') = 'pho bo dac biet', 'bỏ dấu tiếng Việt để tìm kiếm');

-- ---------- Tìm kiếm theo quyền ----------
select test.act_as('bob', 'aal1'); set role authenticated;
select test.ok(exists (select 1 from core.search(:'fam', 'pho bo') where module = 'finance'), 'gõ không dấu vẫn tìm ra "phở bò"');
select test.ok(exists (select 1 from core.search(:'fam', 'chao bi do') where module = 'notebook'), 'tìm trong công thức');
select test.ok(exists (select 1 from core.search(:'fam', 'cccd') where module = 'documents'), 'chủ giấy tờ tìm thấy giấy tờ của mình');
select test.ok(not exists (select 1 from core.search(:'fam', '0791')), 'không tìm được theo số giấy tờ (đã mã hóa)');
select test.ok(not exists (select 1 from core.search(:'fam', 'x')), 'từ khóa quá ngắn không tìm');
select test.act_as('chu', 'aal2');
select test.ok(not exists (select 1 from core.search(:'fam', 'cccd') where module = 'documents'), 'quản trị không tìm ra giấy tờ riêng tư của người khác');
select test.act_as('be', 'aal1');
select test.ok(not exists (select 1 from core.search(:'fam', 'pho') where module in ('finance','health','documents')), 'trẻ em không tìm ra tài chính, sức khỏe, giấy tờ');
select test.ok(exists (select 1 from core.search(:'fam', 'tuoi cay') where module = 'tasks'), 'trẻ em tìm được việc nhà');

-- ---------- Phân quyền chỉnh tay ----------
select test.act_as('alice', 'aal2');
select test.throws(format($$select core.set_role_permission(%L, 'child', 'finance', 'view', true)$$, :'fam'), '42501', 'quản trị viên không đổi phân quyền được');
select test.act_as('chu', 'aal1');
select test.throws(format($$select core.set_role_permission(%L, 'child', 'finance', 'view', true)$$, :'fam'), '42501', 'chủ hệ thống chưa 2 lớp: không đổi được');
select test.act_as('chu', 'aal2');
select test.throws(format($$select core.set_role_permission(%L, 'child', 'assistant', 'view', true)$$, :'fam'), '42501', 'không cấp Trợ lý AI cho trẻ em');
select test.throws(format($$select core.set_role_permission(%L, 'guest', 'album', 'delete', true)$$, :'fam'), '42501', 'không cấp quyền xóa cho khách');
select test.throws(format($$select core.set_role_permission(%L, 'admin', 'album', 'view', false)$$, :'fam'), '22023', 'không đổi quyền vai trò quản trị');
select core.set_role_permission(:'fam', 'guest', 'album', 'view', true);
select test.ok(exists (select 1 from core.permission_matrix(:'fam') where role_key = 'guest' and module_key = 'album' and 'view' = any(actions)), 'chủ hệ thống cấp cho khách xem album');
select test.ok(exists (select 1 from core.activity_log where action = 'grant' and detail ->> 'module' = 'album'), 'thay đổi phân quyền ghi nhật ký');
select test.ok(exists (select 1 from core.notifications where title = 'Phân quyền đã thay đổi'), 'báo cho quản trị khi đổi phân quyền');
select test.act_as('khach', 'aal1');
select test.ok(exists (select 1 from album.albums), 'khách xem được album sau khi được cấp');
select test.act_as('chu', 'aal2');
select core.set_role_permission(:'fam', 'guest', 'album', 'view', false);
select test.act_as('khach', 'aal1');
select test.ok(not exists (select 1 from album.albums), 'bỏ quyền: khách không thấy nữa');

-- ---------- Tình trạng hệ thống ----------
select test.act_as('bob', 'aal1');
select test.throws(format($$select core.system_health(%L)$$, :'fam'), '42501', 'chỉ quản trị xem tình trạng hệ thống');
select test.act_as('chu', 'aal2');
select core.system_health(:'fam') as h \gset
select test.ok((:'h'::jsonb ->> 'column_key')::boolean, 'nhận biết đã có khóa mã hóa cột');
select test.ok((:'h'::jsonb ->> 'db_bytes')::bigint > 0 and (:'h'::jsonb ->> 'modules_enabled')::int = 18, 'đủ 18 module đã bật, đo dung lượng database');
reset role;
