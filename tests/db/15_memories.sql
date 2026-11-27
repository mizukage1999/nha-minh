-- KIỂM THỬ GIAI ĐOẠN 3: album, hành trình của bé, cây gia đình, hộp thời gian
select id as fam from core.families limit 1 \gset
select id as an from people.persons where full_name = 'Nguyễn Văn An' \gset
select id as ba from people.persons where full_name = 'Trần Thị Bà' \gset

select test.ok((select count(*) from core.modules where enabled and phase = 3) = 4, 'bật đủ 4 module Giai đoạn 3');

-- ---------- Quyền của tôi ----------
select test.act_as('be', 'aal1'); set role authenticated;
select test.ok(exists (select 1 from core.my_permissions(:'fam') where module_key = 'album' and action = 'view'), 'con xem được album');
select test.ok(not exists (select 1 from core.my_permissions(:'fam') where module_key = 'album' and action = 'create'), 'con không thêm ảnh được');
select test.ok(not exists (select 1 from core.my_permissions(:'fam') where module_key = 'finance'), 'quyền của con không có tài chính');
select test.act_as('khach', 'aal1');
select test.ok(not exists (select 1 from core.my_permissions(:'fam') where module_key in ('album','baby','time_capsule')), 'khách mặc định không thấy kỷ niệm');

-- ---------- Tải video, giữ bản gốc ----------
select test.act_as('bob', 'aal1');
select file_id as vid from core.request_upload(:'fam', 'sinh-nhat.mp4', 'video/mp4', 40000000, repeat('1a', 32)) \gset
select test.throws(format($$select * from core.request_upload(%L, 'x.exe', 'application/x-msdownload', 100, %L)$$, :'fam', repeat('b', 64)),
  '22023', 'chặn loại tệp lạ');
select file_id as ph1 from core.request_upload(:'fam', 'IMG_0001.HEIC', 'image/heic', 3000000, repeat('1c', 32)) \gset
select file_id as th1 from core.request_upload(:'fam', 'IMG_0001-400.webp', 'image/webp', 30000, repeat('1d', 32), 'thumb', :'ph1') \gset
select core.confirm_upload(:'vid'); select core.confirm_upload(:'ph1'); select core.confirm_upload(:'th1');

-- ---------- Album ----------
insert into album.albums (family_id, title, event_date) values (:'fam', 'Thôi nôi An', '2025-11-27') returning id as alb \gset
insert into album.items (family_id, album_id, media_type, file_id, thumb_file_id, taken_at, caption)
values (:'fam', :'alb', 'photo', :'ph1', :'th1', '2025-11-27 09:00+07', 'Bốc đồ thôi nôi') returning id as it1 \gset
insert into album.items (family_id, album_id, media_type, file_id, taken_at) values (:'fam', :'alb', 'video', :'vid', '2024-11-27 10:00+07') returning id as it2 \gset
select test.throws(format($$insert into album.items (family_id, media_type, file_id) values (%L, 'photo', %L)$$, :'fam', :'th1'),
  '23514', 'ảnh trong album phải trỏ tới bản GỐC');
select test.throws(format($$update album.items set file_id = %L where id = %L$$, :'vid', :'it1'), '42501', 'không thay đè được tệp gốc');
select album.set_people(:'it1', array[:'an', :'ba']::uuid[]);
select test.ok((select count(*) from album.item_people where item_id = :'it1') = 2, 'gắn tên 2 người trong ảnh');
select album.set_people(:'it1', array[:'an']::uuid[]);
select test.ok((select count(*) from album.item_people where item_id = :'it1') = 1, 'bỏ gắn tên');
select test.ok((select item_count from album.album_summary(:'fam') where album_id = :'alb') = 2, 'album đếm đúng 2 mục');
select test.ok((select cover_thumb from album.album_summary(:'fam') where album_id = :'alb') = :'th1', 'tự chọn ảnh bìa');
select test.ok((select count(*) from album.on_this_day(:'fam', '2026-11-27')) = 2, 'ngày này năm xưa: 2 mục');
select test.ok((select years_ago from album.on_this_day(:'fam', '2026-11-27') where item_id = :'it2') = 2, 'video cách đây 2 năm');
insert into album.items (family_id, media_type, file_id, visibility, caption) values (:'fam', 'photo', :'ph1', 'private', 'ảnh riêng Bob') returning id as priv \gset

