-- KIỂM THỬ PHÂN QUYỀN HIỂN THỊ (docs/PHAN-QUYEN.md)
-- Đóng vai: alice = quản trị viên (2 lớp), me / em = hai người lớn, be = trẻ em, khach = khách.
-- Mọi kiểm tra gọi THẲNG vào bảng / hàm như khi dùng API — không qua giao diện.
select id as fam from core.families limit 1 \gset
select id as an from people.persons where full_name = 'Nguyễn Văn An' \gset
select date_trunc('month', current_date)::date as m0 \gset

insert into auth.users (email) values ('me@nhaminh.test'), ('em@nhaminh.test');
insert into test.users select split_part(email, '@', 1), id from auth.users where email in ('me@nhaminh.test', 'em@nhaminh.test');
insert into core.memberships (family_id, user_id, role_key, status, display_name, accepted_at)
select :'fam', id, 'adult', 'active', initcap(split_part(email, '@', 1)), now() from auth.users where email in ('me@nhaminh.test', 'em@nhaminh.test');
select id as u_em from test.users where name = 'em' \gset
select id as u_me from test.users where name = 'me' \gset
select id as u_be from test.users where name = 'be' \gset

-- ================= Dữ liệu của "me" =================
select test.act_as('me', 'aal1'); set role authenticated;
select file_id as f_receipt from core.request_upload(:'fam', 'hoa-don.jpg', 'image/jpeg', 1000, repeat('a1', 32), 'original', null, 'adults') \gset
select file_id as f_health from core.request_upload(:'fam', 'xet-nghiem.pdf', 'application/pdf', 1000, repeat('a2', 32), 'original', null, 'private') \gset
select file_id as f_photo from core.request_upload(:'fam', 'pic.jpg', 'image/jpeg', 1000, repeat('a3', 32), 'original', null, 'family') \gset
select file_id as f_doc from core.request_upload(:'fam', 'cccd.jpg', 'image/jpeg', 1000, repeat('a4', 32), 'original', null, 'family') \gset
select file_id as f_orphan from core.request_upload(:'fam', 'tam.jpg', 'image/jpeg', 1000, repeat('a5', 32), 'original', null, 'family') \gset
select core.confirm_upload(:'f_receipt'); select core.confirm_upload(:'f_health'); select core.confirm_upload(:'f_photo');
select core.confirm_upload(:'f_doc'); select core.confirm_upload(:'f_orphan');

insert into finance.transactions (family_id, kind, amount, note, receipt_file_id) values (:'fam', 'expense', 500000, 'Đi chợ cuối tuần', :'f_receipt') returning id as tx_adults \gset
insert into finance.transactions (family_id, kind, amount, note, visibility) values (:'fam', 'expense', 9000000, 'Quà bí mật', 'private') returning id as tx_priv \gset
insert into finance.transactions (family_id, kind, amount, note) values (:'fam', 'income', 20000000, 'Lương tháng') returning id as tx_inc \gset
select test.ok((select visibility from finance.transactions where id = :'tx_adults') = 'adults', 'giao dịch mới mặc định chỉ người lớn thấy');
insert into health.records (family_id, person_id, kind, title, occurred_on, file_ids) values (:'fam', :'an', 'kham', 'Xét nghiệm máu', current_date, array[:'f_health']::uuid[]) returning id as rec_priv \gset
insert into album.items (family_id, media_type, file_id, caption) values (:'fam', 'photo', :'f_photo', 'Đi biển cả nhà') returning id as photo_family \gset
insert into calendar.events (family_id, title, starts_at) values (:'fam', 'Sinh nhật bà', now() + interval '2 days') returning id as ev_family \gset
insert into calendar.events (family_id, title, starts_at, visibility) values (:'fam', 'Hẹn ngân hàng', now() + interval '3 days', 'adults') returning id as ev_adults \gset
insert into notebook.notes (family_id, title) values (:'fam', 'Nhật ký của mẹ') returning id as note_me \gset
select test.ok((select visibility from notebook.notes where id = :'note_me') = 'private', 'nhật ký cá nhân mặc định chỉ mình tôi');
insert into documents.documents (family_id, kind, title, file_ids, is_protected) values (:'fam', 'cccd', 'CCCD của Me', array[:'f_doc']::uuid[], true) returning id as doc_me \gset
update documents.documents set visibility = 'family' where id = :'doc_me';
update people.person_details set visibility = 'family', phone = '0909000111' where id = :'an';
select test.ok(exists (select 1 from core.files where id = :'f_orphan'), 'chủ tệp luôn thấy tệp của mình');

