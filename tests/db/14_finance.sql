-- KIỂM THỬ GIAI ĐOẠN 2: tài chính, hóa đơn, mua sắm, thông báo đẩy
select id as fam from core.families limit 1 \gset
select test.ok((select count(*) from finance.categories where family_id = :'fam') >= 20, 'gia đình mới có sẵn danh mục thu chi mặc định');
select id as c_an from finance.categories where family_id = :'fam' and system_key = 'an_uong' \gset
select id as c_luong from finance.categories where family_id = :'fam' and system_key = 'luong' \gset
select date_trunc('month', current_date)::date as m0 \gset

-- ---------- Tài khoản & giao dịch ----------
select test.act_as('chu', 'aal2'); set role authenticated;
insert into finance.accounts (family_id, name, kind, opening_balance) values (:'fam', 'Tiền mặt', 'cash', 1000000) returning id as acc \gset
insert into finance.accounts (family_id, name, kind) values (:'fam', 'Vietcombank', 'bank') returning id as bank \gset

select test.act_as('bob', 'aal1');
insert into finance.transactions (family_id, kind, amount, account_id, category_id, note, client_op_id, source)
values (:'fam', 'expense', 45000, :'acc', :'c_an', 'phở bò sáng', '00000000-0000-0000-0000-0000000000a1', 'offline');
select test.throws(format($$insert into finance.transactions (family_id, kind, amount, account_id, category_id, client_op_id)
  values (%L, 'expense', 45000, %L, %L, '00000000-0000-0000-0000-0000000000a1')$$, :'fam', :'acc', :'c_an'), '23505',
  'đồng bộ offline gửi lại lần 2 không bị ghi trùng');
select test.throws(format($$insert into finance.transactions (family_id, kind, amount, account_id, category_id) values (%L, 'income', 1000, %L, %L)$$,
  :'fam', :'acc', :'c_an'), '23514', 'danh mục chi không dùng cho khoản thu');
select test.throws(format($$insert into finance.transactions (family_id, kind, amount, account_id) values (%L, 'expense', 0, %L)$$, :'fam', :'acc'),
  '23514', 'số tiền phải lớn hơn 0');
select test.throws(format($$insert into finance.transactions (family_id, kind, amount, account_id, to_account_id) values (%L, 'transfer', 1000, %L, %L)$$,
  :'fam', :'acc', :'acc'), '23514', 'chuyển khoản phải giữa 2 tài khoản khác nhau');
insert into finance.transactions (family_id, kind, amount, account_id, to_account_id) values (:'fam', 'transfer', 200000, :'acc', :'bank');
insert into finance.transactions (family_id, kind, amount, account_id, category_id, note) values (:'fam', 'expense', 60000, :'acc', :'c_an', 'phở gà trưa');
insert into finance.transactions (family_id, kind, amount, category_id, note, visibility) values (:'fam', 'expense', 300000, :'c_an', 'quà riêng của Bob', 'private') returning id as bob_priv \gset

select test.act_as('chu', 'aal2');
select test.ok(not exists (select 1 from finance.transactions where id = :'bob_priv'), 'quản trị viên không thấy khoản chi riêng tư của người khác');
select test.ok((select balance from finance.account_balances(:'fam') where name = 'Tiền mặt') = 695000, 'số dư tiền mặt: 1.000.000 − 45.000 − 200.000 − 60.000');
select test.ok((select balance from finance.account_balances(:'fam') where name = 'Vietcombank') = 200000, 'số dư ngân hàng nhận chuyển khoản');
select test.ok((select expense from finance.summary(:'fam', :'m0', (:'m0'::date + 40), 'month') limit 1) = 105000,
  'tổng chi tháng (không tính chuyển khoản, không tính khoản riêng tư người khác)');
select test.ok((select category_id from finance.suggest_category(:'fam', 'ăn phở tối') limit 1) = :'c_an', 'gợi ý danh mục từ ghi chú cũ, không cần AI');

select test.act_as('be', 'aal1');
select test.ok(not exists (select 1 from finance.transactions), 'con không xem được thu chi');
select test.throws(format($$insert into finance.transactions (family_id, kind, amount) values (%L, 'expense', 1000)$$, :'fam'), '42501', 'con không ghi được thu chi');
select test.act_as('khach', 'aal1');
select test.ok(not exists (select 1 from finance.accounts), 'khách không xem được tài khoản');
select test.act_as('nguoila', 'aal2');
select test.ok(not exists (select 1 from finance.categories), 'người ngoài không thấy gì');

-- ---------- So sánh tháng & khoản tăng bất thường ----------
reset role;
insert into finance.transactions (family_id, owner_id, created_by, kind, amount, occurred_on, category_id, note)
select :'fam', test.uid('chu'), test.uid('chu'), 'expense', 1000000, (:'m0'::date - make_interval(months => g))::date + 5, :'c_an', 'ăn tháng trước'
from generate_series(1, 3) g;
insert into finance.transactions (family_id, owner_id, created_by, kind, amount, occurred_on, category_id, note)
values (:'fam', test.uid('chu'), test.uid('chu'), 'expense', 2000000, :'m0'::date + 1, :'c_an', 'tiệc');
select test.act_as('chu', 'aal2'); set role authenticated;
select test.ok((select is_spike and avg_3m = 1000000 from finance.month_compare(:'fam', :'m0') where category_id = :'c_an'),
  'phát hiện chi ăn uống tăng bất thường so với trung bình 3 tháng');

