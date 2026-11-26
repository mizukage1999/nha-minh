-- KIỂM THỬ: khởi tạo chủ hệ thống, lời mời, vai trò, bàn giao, khôi phục
\set QUIET on
insert into core.installation (owner_email) values ('chu@nhaminh.test');

-- Người ngoài không thể chiếm quyền khởi tạo
select test.act_as('nguoila'); set role authenticated;
select test.throws($$select core.bootstrap_owner('Nhà giả', 'Kẻ lạ')$$, '42501', 'người ngoài không khởi tạo được hệ thống');
select test.ok((core.whoami() ->> 'can_bootstrap')::boolean = false, 'người ngoài không thấy quyền khởi tạo');

-- Chủ hệ thống khởi tạo
select test.act_as('chu');
select test.ok((core.whoami() ->> 'can_bootstrap')::boolean, 'chủ hệ thống thấy quyền khởi tạo');
select core.bootstrap_owner('Nhà Mình', 'Mẹ') as fam \gset
select test.throws($$select core.bootstrap_owner('Lần hai', 'Mẹ')$$, '42501', 'không khởi tạo lần hai');
select test.ok(core.my_role(:'fam') = 'owner', 'chủ hệ thống có vai trò owner');
select test.ok(not core.is_admin(:'fam'), 'phiên 1 lớp KHÔNG có quyền quản trị');
select test.act_as('chu', 'aal2');
select test.ok(core.is_admin(:'fam') and core.is_owner(:'fam'), 'phiên 2 lớp có quyền quản trị');

-- Hàm chỉ dành cho máy chủ: người dùng không gọi được
select test.throws(format($$select core.create_invitation(%L, %L, %L, 'X', 'adult')$$, test.uid('chu'), :'fam', test.uid('bob')),
  '42501', 'giao diện không gọi trực tiếp được hàm tạo lời mời');
select test.throws($$select core.record_backup('manual', now(), 'success', 'x', 1, 'x', true, '{}')$$, '42501',
  'giao diện không tự ghi kết quả sao lưu');
select test.throws($$insert into core.memberships (family_id, user_id, role_key, status, display_name) values ((select id from core.families), test.uid('nguoila'), 'admin', 'active', 'x')$$,
  '42501', 'không tự chèn thành viên vào bảng');
select test.throws($$update core.memberships set role_key = 'owner'$$, '42501', 'không sửa trực tiếp bảng thành viên');
reset role;

-- Lời mời (do Edge Function gọi với quyền máy chủ)
select test.throws(format($$select core.create_invitation(%L, %L, %L, 'Alice', 'admin')$$, test.uid('chu'), :'fam', test.uid('alice')),
  '22023', 'lời mời không bao giờ cấp quyền quản trị');
select test.throws(format($$select core.create_invitation(%L, %L, %L, 'Alice', 'adult')$$, test.uid('nguoila'), :'fam', test.uid('alice')),
  '42501', 'người ngoài không mời được');
select core.create_invitation(test.uid('chu'), :'fam', test.uid('alice'), 'Alice', 'adult');
select core.create_invitation(test.uid('chu'), :'fam', test.uid('bob'), 'Bob', 'adult');
select core.create_invitation(test.uid('chu'), :'fam', test.uid('be'), 'Bé', 'child');
select core.create_invitation(test.uid('chu'), :'fam', test.uid('khach'), 'Khách', 'guest');
select test.throws(format($$select core.create_invitation(%L, %L, %L, 'Alice', 'adult')$$, test.uid('chu'), :'fam', test.uid('alice')),
  '23505', 'không mời trùng');

select test.act_as('alice'); set role authenticated;
select test.ok(not core.is_member(:'fam'), 'lời mời chưa chấp nhận thì chưa là thành viên');
select core.accept_invitation();
select test.ok(core.my_role(:'fam') = 'adult', 'chấp nhận lời mời → người lớn');
select test.act_as('bob'); select core.accept_invitation();
select test.act_as('be'); select core.accept_invitation();
select test.act_as('khach'); select core.accept_invitation();

-- Cấp quyền quản trị
select test.act_as('chu', 'aal1');
select test.throws(format($$select core.set_member_role(%L, 'admin')$$,
  (select id from core.memberships where user_id = test.uid('alice'))), '42501', 'phiên 1 lớp không cấp quyền được');
select test.act_as('chu', 'aal2');
select test.throws(format($$select core.set_member_role(%L, 'admin')$$,
  (select id from core.memberships where user_id = test.uid('alice'))), '42501', 'người chưa bật 2 lớp không nhận được quyền quản trị');
reset role;
insert into auth.mfa_factors (user_id) values (test.uid('alice'));
select test.act_as('chu', 'aal2'); set role authenticated;
select core.set_member_role((select id from core.memberships where user_id = test.uid('alice')), 'admin');
select test.ok((select role_key from core.memberships where user_id = test.uid('alice')) = 'admin', 'chủ hệ thống cấp quyền quản trị');
select test.throws(format($$select core.set_member_role(%L, 'owner')$$,
  (select id from core.memberships where user_id = test.uid('bob'))), '42501', 'không ai được gán owner trực tiếp');
select test.throws(format($$select core.set_member_role(%L, 'adult')$$,
  (select id from core.memberships where user_id = test.uid('chu'))), '42501', 'không tự hạ quyền chủ hệ thống');

select test.act_as('alice', 'aal2');
select core.set_member_role((select id from core.memberships where user_id = test.uid('be')), 'guest');
select core.set_member_role((select id from core.memberships where user_id = test.uid('be')), 'child');
select test.ok(true, 'quản trị đổi được vai trò thường');
select test.throws(format($$select core.set_member_role(%L, 'backup_admin')$$,
  (select id from core.memberships where user_id = test.uid('bob'))), '42501', 'quản trị viên không cấp được quyền quản trị (chỉ chủ hệ thống)');