select test.act_as('be', 'aal1');
select test.ok((select count(*) from album.items where album_id = :'alb') = 2, 'con xem được ảnh chung');
select test.ok(not exists (select 1 from album.items where id = :'priv'), 'con không thấy ảnh riêng tư của người khác');
select test.throws(format($$insert into album.albums (family_id, title) values (%L, 'x')$$, :'fam'), '42501', 'con không tạo album được');
select test.throws(format($$select album.set_people(%L, '{}')$$, :'it1'), '42501', 'con không gắn/bỏ tên được');
select test.ok((select count(*) from album.item_people where item_id = :'it1') = 1, 'tên gắn vẫn còn nguyên');

select test.act_as('khach', 'aal1');
select test.ok(not exists (select 1 from album.items), 'khách không thấy ảnh');
select test.ok(not exists (select 1 from album.albums), 'khách không thấy album');

select test.act_as('chu', 'aal2');
select test.ok(not exists (select 1 from album.items where id = :'priv'), 'quản trị không thấy ảnh riêng tư');
-- Xóa album → ảnh vào thùng rác cùng nhóm → khôi phục cả nhóm
select core.trash_rows('album.albums', array[:'alb']::uuid[]) as batch \gset
select test.ok(not exists (select 1 from album.items where id = :'it1'), 'xóa album: ảnh trong album vào thùng rác');
select core.restore_from_trash('album.albums', array[:'alb']::uuid[]);
select test.ok((select count(*) from album.items where album_id = :'alb') = 2, 'khôi phục album: ảnh trở lại');

-- ---------- Hành trình của bé ----------
select test.act_as('bob', 'aal1');
insert into baby.milestones (family_id, person_id, kind, title, occurred_on, album_item_id)
values (:'fam', :'an', 'di', 'Bước đi đầu tiên', '2025-10-02', :'it1');
insert into baby.growth (family_id, person_id, measured_on, weight_kg, height_cm) values (:'fam', :'an', '2025-11-27', 9.4, 74.5);
select test.throws(format($$insert into baby.growth (family_id, person_id, measured_on, weight_kg) values (%L, %L, '2025-11-27', 9.5)$$, :'fam', :'an'),
  '23505', 'mỗi ngày một lần đo');
select test.throws(format($$insert into baby.growth (family_id, person_id, measured_on) values (%L, %L, '2025-12-27')$$, :'fam', :'an'),
  '23514', 'phải có ít nhất một số đo');
select test.throws(format($$insert into baby.growth (family_id, person_id, measured_on, weight_kg) values (%L, %L, '2025-12-27', 900)$$, :'fam', :'an'),
  '23514', 'chặn số đo vô lý');
insert into baby.diary (family_id, person_id, entry_date, body, mood) values (:'fam', :'an', '2025-11-28', 'Hôm nay An gọi "mẹ"', 'vui');
insert into baby.diary (family_id, person_id, body, visibility) values (:'fam', :'an', 'Ghi chú riêng của Bob', 'private');
select test.ok((select count(*) from baby.timeline(:'an')) = 5, 'dòng thời gian gộp cột mốc, nhật ký, số đo, ảnh có gắn tên');
select test.ok((select thumb_file_id from baby.timeline(:'an') where kind = 'milestone') = :'th1', 'cột mốc hiện ảnh đính kèm');

select test.act_as('be', 'aal1');
select test.ok(not exists (select 1 from baby.diary), 'con không xem được nhật ký của bé (chưa cấp quyền)');
select test.act_as('chu', 'aal2');
select test.ok((select count(*) from baby.diary) = 1, 'quản trị chỉ thấy nhật ký chung, không thấy nhật ký riêng');
select test.ok((select count(*) from baby.timeline(:'an') where kind = 'diary') = 1, 'dòng thời gian cũng tôn trọng quyền riêng tư');

-- ---------- Cây gia đình ----------
select test.ok(jsonb_array_length((select persons from people.tree_data(:'fam'))) >= 2, 'dữ liệu cây có đủ người');
select test.throws(format($$insert into people.relationships (family_id, person_a, person_b, kind) values (%L, %L, %L, 'parent')$$, :'fam', :'an', :'an'),
  '23514', 'không thể là cha/mẹ của chính mình');