-- ---------- Ngân sách ----------
insert into finance.budgets (family_id, category_id, amount) values (:'fam', :'c_an', 1500000);
select test.ok((select spent from finance.budget_status(:'fam', :'m0') where category_id = :'c_an') = 2105000, 'ngân sách tính đúng số đã chi trong tháng');

-- ---------- Định kỳ ----------
insert into finance.recurring (family_id, kind, title, amount, category_id, account_id, frequency, next_due, auto_create)
values (:'fam', 'expense', 'Tiền nhà', 5000000, null, :'bank', 'monthly', current_date - 1, false) returning id as rec_confirm \gset
insert into finance.recurring (family_id, kind, title, amount, category_id, account_id, frequency, next_due, auto_create)
values (:'fam', 'income', 'Lương', 15000000, :'c_luong', :'bank', 'monthly', (current_date - interval '2 months')::date, true);
reset role;
select test.ok(finance.process_recurring() = 3, 'khoản tự động: bù đủ 3 kỳ đã đến hạn');
select test.ok(exists (select 1 from core.notifications where kind = 'recurring_due' and user_id = test.uid('chu')),
  'khoản cần xác nhận: chỉ nhắc, không tự ghi');
select test.ok(not exists (select 1 from finance.transactions where source_ref = :'rec_confirm'), 'chưa xác nhận thì chưa ghi');
select test.act_as('chu', 'aal2'); set role authenticated;
select finance.confirm_recurring(:'rec_confirm', 4800000);
select test.ok((select amount from finance.transactions where source_ref = :'rec_confirm') = 4800000, 'xác nhận với số tiền thực tế');
select test.ok((select next_due from finance.recurring where id = :'rec_confirm') = (current_date - 1 + interval '1 month')::date, 'chuyển sang kỳ sau');

-- ---------- Nợ ----------
insert into finance.debts (family_id, direction, counterparty, principal) values (:'fam', 'borrowed', 'Chị Hai', 5000000) returning id as debt \gset
select finance.record_debt_payment(:'debt', 2000000, current_date, :'bank', null);
select test.ok(exists (select 1 from finance.transactions t join finance.categories c on c.id = t.category_id
  where t.source_ref = :'debt' and c.system_key = 'tra_no' and t.amount = 2000000), 'trả nợ tạo khoản chi "Trả nợ"');
select test.throws(format($$select finance.record_debt_payment(%L, 4000000)$$, :'debt'), '22023', 'không trả vượt số còn nợ');
select test.ok((select debts_owed from finance.net_worth(:'fam')) = 3000000, 'giá trị ròng tính đúng số còn nợ');
select finance.record_debt_payment(:'debt', 3000000);
select test.ok((select status from finance.debts where id = :'debt') = 'closed', 'trả đủ thì khoản nợ tự đóng');

-- ---------- Hóa đơn ----------
insert into bills.utility_accounts (family_id, kind, name, provider, due_day) values (:'fam', 'dien', 'Điện nhà', 'EVN HCMC', 20) returning id as ua \gset
insert into bills.periods (family_id, utility_id, period_month, amount, due_date)
select :'fam', :'ua', (:'m0'::date - make_interval(months => g))::date, 500000, (:'m0'::date - make_interval(months => g))::date + 19 from generate_series(1, 3) g;
insert into bills.periods (family_id, utility_id, period_month, amount, usage, due_date) values (:'fam', :'ua', :'m0', 800000, 312, current_date + 3) returning id as bp \gset
select test.throws(format($$insert into bills.periods (family_id, utility_id, period_month, amount) values (%L, %L, %L, 1)$$, :'fam', :'ua', :'m0'),
  '23505', 'một tháng chỉ một hóa đơn cho mỗi khoản');
select test.ok((select is_spike and change_pct = 60 from bills.period_trends(:'fam') where period_id = :'bp'), 'tiền điện tăng 60% so với trung bình 3 tháng → cảnh báo');
reset role;
select test.ok(bills.queue_due_reminders() >= 2, 'nhắc hóa đơn sắp đến hạn');
select test.ok(exists (select 1 from core.notifications where kind = 'bill_due' and user_id = test.uid('bob')), 'người lớn nhận nhắc hóa đơn');
select test.ok(not exists (select 1 from core.notifications where kind = 'bill_due' and user_id in (test.uid('be'), test.uid('khach'))), 'con & khách không nhận nhắc hóa đơn');
select test.act_as('chu', 'aal2'); set role authenticated;
select bills.mark_paid(:'bp', :'acc', current_date) as bill_tx \gset
select test.ok(exists (select 1 from finance.transactions t join finance.categories c on c.id = t.category_id
  where t.id = :'bill_tx' and c.system_key = 'dien_nuoc' and t.amount = 800000), 'thanh toán hóa đơn tự ghi khoản chi');
