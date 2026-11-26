-- KIỂM THỬ: hồ sơ thành viên, quyền riêng tư, phiên bản, thùng rác, trường tùy chỉnh
select id as fam from core.families limit 1 \gset

-- Chủ hệ thống tạo hồ sơ "cả nhà xem" + thông tin cá nhân (mặc định riêng tư)
select test.act_as('chu', 'aal2'); set role authenticated;
insert into people.persons (family_id, full_name, nickname, birth_date, relation_label, side)
values (:'fam', 'Nguyễn Văn An', 'Bé An', current_date - 400, 'Con trai', 'nha_minh') returning id as an \gset
insert into people.person_details (id, family_id, phone, notes) values (:'an', :'fam', '0901234567', 'Dị ứng tôm');
insert into people.persons (family_id, full_name, birth_date, relation_label, side, is_deceased)
values (:'fam', 'Trần Thị Bà', '1940-03-10', 'Bà ngoại', 'ngoai', true) returning id as ba \gset
insert into people.person_events (family_id, person_id, kind, title, is_lunar, lunar_day, lunar_month, origin_year)
values (:'fam', :'ba', 'death_anniversary', 'Giỗ bà ngoại', true, 12, 3, 2020);
insert into people.relationships (family_id, person_a, person_b, kind, label) values (:'fam', :'ba', :'an', 'other', 'Bà cố');
select test.ok((select count(*) from people.person_events where person_id = :'an' and kind = 'birthday') = 1,
  'tự tạo sự kiện sinh nhật khi có ngày sinh');

-- Người lớn: thấy hồ sơ chung, KHÔNG thấy thông tin cá nhân riêng tư
select test.act_as('bob', 'aal1');
select test.ok(exists (select 1 from people.persons where id = :'an'), 'người lớn thấy hồ sơ chung');
select test.ok(not exists (select 1 from people.person_details where id = :'an'), 'người lớn KHÔNG thấy thông tin cá nhân riêng tư');
-- Con: thấy, không thêm được
select test.act_as('be', 'aal1');
select test.ok(exists (select 1 from people.persons where id = :'an'), 'con thấy hồ sơ chung');
select test.throws(format($$insert into people.persons (family_id, full_name) values (%L, 'X')$$, :'fam'), '42501', 'con không thêm hồ sơ');
select test.ok((select count(*) from people.persons where id = :'an' and full_name = 'Nguyễn Văn An') = 1, 'trước khi thử sửa');
update people.persons set full_name = 'Bị con sửa' where id = :'an';
select test.ok((select full_name from people.persons where id = :'an') = 'Nguyễn Văn An', 'con không sửa được hồ sơ');
-- Khách & người ngoài: không thấy gì
select test.act_as('khach', 'aal1');
select test.ok(not exists (select 1 from people.persons), 'khách không thấy hồ sơ nào khi chưa được chia sẻ');
select test.act_as('nguoila', 'aal2');
select test.ok(not exists (select 1 from people.persons), 'người ngoài không thấy gì');
select test.throws(format($$insert into people.persons (family_id, full_name) values (%L, 'Lạ')$$, :'fam'), '42501', 'người ngoài không ghi được');

-- Chia sẻ riêng cho khách
reset role;
insert into core.record_shares (family_id, record_table, record_id, grantee_user, actions, created_by)
values (:'fam', 'people.persons', :'an', test.uid('khach'), array['view'], test.uid('chu'));
select test.act_as('khach', 'aal1'); set role authenticated;
select test.ok((select count(*) from people.persons) = 1, 'khách chỉ thấy đúng hồ sơ được chia sẻ');

-- Hồ sơ riêng tư: kể cả quản trị viên cũng không thấy
select test.act_as('bob', 'aal1');
insert into people.persons (family_id, full_name, visibility) values (:'fam', 'Bạn thân của Bob', 'private') returning id as priv \gset
select test.act_as('alice', 'aal2');
select test.ok(core.is_admin(:'fam'), 'alice là quản trị (2 lớp)');
select test.ok(not exists (select 1 from people.persons where id = :'priv'), 'quản trị viên không đọc hồ sơ riêng tư của người khác');

-- Không ai xóa cứng được
select test.act_as('chu', 'aal2');
select test.throws(format($$delete from people.persons where id = %L$$, :'an'), '42501', 'lệnh DELETE trực tiếp bị từ chối');
select test.throws(format($$update people.persons set deleted_at = now() where id = %L$$, :'an'), '42501', 'không tự đặt deleted_at để lách thùng rác');
select test.throws(format($$update people.persons set family_id = gen_random_uuid() where id = %L$$, :'an'), null, 'không đổi gia đình của bản ghi');

-- Phiên bản
update people.persons set nickname = 'Cu An' where id = :'an';
update people.persons set nickname = 'An An' where id = :'an';
select test.ok((select version from people.persons where id = :'an') = 3, 'mỗi lần sửa tăng phiên bản');
select test.ok((select count(*) from core.record_versions where record_id = :'an') = 2, 'lưu 2 phiên bản cũ');
select core.restore_version((select id from core.record_versions where record_id = :'an' and version = 1));
select test.ok((select nickname from people.persons where id = :'an') = 'Bé An', 'khôi phục phiên bản cũ');
select test.ok((select title from people.person_events where person_id = :'an' and kind = 'birthday') = 'Sinh nhật Bé An', 'sinh nhật đổi theo tên gọi');
select test.act_as('be', 'aal1');
select test.ok((select count(*) from core.record_versions where record_id = :'an') >= 2, 'con xem được lịch sử của hồ sơ chung');
select test.ok(not exists (select 1 from core.record_versions where record_id = :'priv'), 'không xem lịch sử hồ sơ không được phép');

