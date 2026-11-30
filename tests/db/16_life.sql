-- KIỂM THỬ GIAI ĐOẠN 4: sức khỏe, lịch, nhà cửa, giấy tờ, Family Vault, công việc, sổ tay
select id as fam from core.families limit 1 \gset
select id as an from people.persons where full_name = 'Nguyễn Văn An' \gset
select test.ok((select count(*) from core.modules where enabled and phase = 4) = 7, 'bật đủ 7 module Giai đoạn 4');

-- ---------- Giấy tờ: chưa có khóa mã hóa thì không lưu số giấy tờ (không lưu dạng chữ thường) ----------
select test.act_as('bob', 'aal1'); set role authenticated;
select test.throws(format($$insert into documents.documents (family_id, kind, title, number) values (%L, 'cccd', 'CCCD của Bob', '079123456789')$$, :'fam'),
  '55000', 'chưa có khóa mã hóa: từ chối lưu số giấy tờ');
reset role;
select vault.create_secret(encode(extensions.gen_random_bytes(32), 'hex'), 'column_key');
select test.act_as('bob', 'aal1'); set role authenticated;
insert into documents.documents (family_id, kind, title, number, expires_on, person_id) values (:'fam', 'cccd', 'CCCD của An', '0791 2345 6789', current_date + 30, :'an') returning id as doc \gset
reset role;
select test.ok((select number is null and number_enc is not null and number_last4 = '6789' from documents.documents where id = :'doc'), 'số giấy tờ được mã hóa, chỉ giữ 4 số cuối');
select test.ok((select position('079123456789' in encode(number_enc, 'escape')) = 0 from documents.documents where id = :'doc'), 'không đọc được số giấy tờ từ dữ liệu thô / bản sao lưu');
select test.ok(not exists (select 1 from core.activity_log where detail::text like '%0791%'), 'nhật ký không chứa số giấy tờ');
select test.act_as('bob', 'aal1'); set role authenticated;
select test.throws(format($$select documents.reveal_number(%L)$$, :'doc'), '42501', 'chưa xác thực lại thì chủ giấy tờ cũng không xem được số');
select test.reauth('bob', 'aal1');
select test.ok(documents.reveal_number(:'doc') = '0791 2345 6789', 'chủ giấy tờ vừa xác thực lại thì xem được số đầy đủ');
select test.act_as('bob', 'aal1');
select test.ok((select days_to_expiry from documents.documents_v where id = :'doc') = 30, 'tính số ngày còn hạn');
select test.throws(format($$select core.trash_rows('documents.documents', array[%L]::uuid[])$$, :'doc'), '42501', 'giấy tờ mặc định được bảo vệ khỏi xóa nhầm');
select test.act_as('chu', 'aal2');
select test.ok(not exists (select 1 from documents.documents_v where id = :'doc'), 'giấy tờ mặc định riêng tư: quản trị không thấy');
select test.throws(format($$select documents.reveal_number(%L)$$, :'doc'), '42501', 'quản trị không xem được số giấy tờ riêng tư');
reset role;
select test.ok(exists (select 1 from core.activity_log where action = 'reveal' and record_id = :'doc'), 'mỗi lần xem số đầy đủ đều ghi nhật ký');
select test.ok(core.queue_life_reminders(current_date) >= 1, 'nhắc giấy tờ còn 30 ngày hết hạn');
select core.queue_life_reminders(current_date);
select test.ok((select count(*) from core.notifications where kind = 'document_expiry') = 1, 'nhắc hết hạn chỉ gửi người xem được, không gửi trùng');

-- ---------- Sức khỏe ----------
select test.act_as('bob', 'aal1'); set role authenticated;
insert into health.records (family_id, person_id, kind, title, occurred_on, facility, notes)
values (:'fam', :'an', 'kham', 'Khám nhi định kỳ', current_date - 3, 'BV Nhi Đồng 1', 'Bác sĩ dặn uống nhiều nước') returning id as rec \gset
select test.ok((select notes from health.records_v where id = :'rec') = 'Bác sĩ dặn uống nhiều nước', 'ghi chú khám đọc lại được qua view');
reset role;
select test.ok((select notes is null and notes_enc is not null from health.records where id = :'rec'), 'ghi chú khám được mã hóa khi lưu');
select test.act_as('bob', 'aal1'); set role authenticated;
select test.throws(format($$insert into health.medications (family_id, person_id, name, dosage_text, times) values (%L, %L, 'Siro ho', '5ml', '{25:00}')$$, :'fam', :'an'),
  '23514', 'giờ uống thuốc phải hợp lệ');