-- ================= TRẺ EM =================
select test.act_as('be', 'aal1');
select test.ok(not exists (select 1 from core.my_permissions(:'fam') where module_key in ('finance','bills','documents','vault','health','assistant')),
  'trẻ em: không có quyền nào ở 6 module khóa cứng');
select test.ok(not exists (select 1 from finance.transactions), 'trẻ em: không đọc được giao dịch (API trực tiếp)');
select test.ok(not exists (select 1 from finance.accounts) and not exists (select 1 from finance.debts) and not exists (select 1 from finance.budgets)
  and not exists (select 1 from finance.categories), 'trẻ em: không đọc được tài khoản, khoản nợ, ngân sách, danh mục');
select test.ok(not exists (select 1 from bills.utility_accounts) and not exists (select 1 from bills.periods), 'trẻ em: không đọc được hóa đơn');
select test.ok(not exists (select 1 from documents.documents) and not exists (select 1 from documents.documents_v), 'trẻ em: không đọc được giấy tờ (kể cả mức Cả nhà)');
select test.ok(not exists (select 1 from health.records) and not exists (select 1 from health.vaccinations) and not exists (select 1 from health.medications),
  'trẻ em: không đọc được hồ sơ sức khỏe');
select test.ok(not exists (select 1 from family_vault.items) and not exists (select 1 from family_vault.keys), 'trẻ em: không đọc được Family Vault');
select test.throws(format($$select finance.overview(%L, %L)$$, :'fam', :'m0'), '42501', 'trẻ em: không gọi được tổng quan tài chính');
select test.throws(format($$select documents.reveal_number(%L)$$, :'doc_me'), '42501', 'trẻ em: không xem được số giấy tờ');
select test.throws(format($$insert into finance.transactions (family_id, kind, amount) values (%L, 'expense', 1000)$$, :'fam'), '42501', 'trẻ em: không ghi được thu chi');
select test.ok(not exists (select 1 from core.files where id in (:'f_receipt', :'f_health', :'f_doc')), 'trẻ em: không thấy ảnh hóa đơn, tệp xét nghiệm, ảnh giấy tờ');
select test.ok(not exists (select 1 from core.files where id = :'f_orphan'), 'trẻ em: không thấy tệp chưa gắn vào bản ghi nào');
select test.ok(exists (select 1 from core.files where id = :'f_photo'), 'trẻ em: thấy ảnh được chia sẻ Cả nhà');
select test.ok(exists (select 1 from album.items where id = :'photo_family'), 'trẻ em: thấy ảnh album Cả nhà');
select test.ok(exists (select 1 from calendar.events where id = :'ev_family'), 'trẻ em: thấy lịch Cả nhà');
select test.ok(not exists (select 1 from calendar.events where id = :'ev_adults'), 'trẻ em: không thấy lịch "Người lớn"');
select test.ok(not exists (select 1 from notebook.notes where id = :'note_me'), 'trẻ em: không thấy nhật ký riêng');
select test.ok(not exists (select 1 from people.person_details where id = :'an'), 'trẻ em: không xem thông tin chi tiết hồ sơ người khác (dù để Cả nhà)');
select test.ok(exists (select 1 from people.persons where id = :'an'), 'trẻ em: vẫn thấy tên, ảnh hồ sơ thành viên');
select test.ok(not exists (select 1 from calendar.agenda(:'fam', current_date, current_date + 7) where title like '%ngân hàng%'), 'trẻ em: lịch tổng hợp không có mục người lớn');
select test.throws(format($$select * from core.member_access(%L)$$, :'fam'), '42501', 'trẻ em: không xem được bảng quyền');
select test.throws(format($$select * from core.permission_audit(%L)$$, :'fam'), '42501', 'trẻ em: không xem được lịch sử quyền');
select test.throws(format($$select core.set_member_permission(%L, %L, 'finance', 'view', 'allow')$$, :'fam', :'u_be'), '42501', 'trẻ em: không tự cấp quyền');