select test.throws(format($$select bills.mark_paid(%L, %L)$$, :'bp', :'acc'), '22023', 'không thanh toán một kỳ hai lần');

-- ---------- Mua sắm ----------
insert into shopping.lists (family_id, name) values (:'fam', 'Đi siêu thị cuối tuần') returning id as list \gset
insert into shopping.items (family_id, list_id, name, quantity, unit, expected_price, for_baby) values
  (:'fam', :'list', 'Sữa Meiji', 2, 'hộp', 900000, true), (:'fam', :'list', 'Tã Bobby', 1, 'bịch', 300000, true),
  (:'fam', :'list', 'Nước rửa chén', 1, 'chai', 40000, false);
select test.act_as('be', 'aal1');
select test.ok((select count(*) from shopping.items) = 3, 'con xem được danh sách mua sắm chung');
update shopping.items set assigned_to = test.uid('be') where name = 'Nước rửa chén';
select test.ok((select assigned_to from shopping.items where name = 'Nước rửa chén') = test.uid('be'), 'con nhận việc đi mua được');
select test.throws(format($$select shopping.mark_bought(array[(select id from shopping.items where name = 'Nước rửa chén')], array[38000::bigint], %L)$$, :'acc'),
  '42501', 'con không ghi khoản chi vào tài chính được');
select shopping.mark_bought(array[(select id from shopping.items where name = 'Nước rửa chén')], array[38000::bigint]);
select test.ok((select bought from shopping.items where name = 'Nước rửa chén'), 'con đánh dấu đã mua được (không ghi chi)');
select test.act_as('bob', 'aal1');
select shopping.mark_bought((select array_agg(id order by name) from shopping.items where for_baby), array[880000, 310000]::bigint[], :'acc') as shop_tx \gset
select test.ok(exists (select 1 from finance.transactions t join finance.categories c on c.id = t.category_id
  where t.id = :'shop_tx' and c.system_key = 'con_cai' and t.amount = 1190000), 'đồ cho bé → khoản chi "Cho bé" đúng tổng giá thực tế');
select test.ok((select unit_price from shopping.price_history(:'fam', 'sữa meiji') limit 1) = 440000, 'lịch sử giá theo đơn vị');

-- ---------- Thùng rác dùng chung ----------
select core.trash_rows('shopping.lists', array[:'list']::uuid[]);
select test.ok(not exists (select 1 from shopping.items where list_id = :'list'), 'xóa danh sách kéo theo các món');
select test.act_as('chu', 'aal2');
select core.restore_from_trash('shopping.lists', array[:'list']::uuid[]);
select test.ok((select count(*) from shopping.items where list_id = :'list') = 3, 'khôi phục danh sách kèm đủ các món');
select test.throws(format($$select core.trash_rows('people.persons', array[%L]::uuid[])$$, gen_random_uuid()), '22023', 'hồ sơ phải xóa bằng chức năng riêng');
select test.act_as('be', 'aal1');
select test.throws(format($$select core.trash_rows('finance.accounts', array[%L]::uuid[])$$, :'acc'), '42501', 'con không xóa được tài khoản');

-- ---------- Thông báo đẩy ----------
select test.act_as('bob', 'aal1');
select core.save_push_subscription('https://fcm.googleapis.com/fcm/send/abc', 'key', 'auth', 'Android · Chrome');
select test.throws($$select core.save_push_subscription('http://insecure', 'k', 'a', 'x')$$, '23514', 'chỉ nhận địa chỉ đẩy https');
select test.throws($$select * from core.claim_push_batch()$$, '42501', 'giao diện không tự lấy lô thông báo để đẩy');
select core.set_notification_prefs(true, '00:00', '00:01', array['bill_due']);
reset role;
select test.ok(core.in_quiet_hours('22:00', '06:30', '2026-11-26 23:30+07') and not core.in_quiet_hours('22:00', '06:30', '2026-11-26 12:00+07'),
  'giờ yên lặng vắt qua nửa đêm');
select count(*) as n_claim from core.claim_push_batch(500) where user_id = test.uid('bob') \gset
select test.ok(:n_claim >= 1, 'lấy được thông báo cần đẩy cho người đã bật');
select test.ok(not exists (select 1 from core.notifications where user_id = test.uid('bob') and kind = 'bill_due' and push_state = 'pending'),
  'loại thông báo đã tắt thì không đẩy');
select test.ok(not exists (select 1 from core.notifications where user_id = test.uid('be') and push_state = 'pending'),
  'người chưa bật thông báo trên thiết bị nào thì bỏ qua');
select id as sub from core.push_subscriptions where user_id = test.uid('bob') \gset
select core.record_push_result((select id from core.notifications where user_id = test.uid('bob') limit 1), :'sub', false, '410 Gone', true);
select test.ok(not exists (select 1 from core.push_subscriptions where id = :'sub'), 'thiết bị hết hạn đăng ký thì tự gỡ');
select test.ok(exists (select 1 from core.notification_deliveries where status = 'failed'), 'lưu lịch sử gửi thất bại');