select test.throws(format($$select core.set_member_status(%L, 'suspended')$$,
  (select id from core.memberships where user_id = test.uid('chu'))), '42501', 'không khóa được chủ hệ thống');

select test.act_as('bob', 'aal2');
select test.ok(not core.is_admin(:'fam'), 'người lớn dù 2 lớp cũng không phải quản trị');
select test.throws(format($$select core.set_member_role(%L, 'guest')$$,
  (select id from core.memberships where user_id = test.uid('be'))), '42501', 'người lớn không đổi vai trò người khác');

-- Mã khôi phục
select test.act_as('bob', 'aal1');
select test.throws($$select core.set_recovery_codes(array['AAAA-BBBB-CCCC'])$$, '42501', 'tạo mã khôi phục cần phiên 2 lớp');
select test.act_as('bob', 'aal2');
select test.throws($$select core.set_recovery_codes(array['AAAA-BBBB-CCCC'])$$, '22023', 'phải đủ 10 mã');
select core.set_recovery_codes(array['AAAA-BBBB-CC01','AAAA-BBBB-CC02','AAAA-BBBB-CC03','AAAA-BBBB-CC04','AAAA-BBBB-CC05',
  'AAAA-BBBB-CC06','AAAA-BBBB-CC07','AAAA-BBBB-CC08','AAAA-BBBB-CC09','AAAA-BBBB-CC10']);
select test.ok((core.whoami() ->> 'recovery_codes_left')::int = 10, 'còn 10 mã khôi phục');
select test.throws($$select * from core.recovery_codes$$, '42501', 'không ai đọc được bảng mã băm');
reset role;
select test.ok(not core.consume_recovery_code(test.uid('bob'), 'SAI0-SAI0-SAI0'), 'mã sai bị từ chối');
select test.ok(core.consume_recovery_code(test.uid('bob'), 'aaaa-bbbb-cc03'), 'mã đúng được chấp nhận (không phân biệt hoa thường)');
select test.ok(not core.consume_recovery_code(test.uid('bob'), 'AAAA-BBBB-CC03'), 'mã đã dùng không dùng lại được');
select test.ok(core.recovery_attempts_last_hour(test.uid('bob')) = 2, 'đếm số lần thử sai để chặn dò mã');

-- Khôi phục khẩn cấp
insert into auth.mfa_factors (user_id) values (test.uid('bob'));
select test.act_as('chu', 'aal2'); set role authenticated;
select core.set_member_role((select id from core.memberships where user_id = test.uid('bob')), 'backup_admin');
select test.act_as('be', 'aal2');
select test.throws(format($$select core.request_emergency_recovery(%L, 'Mẹ mất điện thoại rồi')$$,
  (select id from core.memberships where user_id = test.uid('chu'))), '42501', 'con không gửi được yêu cầu khẩn cấp');
select test.act_as('bob', 'aal2');
select core.request_emergency_recovery((select id from core.memberships where user_id = test.uid('chu')), 'Mẹ mất điện thoại, nhờ khôi phục') as emr \gset
reset role;
select test.throws(format($$select core.claim_emergency_recovery(%L, %L)$$, :'emr', test.uid('bob')), '42501', 'chưa hết 48 giờ thì chưa thực hiện được');
select test.act_as('chu', 'aal1'); set role authenticated;
select test.ok(exists (select 1 from core.notifications where kind = 'emergency'), 'chủ tài khoản nhận được cảnh báo');
select core.cancel_emergency_recovery(:'emr');
select test.ok((select status from core.emergency_requests where id = :'emr') = 'cancelled', 'chủ tài khoản hủy được (kể cả phiên 1 lớp)');
reset role;

-- Bàn giao quyền chủ hệ thống
select test.act_as('alice', 'aal2'); set role authenticated;
select test.throws(format($$select core.start_owner_transfer(%L)$$, (select id from core.memberships where user_id = test.uid('alice'))),
  '42501', 'quản trị viên không tự khởi động bàn giao');
select test.act_as('chu', 'aal2');
select core.start_owner_transfer((select id from core.memberships where user_id = test.uid('alice'))) as tr \gset
select test.act_as('alice', 'aal1');
select test.throws(format($$select core.accept_owner_transfer(%L)$$, :'tr'), '42501', 'chấp nhận bàn giao cần 2 lớp');
select test.act_as('alice', 'aal2');
select core.accept_owner_transfer(:'tr');
select test.throws(format($$select core.complete_owner_transfer(%L)$$, :'tr'), '42501', 'chưa hết 72 giờ thì chưa hoàn tất');
reset role;
update core.owner_transfers set executable_at = now() - interval '1 minute' where id = :'tr';   -- giả lập 72 giờ đã qua
select test.act_as('alice', 'aal2'); set role authenticated;
select core.complete_owner_transfer(:'tr');
select test.ok(core.my_role(:'fam') = 'owner', 'người nhận trở thành chủ hệ thống');
select test.ok((select role_key from core.memberships where user_id = test.uid('chu')) = 'admin', 'chủ cũ thành quản trị viên');
select test.ok((select count(*) from core.memberships where role_key = 'owner') = 1, 'luôn chỉ có một chủ hệ thống');
reset role;
-- Trả lại để các kiểm thử sau dùng "chu" làm chủ hệ thống
update core.memberships set role_key = case when user_id = test.uid('chu') then 'admin' else role_key end where user_id = test.uid('chu');
update core.memberships set role_key = 'adult' where user_id = test.uid('alice');
update core.memberships set role_key = 'owner' where user_id = test.uid('chu');
update core.memberships set role_key = 'admin' where user_id = test.uid('alice');