insert into health.medications (family_id, person_id, name, dosage_text, times) values (:'fam', :'an', 'Siro ho', '5 ml mỗi lần (theo đơn)', '{08:00,20:00}') returning id as med \gset
insert into health.vaccinations (family_id, person_id, vaccine, dose_no, next_due_on) values (:'fam', :'an', 'Sởi – Quai bị – Rubella', 2, current_date + 7);
select test.act_as('chu', 'aal2');
select test.ok(not exists (select 1 from health.records_v where id = :'rec'), 'hồ sơ sức khỏe mặc định riêng tư: quản trị không thấy');
select test.act_as('be', 'aal1');
select test.ok(not exists (select 1 from health.medications), 'trẻ em không xem sức khỏe');
reset role;
select test.ok(health.queue_med_reminders((current_date + time '08:05') at time zone 'Asia/Ho_Chi_Minh') = 1, 'nhắc giờ thuốc 08:00 (cửa sổ 15 phút)');
select test.ok(health.queue_med_reminders((current_date + time '08:10') at time zone 'Asia/Ho_Chi_Minh') = 1 and
  (select count(*) from core.notifications where kind = 'medication') = 1, 'không nhắc trùng cùng một giờ thuốc');
select test.ok(health.queue_med_reminders((current_date + time '12:00') at time zone 'Asia/Ho_Chi_Minh') = 0, 'ngoài giờ thì không nhắc');
select test.ok((select body from core.notifications where kind = 'medication' limit 1) like '%theo đơn bác sĩ%', 'nhắc thuốc chỉ chép lại liều người dùng nhập');
select core.queue_life_reminders(current_date);
select test.ok(exists (select 1 from core.notifications where kind = 'vaccine'), 'nhắc lịch tiêm trước 7 ngày');

-- ---------- Lịch ----------
select test.act_as('bob', 'aal1'); set role authenticated;
insert into calendar.events (family_id, title, starts_at, recurrence, remind_minutes)
values (:'fam', 'Đưa An đi bơi', (current_date + time '17:00') at time zone 'Asia/Ho_Chi_Minh', 'weekly', '{30}') returning id as ev \gset
insert into calendar.events (family_id, title, starts_at, visibility) values (:'fam', 'Hẹn riêng của Bob', now() + interval '2 days', 'private');
select test.throws(format($$insert into calendar.events (family_id, title, starts_at, remind_minutes) values (%L, 'x', now(), '{7}')$$, :'fam'),
  '23514', 'chỉ cho phép mốc nhắc có sẵn');
select test.ok((select count(*) from calendar.agenda(:'fam', current_date, current_date + 27) where source = 'event' and ref_id = :'ev') = 4,
  'sự kiện lặp hằng tuần hiện 4 lần trong 4 tuần');
select test.ok(exists (select 1 from calendar.agenda(:'fam', current_date, current_date + 30) where source = 'document'), 'lịch tổng hợp có giấy tờ hết hạn');
select test.ok(exists (select 1 from calendar.agenda(:'fam', current_date, current_date + 30) where source = 'vaccine'), 'lịch tổng hợp có lịch tiêm');
select test.throws(format($$select * from calendar.agenda(%L, current_date, current_date + 500)$$, :'fam'), '22023', 'giới hạn khoảng ngày');
select test.act_as('be', 'aal1');
select test.ok(exists (select 1 from calendar.agenda(:'fam', current_date, current_date + 27) where source = 'event'), 'trẻ em xem được lịch chung');
select test.ok(not exists (select 1 from calendar.agenda(:'fam', current_date, current_date + 27) where title = 'Hẹn riêng của Bob'), 'lịch riêng không lộ');
select test.ok(not exists (select 1 from calendar.agenda(:'fam', current_date, current_date + 30) where source in ('vaccine','document')), 'lịch của trẻ em không có sức khỏe, giấy tờ');
reset role;
select test.ok(calendar.queue_reminders(((current_date + time '16:30') at time zone 'Asia/Ho_Chi_Minh') + interval '1 minute') >= 1, 'nhắc trước 30 phút');
select count(*) as ncal from core.notifications where kind = 'calendar' \gset
select calendar.queue_reminders(((current_date + time '16:30') at time zone 'Asia/Ho_Chi_Minh') + interval '2 minutes');
select test.ok((select count(*) from core.notifications where kind = 'calendar') = :ncal, 'không nhắc trùng');

-- ---------- Nhà cửa ----------
select test.act_as('bob', 'aal1'); set role authenticated;
insert into home.items (family_id, name, category, warranty_until, price) values (:'fam', 'Máy lạnh phòng ngủ', 'dien_lanh', current_date + 30, 8900000) returning id as ac \gset
insert into home.maintenance (family_id, item_id, title, every_months, next_due_on) values (:'fam', :'ac', 'Vệ sinh máy lạnh', 6, current_date) returning id as mnt \gset
select id as acc from finance.accounts where name = 'Tiền mặt' limit 1 \gset
select home.record_service(:'mnt', current_date, 250000, 'Điện lạnh Hùng', :'acc');
select test.ok((select next_due_on from home.maintenance where id = :'mnt') = (current_date + interval '6 months')::date, 'bảo dưỡng xong: dời hạn 6 tháng');
select test.ok(exists (select 1 from finance.transactions where source = 'home' and amount = 250000), 'chi phí bảo dưỡng ghi vào Tài chính');
select core.trash_rows('home.items', array[:'ac']::uuid[]);
select test.ok(not exists (select 1 from home.maintenance where id = :'mnt'), 'xóa đồ dùng: lịch bảo dưỡng vào thùng rác cùng');
select core.restore_from_trash('home.items', array[:'ac']::uuid[]);
select test.ok(exists (select 1 from home.maintenance where id = :'mnt'), 'khôi phục cùng nhóm');