-- ================= KHÁCH =================
select test.act_as('khach', 'aal1');
select test.ok(not exists (select 1 from finance.transactions) and not exists (select 1 from core.files where id in (:'f_receipt', :'f_health', :'f_doc', :'f_photo'))
  and not exists (select 1 from calendar.events) and not exists (select 1 from album.items where id = :'photo_family'), 'khách: không thấy gì khi chưa được chia sẻ');

-- ================= NGƯỜI LỚN KHÁC (em) =================
select test.act_as('em', 'aal1');
select test.ok(exists (select 1 from core.my_permissions(:'fam') where module_key = 'finance' and action = 'summary')
  and exists (select 1 from core.my_permissions(:'fam') where module_key = 'finance' and action = 'create')
  and not exists (select 1 from core.my_permissions(:'fam') where module_key = 'finance' and action in ('edit','delete')),
  'người lớn mặc định: tài chính = tổng quan + xem + thêm, chưa có quản lý');
select test.ok(exists (select 1 from finance.transactions where id = :'tx_adults'), 'người lớn: thấy giao dịch "Người lớn" của người khác');
select test.ok(not exists (select 1 from finance.transactions where id = :'tx_priv'), 'người lớn: KHÔNG thấy giao dịch riêng tư của người khác');
select test.ok(exists (select 1 from core.files where id = :'f_receipt'), 'người lớn: thấy ảnh hóa đơn đi kèm giao dịch được phép xem');
select test.ok(not exists (select 1 from core.files where id in (:'f_health', :'f_orphan')), 'người lớn: không thấy tệp sức khỏe riêng / tệp chưa gắn bản ghi của người khác');
with t as (update finance.transactions set amount = 1 where id = :'tx_adults' returning 1) select test.ok((select count(*) from t) = 0, 'người lớn không có "Quản lý": không sửa được giao dịch của người khác');
reset role;
select sum(amount) as exp_em from finance.transactions where family_id = :'fam' and deleted_at is null and kind = 'expense'
  and occurred_on >= :'m0' and occurred_on < (:'m0'::date + interval '1 month') and (visibility in ('family','adults') or owner_id = :'u_em') \gset
select test.act_as('em', 'aal1'); set role authenticated;
select test.ok((finance.overview(:'fam', :'m0') ->> 'expense')::bigint = :'exp_em'::bigint, 'tổng quan: cộng đúng các khoản được chia sẻ, KHÔNG cộng khoản riêng tư 9 triệu của người khác');
select test.ok(not exists (select 1 from health.records where id = :'rec_priv'), 'người lớn: không thấy hồ sơ sức khỏe riêng của người khác');
select test.ok(not exists (select 1 from notebook.notes where id = :'note_me'), 'người lớn: không thấy nhật ký riêng của người khác');
select test.ok(exists (select 1 from calendar.events where id = :'ev_adults'), 'người lớn: thấy lịch "Người lớn"');
select test.throws(format($$select core.share_record('health.records', %L, %L)$$, :'rec_priv', :'u_em'), '42501', 'không chia sẻ được bản ghi của người khác');
select test.throws(format($$select core.set_member_permission(%L, %L, 'finance', 'edit', 'allow')$$, :'fam', :'u_em'), '42501', 'người lớn: không tự cấp quyền cho mình');

-- Giấy tờ để "Cả nhà" nhưng được bảo vệ: thấy tiêu đề, tệp + số bị khóa đến khi xác thực lại
select test.ok(exists (select 1 from documents.documents where id = :'doc_me'), 'người lớn: thấy tiêu đề giấy tờ được chia sẻ');
select test.ok(not exists (select 1 from core.files where id = :'f_doc'), 'giấy tờ được bảo vệ: chưa xác thực lại thì không mở được tệp');
select test.reauth('em', 'aal1');
select test.ok(exists (select 1 from core.files where id = :'f_doc'), 'giấy tờ được bảo vệ: vừa xác thực lại thì mở được tệp');
select test.act_as('me', 'aal1');
select test.ok(not exists (select 1 from core.files where id = :'f_doc'), 'chủ giấy tờ cũng phải xác thực lại mới mở tệp được bảo vệ');