insert into people.persons (family_id, full_name) values (:'fam', 'Chắt thử') returning id as chat \gset
insert into people.relationships (family_id, person_a, person_b, kind) values (:'fam', :'an', :'chat', 'parent');
select test.throws(format($$insert into people.relationships (family_id, person_a, person_b, kind) values (%L, %L, %L, 'parent')$$, :'fam', :'chat', :'an'),
  '23514', 'chặn vòng lặp: con cháu không thể là tổ tiên');

-- ---------- Hộp thời gian ----------
select test.act_as('bob', 'aal1');
select test.throws(format($$insert into time_capsule.capsules (family_id, title, open_on) values (%L, 'x', current_date - 1)$$, :'fam'),
  '42501', 'ngày mở phải ở tương lai');
insert into time_capsule.capsules (family_id, title, open_on, for_person_id) values (:'fam', 'Gửi An năm 18 tuổi', current_date + 30, :'an') returning id as cap \gset
insert into time_capsule.entries (family_id, capsule_id, body) values (:'fam', :'cap', 'Thư của bố Bob');
select file_id as voice from core.request_upload(:'fam', 'loi-nhan.webm', 'audio/webm', 500000, repeat('1e', 32), 'original', null, 'private') \gset
select core.confirm_upload(:'voice');
insert into time_capsule.entries (family_id, capsule_id, file_id) values (:'fam', :'cap', :'voice');
select test.throws(format($$update time_capsule.capsules set sealed_at = now() where id = %L$$, :'cap'), '42501', 'không tự đặt niêm phong bằng tay');

select test.act_as('be', 'aal1');
insert into time_capsule.entries (family_id, capsule_id, body) values (:'fam', :'cap', 'Thư của chị Bé');
select test.ok((select count(*) from time_capsule.entries where capsule_id = :'cap') = 1, 'trước niêm phong: mỗi người chỉ đọc thư mình viết');
select test.ok((select entry_count from time_capsule.list(:'fam') where capsule_id = :'cap') = 3, 'đếm được số thư mà không đọc nội dung');
select test.throws(format($$select time_capsule.seal(%L)$$, :'cap'), '42501', 'chỉ người tạo mới niêm phong');

select test.act_as('bob', 'aal1');
select time_capsule.seal(:'cap');
select test.ok(not exists (select 1 from time_capsule.entries where capsule_id = :'cap'), 'sau niêm phong: chính người tạo cũng không đọc được');
select test.ok(not exists (select 1 from core.files where id = :'voice'), 'sau niêm phong: tệp ghi âm cũng khóa (kể cả người tải lên)') ;
select test.throws(format($$insert into time_capsule.entries (family_id, capsule_id, body) values (%L, %L, 'thêm')$$, :'fam', :'cap'),
  '42501', 'không thêm thư sau niêm phong');
select test.throws(format($$update time_capsule.capsules set open_on = current_date + 1 where id = %L$$, :'cap'), '42501', 'không đổi ngày mở sau niêm phong');
select test.throws(format($$select core.trash_rows('time_capsule.capsules', array[%L]::uuid[])$$, :'cap'), '42501', 'hộp đã niêm phong được bảo vệ khỏi xóa nhầm');

select test.act_as('chu', 'aal2');
select test.ok(not exists (select 1 from time_capsule.entries where capsule_id = :'cap'), 'quản trị cũng không đọc được hộp đã niêm phong');

-- Tua thời gian: giả lập tới ngày mở (sửa trực tiếp như quản trị database, chỉ trong kiểm thử)
reset role;
alter table time_capsule.capsules disable trigger capsule_guard;
update time_capsule.capsules set open_on = current_date where id = :'cap';
alter table time_capsule.capsules enable trigger capsule_guard;
select test.ok(time_capsule.queue_openings() >= 3, 'tới ngày mở: báo cho cả nhà');
select test.ok(time_capsule.queue_openings() = 0, 'không báo lặp lại');
select test.act_as('be', 'aal1'); set role authenticated;
select test.ok((select count(*) from time_capsule.entries where capsule_id = :'cap') = 3, 'tới ngày mở: người nhận đọc được mọi thư');
select test.ok(exists (select 1 from core.files where id = :'voice'), 'tới ngày mở: nghe được ghi âm đính kèm');
select test.act_as('khach', 'aal1');
select test.ok(not exists (select 1 from time_capsule.capsules), 'khách không thấy hộp thời gian');
reset role;