-- ---------- Công việc ----------
insert into tasks.tasks (family_id, title, assignee, due_on, recurrence, points) values (:'fam', 'Tưới cây', test.uid('be'), current_date, 'daily', 5) returning id as task \gset
insert into tasks.tasks (family_id, title, visibility) values (:'fam', 'Việc riêng của Bob', 'private');
select test.act_as('be', 'aal1');
select test.ok((select count(*) from tasks.tasks) = 1, 'trẻ em thấy việc chung, không thấy việc riêng');
update tasks.tasks set status = 'done' where id = :'task';
select test.ok((select done_by from tasks.tasks where id = :'task') = test.uid('be'), 'ghi nhận ai làm xong');
select test.ok(exists (select 1 from tasks.tasks where title = 'Tưới cây' and status = 'todo' and due_on = current_date + 1), 'việc hằng ngày tự tạo kỳ sau');
select test.ok((select points from tasks.points_board(:'fam') where user_id = test.uid('be')) = 5, 'bảng điểm việc nhà');
select test.throws(format($$select core.trash_rows('tasks.tasks', array[%L]::uuid[])$$, :'task'), '42501', 'trẻ em không xóa được việc');

-- ---------- Sổ tay & thực đơn ----------
select test.act_as('bob', 'aal1');
insert into notebook.recipes (family_id, title, ingredients, for_baby) values (:'fam', 'Cháo bí đỏ', E'Bí đỏ 100g\nGạo 2 thìa\n\nThịt bằm 30g', true) returning id as rcp \gset
insert into notebook.meal_plans (family_id, plan_date, meal, recipe_id) values (:'fam', current_date, 'trua', :'rcp');
select id as list from shopping.lists limit 1 \gset
select test.ok(notebook.add_to_shopping(:'list', array[:'rcp']::uuid[]) = 3, 'đưa 3 nguyên liệu vào danh sách mua sắm (bỏ dòng trống)');
select test.act_as('be', 'aal1');
select test.ok(exists (select 1 from notebook.recipes where id = :'rcp'), 'trẻ em xem được công thức');
select test.throws(format($$insert into notebook.notes (family_id, title) values (%L, 'x')$$, :'fam'), '42501', 'trẻ em không tạo ghi chú');

-- ---------- Family Vault (mã hóa đầu cuối) ----------
select test.act_as('bob', 'aal1');
select test.throws(format($$insert into family_vault.items (family_id, ciphertext, iv) values (%L, 'abc', 'iv')$$, :'fam'), '42501', 'chưa tạo kho thì không lưu mục');
insert into family_vault.keys (user_id, family_id, kdf_iterations, salt, wrapped_key, wrap_iv, recovery_wrapped_key, recovery_iv, recovery_salt)
values (test.uid('bob'), :'fam', 600000, 'c2FsdHNhbHRzYWx0c2FsdA==', 'd3JhcHBlZA==', 'aXY=', 'cmVj', 'aXYy', 'cnNhbHQ=');
select test.throws(format($$insert into family_vault.keys (user_id, family_id, kdf_iterations, salt, wrapped_key, wrap_iv, recovery_wrapped_key, recovery_iv, recovery_salt)
  values (%L, %L, 1000, 'c2FsdHNhbHRzYWx0c2FsdA==', 'x', 'x', 'x', 'x', 'x')$$, test.uid('be'), :'fam'), null, 'không tạo kho thay người khác, không cho số vòng KDF yếu');
insert into family_vault.items (family_id, ciphertext, iv) values (:'fam', 'Q0lQSEVSVEVYVA==', 'aXYz') returning id as vi \gset
select test.ok((select item_count from family_vault.status()) = 1, 'chủ kho đếm được số mục');
select test.act_as('chu', 'aal2');
select test.ok(not exists (select 1 from family_vault.items), 'quản trị không thấy kể cả dữ liệu đã mã hóa của kho người khác');
select test.ok(not exists (select 1 from family_vault.keys), 'quản trị không thấy khóa đã bọc của người khác');
select test.act_as('bob', 'aal1');
select family_vault.report_unlock(false) from generate_series(1, 4);
select test.ok(family_vault.report_unlock(false) > now(), 'sai mật khẩu kho 5 lần: tạm khóa');
select test.ok(exists (select 1 from core.notifications where user_id = test.uid('bob') and title like '%Family Vault%'), 'báo cho chủ kho khi bị dò mật khẩu');
select test.ok(family_vault.report_unlock(true) is null, 'mở đúng: không còn khóa tạm');
select test.ok((select failed_unlocks from family_vault.keys where user_id = test.uid('bob')) = 0, 'mở đúng: xóa bộ đếm');
reset role;
select test.ok(not exists (select 1 from core.activity_log where module = 'vault' and detail::text like '%Q0lQSEVS%'), 'nhật ký không chứa dữ liệu kho');