-- ================= CHIA SẺ RIÊNG & THU HỒI =================
select test.throws(format($$select core.share_record('health.records', %L, %L)$$, :'rec_priv', :'u_be'), '42501', 'không chia sẻ hồ sơ sức khỏe cho trẻ em');
select test.throws(format($$select core.share_record('finance.transactions', %L, %L)$$, :'tx_priv', :'u_be'), '42501', 'không chia sẻ dữ liệu tài chính cho trẻ em');
select core.share_record('health.records', :'rec_priv', :'u_em') as share1 \gset
select test.act_as('em', 'aal1');
select test.ok(exists (select 1 from health.records where id = :'rec_priv'), 'được chia sẻ riêng: người nhận thấy hồ sơ');
select test.ok(exists (select 1 from core.files where id = :'f_health'), 'được chia sẻ riêng: người nhận mở được tệp đính kèm');
select test.ok(exists (select 1 from core.list_shares(:'fam') where id = :'share1' and label = 'Xét nghiệm máu'), 'người nhận thấy mục được chia sẻ trong danh sách');
select test.ok(exists (select 1 from core.notifications where user_id = :'u_em' and kind = 'share' and body not like '%Xét nghiệm%'), 'thông báo chia sẻ không lộ tiêu đề');
select test.throws(format($$select core.revoke_share(%L)$$, :'share1'), '42501', 'người nhận không tự thu hồi thay chủ');
select test.act_as('me', 'aal1');
select core.revoke_share(:'share1');
select test.act_as('em', 'aal1');
select test.ok(not exists (select 1 from health.records where id = :'rec_priv') and not exists (select 1 from core.files where id = :'f_health'),
  'thu hồi xong: người nhận không còn thấy hồ sơ và tệp');

-- ================= QUẢN TRỊ VIÊN =================
select test.act_as('alice', 'aal2');
select test.ok(not exists (select 1 from finance.transactions where id = :'tx_priv'), 'quản trị viên: không đọc được giao dịch riêng tư của người khác');
select test.ok(not exists (select 1 from health.records where id = :'rec_priv'), 'quản trị viên: không đọc được hồ sơ sức khỏe riêng tư');
select test.ok(not exists (select 1 from notebook.notes where id = :'note_me'), 'quản trị viên: không đọc được nhật ký riêng tư');
select test.ok(not exists (select 1 from core.files where id = :'f_health'), 'quản trị viên: không mở được tệp riêng tư của người khác');
select test.throws(format($$select core.set_member_permission(%L, %L, 'finance', 'view', 'allow')$$, :'fam', :'u_be'), '42501', 'quản trị viên: KHÔNG cấp được tài chính cho trẻ em');
select test.throws(format($$select core.set_member_permission(%L, %L, 'health', 'view', 'allow')$$, :'fam', :'u_be'), '42501', 'quản trị viên: KHÔNG cấp được sức khỏe cho trẻ em');
select test.act_as('chu', 'aal2');
select test.throws(format($$select core.set_role_permission(%L, 'child', 'documents', 'view', true)$$, :'fam'), '42501', 'chủ hệ thống: KHÔNG mở được giấy tờ cho vai trò trẻ em');
select test.act_as('alice', 'aal1');
select test.throws(format($$select core.set_member_permission(%L, %L, 'finance', 'edit', 'allow')$$, :'fam', :'u_em'), '42501', 'quản trị chưa đăng nhập 2 lớp: không cấp quyền được');
select test.act_as('alice', 'aal2');
-- Cấp "Quản lý" cho em → sửa được; chặn "Xem chi tiết" → mất chi tiết nhưng còn tổng quan; chặn "Tổng quan" → mất hết
select core.set_member_permission(:'fam', :'u_em', 'finance', 'edit', 'allow');
select test.act_as('em', 'aal1');
select test.ok(exists (select 1 from core.notifications where user_id = :'u_em' and kind = 'role_changed'), 'người được đổi quyền nhận thông báo');
select test.act_as('em', 'aal1');
with t as (update finance.transactions set note = 'Đi chợ (đã sửa)' where id = :'tx_adults' returning 1) select test.ok((select count(*) from t) = 1, 'được cấp "Quản lý": sửa được giao dịch chung');
select test.act_as('alice', 'aal2');
select core.set_member_permission(:'fam', :'u_em', 'finance', 'view', 'deny');
select test.act_as('em', 'aal1');
select test.ok(not exists (select 1 from finance.transactions where id = :'tx_adults'), 'bị chặn "Xem chi tiết": không đọc được từng giao dịch');
select test.ok(not exists (select 1 from core.files where id = :'f_receipt'), 'bị chặn "Xem chi tiết": không mở được ảnh hóa đơn');
select test.ok((finance.overview(:'fam', :'m0') ->> 'expense')::bigint >= 500000, 'bị chặn chi tiết nhưng vẫn xem được tổng quan');
select test.act_as('alice', 'aal2');
select core.set_member_permission(:'fam', :'u_em', 'finance', 'summary', 'deny');
select test.act_as('em', 'aal1');
select test.throws(format($$select finance.overview(%L, %L)$$, :'fam', :'m0'), '42501', 'bị chặn "Tổng quan": không xem được con số tổng');
select test.ok(not exists (select 1 from finance.budgets), 'bị chặn "Tổng quan": không đọc được ngân sách');
select test.act_as('alice', 'aal2');
select core.set_member_permission(:'fam', :'u_em', 'finance', 'summary', null);
select core.set_member_permission(:'fam', :'u_em', 'finance', 'view', null);
select core.set_member_permission(:'fam', :'u_em', 'finance', 'edit', null);
select test.ok(not exists (select 1 from core.member_permissions where user_id = :'u_em'), 'trả về mặc định: xóa hết quyền riêng');