-- Nhật ký không làm lộ thông tin cá nhân
select test.act_as('chu', 'aal2');
update people.person_details set phone = '0909999999' where id = :'an';
select test.ok(not exists (select 1 from core.activity_log where record_table = 'people.person_details' and detail::text like '%0909999999%'),
  'nhật ký chỉ ghi tên trường, không ghi số điện thoại');
select test.ok(exists (select 1 from core.activity_log where record_table = 'people.person_details' and detail -> 'fields' ? 'phone'),
  'nhật ký có ghi trường phone đã đổi');

-- Thùng rác: xóa kéo theo quan hệ + sự kiện cùng lô
select people.trash('persons', array[:'ba']::uuid[]) as batch \gset
select test.ok(not exists (select 1 from people.persons where id = :'ba'), 'hồ sơ vào thùng rác thì ẩn');
select test.ok(not exists (select 1 from people.relationships where person_a = :'ba'), 'quan hệ vào thùng rác cùng lô');
select test.ok((select count(*) from core.list_trash(:'fam')) >= 3, 'thùng rác liệt kê đủ mục');
select test.act_as('bob', 'aal1');
select test.ok((select count(*) from core.list_trash(:'fam')) = 0, 'người khác không thấy mục mình không xóa');
select test.throws(format($$select core.restore_from_trash('people.persons', array[%L]::uuid[])$$, :'ba'), '42501', 'người khác không khôi phục được');
select test.act_as('chu', 'aal2');
select core.restore_from_trash('people.persons', array[:'ba']::uuid[]);
select test.ok(exists (select 1 from people.persons where id = :'ba'), 'khôi phục hồ sơ');
select test.ok(exists (select 1 from people.relationships where person_a = :'ba'), 'khôi phục kèm quan hệ');
select test.ok((select count(*) from people.person_events where person_id = :'ba' and kind = 'death_anniversary') = 1, 'khôi phục kèm ngày giỗ');

-- Bảo vệ lâu dài
select test.act_as('bob', 'aal1');
select test.throws(format($$update people.persons set is_protected = true where id = %L$$, :'ba'), '42501', 'không đổi cờ bảo vệ bằng lệnh sửa thường');
select test.act_as('chu', 'aal2');
select people.set_protected(:'ba', true);
select test.ok((select is_protected from people.persons where id = :'ba'), 'bật bảo vệ qua chức năng riêng');
select test.throws(format($$select people.trash('persons', array[%L]::uuid[])$$, :'ba'), '42501', 'hồ sơ được bảo vệ không xóa được');
select people.set_protected(:'ba', false);

-- Xóa hàng loạt cần xác nhận
insert into people.persons (family_id, full_name) select :'fam', 'Tạm ' || g from generate_series(1, 21) g;
select test.throws($$select people.trash('persons', (select array_agg(id) from people.persons where full_name like 'Tạm %'))$$,
  '22023', 'xóa >20 mục cần gõ xác nhận');
select people.trash('persons', (select array_agg(id) from people.persons where full_name like 'Tạm %'), 'XOA HANG LOAT');
select test.ok(exists (select 1 from core.notifications where kind = 'bulk_delete'), 'quản trị nhận cảnh báo xóa hàng loạt');

-- Xóa vĩnh viễn: chỉ quản trị 2 lớp + gõ xác nhận
select test.act_as('bob', 'aal2');
select test.throws($$select core.purge_from_trash('people.persons', array[gen_random_uuid()], 'XOA VINH VIEN')$$, '42501', 'người lớn không xóa vĩnh viễn được');
select test.act_as('chu', 'aal1');
select test.throws($$select core.purge_from_trash('people.persons', (select array_agg(record_id) from core.list_trash((select id from core.families limit 1))), 'XOA VINH VIEN')$$,
  '42501', 'phiên 1 lớp không xóa vĩnh viễn được');
select test.act_as('chu', 'aal2');
select test.throws($$select core.purge_from_trash('people.persons', array[gen_random_uuid()], 'xoa')$$, '22023', 'phải gõ đúng câu xác nhận');
select test.ok(core.purge_from_trash('people.persons',
  (select array_agg(record_id) from core.list_trash(:'fam') where record_table = 'people.persons'), 'XOA VINH VIEN') = 21,
  'xóa vĩnh viễn đúng 21 mục trong thùng rác');

-- Trường tùy chỉnh
select test.act_as('bob', 'aal2');
select test.throws(format($$insert into people.custom_fields (family_id, field_key, label, field_type) values (%L, 'nhom_mau', 'Nhóm máu', 'text')$$, :'fam'),
  '42501', 'chỉ quản trị định nghĩa trường tùy chỉnh');
select test.act_as('chu', 'aal2');
insert into people.custom_fields (family_id, field_key, label, field_type, options)
values (:'fam', 'size_ao', 'Size áo', 'select', '["S","M","L"]'), (:'fam', 'chieu_cao', 'Chiều cao (cm)', 'number', '[]');
update people.person_details set custom = '{"size_ao":"M","chieu_cao":82}' where id = :'an';
select test.ok((select custom ->> 'size_ao' from people.person_details where id = :'an') = 'M', 'lưu trường tùy chỉnh');
select test.throws(format($$update people.person_details set custom = '{"size_ao":"XXL"}' where id = %L$$, :'an'), '23514', 'giá trị ngoài danh sách bị từ chối');
select test.throws(format($$update people.person_details set custom = '{"khong_co":"x"}' where id = %L$$, :'an'), '23514', 'trường chưa định nghĩa bị từ chối');
select test.throws(format($$update people.person_details set phone = 'abc' where id = %L$$, :'an'), '23514', 'số điện thoại sai định dạng bị từ chối');
reset role;
