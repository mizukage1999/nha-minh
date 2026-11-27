-- KIỂM THỬ: nhật ký chống sửa, âm lịch, sự kiện sắp tới, kho file & hạn mức, nhắc việc, sao lưu, phiên
select id as fam from core.families limit 1 \gset

-- ---------- Nhật ký hoạt động ----------
select test.ok((select count(*) from core.activity_log) > 20, 'nhật ký đã ghi các thao tác');
select test.ok(core.verify_activity_chain() is null, 'chuỗi băm nhật ký toàn vẹn');
select test.throws($$update core.activity_log set action = 'x' where id = 1$$, '42501', 'quản trị database cũng không sửa được nhật ký');
select test.throws($$delete from core.activity_log where id = 1$$, '42501', 'quản trị database cũng không xóa được nhật ký');
select test.act_as('chu', 'aal2'); set role authenticated;
select test.throws($$insert into core.activity_log (action, module, hash) values ('gia', 'core', 'x')$$, '42501', 'người dùng không tự chèn nhật ký');
select test.ok((select count(*) from core.activity_log where actor <> test.uid('chu')) > 0, 'quản trị (2 lớp) xem nhật ký của mọi người');
select test.act_as('bob', 'aal1');
select test.ok((select count(*) from core.activity_log where actor <> test.uid('bob')) = 0, 'người thường chỉ xem nhật ký của mình');
select test.throws($$select core.log_client_event(null, 'delete_everything', '{}')$$, '22023', 'giao diện chỉ ghi được loại sự kiện cho phép');
reset role;
-- Giả lập kẻ có quyền siêu quản trị sửa lén một dòng (tắt trigger): kiểm tra phải phát hiện
alter table core.activity_log disable trigger activity_log_protect;
update core.activity_log set detail = '{"lén":"sửa"}' where id = 5;
alter table core.activity_log enable trigger activity_log_protect;
select test.ok(core.verify_activity_chain() = 5, 'phát hiện đúng dòng nhật ký bị sửa lén');
-- Không thể khôi phục lại nguyên trạng; dựng lại database kiểm thử cho phần còn lại không phụ thuộc chuỗi.

-- ---------- Âm lịch ----------
select test.ok((select (lunar_day, lunar_month, lunar_year) = (1, 1, 2026) from people.solar_to_lunar('2026-02-17')), 'Tết Bính Ngọ: 17/02/2026 = 1/1/2026 âm');
select test.ok((select (lunar_day, lunar_month, lunar_year) = (1, 1, 2025) from people.solar_to_lunar('2025-01-29')), 'Tết Ất Tỵ: 29/01/2025 = 1/1/2025 âm');
select test.ok(people.lunar_to_solar(1, 1, 2027) = '2027-02-06', 'Tết Đinh Mùi: 1/1/2027 âm = 06/02/2027');
select test.ok(people.lunar_to_solar(15, 8, 2026) = '2026-09-25', 'Trung thu 2026: 15/8 âm = 25/09/2026');
select test.ok((select is_leap and lunar_month = 6 from people.solar_to_lunar('2025-07-25')), 'năm 2025 có tháng 6 nhuận');
select test.ok(people.lunar_to_solar(1, 6, 2025, true) = '2025-07-25', '1/6 nhuận 2025 = 25/07/2025');
select test.ok(people.lunar_to_solar(1, 7, 2025, true) is null, 'tháng nhuận không tồn tại trả về NULL');

-- ---------- Sự kiện sắp tới ----------
select test.act_as('bob', 'aal1'); set role authenticated;
select test.ok(exists (select 1 from people.upcoming_events(:'fam', 400, '2026-11-26') where title = 'Giỗ bà ngoại'
                       and next_date = people.lunar_anniversary(12, 3, 2027)), 'tính đúng ngày giỗ âm lịch năm tới');
select test.act_as('khach', 'aal1');
select test.ok(not exists (select 1 from people.upcoming_events(:'fam', 400, '2026-11-26') where title = 'Giỗ bà ngoại'),
  'khách không thấy sự kiện của hồ sơ không được chia sẻ');
reset role;

-- ---------- Kho file & hạn mức ----------
update core.families set storage_quota_mb = 1 where id = :'fam';
select test.act_as('be', 'aal1'); set role authenticated;
select test.throws(format($$select * from core.request_upload(%L, 'a.jpg', 'image/jpeg', 1000, repeat('a', 64))$$, :'fam'), '42501', 'con không tải tệp lên');
select test.act_as('bob', 'aal1');
select test.throws(format($$select * from core.request_upload(%L, 'virus.exe', 'application/x-msdownload', 1000, repeat('a', 64))$$, :'fam'),
  '22023', 'loại tệp lạ bị từ chối');