select test.ok((select locked and actions = '{}' from core.member_access(:'fam') where user_id = :'u_be' and module_key = 'finance'),
  'bảng quyền: trẻ em × tài chính = khóa cứng, không quyền nào');
select test.ok((select 'summary' = any(actions) and not ('edit' = any(actions)) from core.member_access(:'fam') where user_id = :'u_em' and module_key = 'finance'),
  'bảng quyền: hiện đúng quyền thực tế của người lớn');
select test.ok((select count(distinct action) from core.permission_audit(:'fam') where action in ('member_permission','share','unshare')) = 3,
  'lịch sử: ghi lại cấp quyền, chia sẻ, thu hồi');
select test.ok(exists (select 1 from core.list_shares(:'fam')) is not null, 'quản trị viên xem được danh sách chia sẻ');

-- Xem số giấy tờ được ghi nhật ký; quản trị viên không thấy tiêu đề giấy tờ người khác đã xem
select test.reauth('me', 'aal1');
select documents.reveal_number(:'doc_me') is null as _ \gset
select test.act_as('alice', 'aal2');
select test.ok(exists (select 1 from core.permission_audit(:'fam') where action = 'reveal' and not (detail ? 'title')), 'lịch sử: ghi lần xem số giấy tờ, không lộ tiêu đề cho quản trị');

-- ================= THÔNG BÁO ĐIỆN THOẠI =================
reset role;
insert into core.push_subscriptions (user_id, endpoint, p256dh, auth_key) values (:'u_me', 'https://push.test/me', 'k', 'a');
update core.notifications set push_state = 'skipped' where push_state = 'pending';
select core.notify(:'u_me', :'fam', 'bill_due', 'Hóa đơn điện 1.250.000đ đến hạn', 'EVN HCM — 1.250.000đ', '/hoa-don', null);
select core.notify(:'u_me', :'fam', 'task', 'Việc hôm nay: Đổ rác', 'Nhớ làm nhé', '/cong-viec', null);
insert into core.notification_prefs (user_id, quiet_start, quiet_end) values (:'u_me', '03:00', '03:01') on conflict (user_id) do update set quiet_start = '03:00', quiet_end = '03:01';
create temp table pushed as select * from core.claim_push_batch(100);
select test.ok((select title = 'Nhà Mình' and body not like '%1.250.000%' from pushed where kind = 'bill_due'), 'thông báo hóa đơn: màn hình khóa không lộ số tiền');
select test.ok((select title like 'Việc hôm nay%' from pushed where kind = 'task'), 'thông báo việc nhà bình thường vẫn hiện nội dung');