select test.throws(format($$select * from core.request_upload(%L, 'to.jpg', 'image/jpeg', 2000000, repeat('b', 64))$$, :'fam'),
  '53100', 'vượt hạn mức dung lượng bị từ chối');
select file_id as f1, object_path as p1 from core.request_upload(:'fam', 'anh-be.jpg', 'image/jpeg', 300000, repeat('c', 64)) \gset
insert into storage.objects (bucket_id, name, owner) values ('family-files', :'p1', test.uid('bob'));
select test.throws(format($$insert into storage.objects (bucket_id, name) values ('family-files', %L)$$, :'fam' || '/2026/11/tu-y.jpg'),
  '42501', 'không tải lên đường dẫn chưa xin chỗ');
select core.confirm_upload(:'f1');
select test.ok((select already_exists from core.request_upload(:'fam', 'trung.jpg', 'image/jpeg', 300000, repeat('c', 64))),
  'tệp trùng nội dung được dùng lại, không tốn thêm dung lượng');
select test.act_as('nguoila', 'aal2');
select test.ok(not exists (select 1 from storage.objects where name = :'p1'), 'người ngoài không đọc được tệp');
select test.ok(not exists (select 1 from core.files), 'người ngoài không thấy danh sách tệp');
reset role;
update core.families set storage_quota_mb = 900 where id = :'fam';

-- ---------- Nhắc sự kiện ----------
select test.ok(people.queue_event_reminders(people.lunar_anniversary(12, 3, 2027) - 3) >= 1, 'tạo nhắc trước 3 ngày giỗ');
select count(*) as n_before from core.notifications \gset
select people.queue_event_reminders(people.lunar_anniversary(12, 3, 2027) - 3);
select test.ok((select count(*) from core.notifications) = :n_before, 'chạy lại không tạo thông báo trùng');
select test.ok((select count(*) from core.notifications where kind = 'event_reminder' and user_id = test.uid('khach')) = 0,
  'không nhắc khách về sự kiện họ không được xem');
select test.ok((select count(*) from core.notifications where kind = 'event_reminder' and user_id = test.uid('bob')) = 1,
  'mỗi sự kiện nhắc đúng một lần cho mỗi người');

-- ---------- Sao lưu ----------
select core.record_backup('nightly', now() - interval '5 minutes', 'failure', 'github:release/x', null, null, false, '{"error":"timeout"}');
select test.ok(exists (select 1 from core.notifications where kind = 'backup_failed' and user_id = test.uid('chu')), 'sao lưu lỗi → báo chủ hệ thống');
select test.act_as('bob', 'aal2'); set role authenticated;
select test.ok(not exists (select 1 from core.backups), 'người thường không xem trạng thái sao lưu');
select test.act_as('chu', 'aal2');
select test.ok(exists (select 1 from core.backups), 'quản trị xem trạng thái sao lưu');

-- ---------- Phiên đăng nhập ----------
reset role;
insert into auth.sessions (user_id, user_agent, ip) values (test.uid('bob'), 'iPhone Safari', '1.2.3.4'), (test.uid('chu'), 'PC Chrome', '5.6.7.8');
select id as chu_session from auth.sessions where user_agent = 'PC Chrome' \gset
select test.act_as('bob', 'aal1'); set role authenticated;
select test.ok((select count(*) from core.my_sessions()) = 1, 'chỉ thấy phiên của chính mình');
select test.throws(format($$select core.revoke_session(%L)$$, :'chu_session'), 'P0002',
  'không đăng xuất được phiên của người khác');
select core.revoke_session((select id from core.my_sessions() limit 1));
select test.ok((select count(*) from core.my_sessions()) = 0, 'đăng xuất từ xa phiên của mình');
select core.register_login('iPhone 15 · Safari');
select test.ok(not core.register_login('iPhone 15 · Safari'), 'thiết bị quen không bị báo');
reset role;

-- ---------- Dọn dữ liệu quá hạn ----------
update people.persons set deleted_at = now() - interval '100 days', deleted_by = test.uid('chu'), delete_batch = gen_random_uuid()
  where full_name = 'Bạn thân của Bob';
select core.purge_expired();
select test.ok(not exists (select 1 from people.persons where full_name = 'Bạn thân của Bob'), 'tự dọn mục quá 90 ngày trong thùng rác');
select test.ok(exists (select 1 from people.persons where full_name = 'Trần Thị Bà'), 'không đụng dữ liệu đang dùng');
select test.ok((select count(*) from core.modules) = 18 and not exists (select 1 from core.modules where enabled and phase > 5),
  'Module Registry có đủ 18 module, chỉ module đã làm (giai đoạn 1–5) được bật');
