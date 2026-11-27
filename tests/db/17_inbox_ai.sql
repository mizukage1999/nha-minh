-- KIỂM THỬ GIAI ĐOẠN 5: Family Inbox, Trợ lý AI (tắt mặc định, ngân sách, xác nhận chi phí)
select id as fam from core.families limit 1 \gset
select test.ok((select count(*) from core.modules where enabled and phase = 5) = 2, 'bật đủ 2 module Giai đoạn 5');

-- ---------- Inbox ----------
select test.act_as('be', 'aal1'); set role authenticated;
insert into inbox.items (family_id, source, body) values (:'fam', 'giong_noi', 'Mai họp phụ huynh lúc 7 giờ') returning id as ib1 \gset
select test.throws(format($$insert into inbox.items (family_id) values (%L)$$, :'fam'), '23514', 'mục inbox phải có nội dung');
select test.throws(format($$insert into inbox.items (family_id, url) values (%L, 'javascript:alert(1)')$$, :'fam'), '23514', 'chỉ nhận đường dẫn http/https');
select test.act_as('bob', 'aal1');
insert into inbox.items (family_id, body, visibility) values (:'fam', 'Ghi chú riêng của Bob', 'private');
insert into inbox.items (family_id, body) values (:'fam', 'Hóa đơn điện tháng 11 đã về') returning id as ib2 \gset
select test.ok((select count(*) from inbox.items) >= 2, 'người lớn thấy inbox chung');
insert into tasks.tasks (family_id, title, due_on) values (:'fam', 'Họp phụ huynh', current_date + 1) returning id as tk \gset
update inbox.items set status = 'xong', converted_table = 'tasks.tasks', converted_id = :'tk' where id = :'ib1';
select test.ok((select handled_by = test.uid('bob') and handled_at is not null from inbox.items where id = :'ib1'), 'chuyển thành việc: ghi ai xử lý, lúc nào');
select test.throws(format($$update inbox.items set converted_table = 'core.memberships' where id = %L$$, :'ib1'), '22023', 'không chuyển sang bảng lạ');
select test.act_as('be', 'aal1');
select test.ok(not exists (select 1 from inbox.items where body like 'Ghi chú riêng%'), 'trẻ em không thấy mục riêng tư');
update inbox.items set status = 'luu_tru' where id = :'ib2';
select test.ok((select status from inbox.items where id = :'ib2') = 'moi', 'trẻ em không sửa được mục của người khác');
select test.ok((select n from inbox.counts(:'fam') where status = 'xong') = 1, 'đếm theo trạng thái');

-- ---------- AI: tắt mặc định ----------
select test.act_as('chu', 'aal2');
select test.ok(not (select enabled from ai.status(:'fam')), 'AI tắt mặc định');
select test.ok((select reason from ai.status(:'fam')) = 'Trợ lý AI đang tắt', 'giải thích vì sao chưa dùng được');
select test.throws(format($$select * from ai.reserve(%L, 'chat', 100, 200, false, 1)$$, :'fam'), '42501', 'AI tắt: không giữ chỗ, không phát sinh chi phí');

-- Chỉ chủ hệ thống (2 lớp) cấu hình
select test.act_as('alice', 'aal2');
select test.throws(format($$select ai.save_settings(%L, '{"enabled":true,"provider":"openai","model":"x","monthly_budget_usd":5}')$$, :'fam'), '42501', 'quản trị viên không bật AI được');
select test.act_as('chu', 'aal1');
select test.throws(format($$select ai.save_settings(%L, '{"enabled":true,"provider":"openai","model":"x","monthly_budget_usd":5}')$$, :'fam'), '42501', 'chủ hệ thống chưa 2 lớp: không cấu hình được');
select test.act_as('chu', 'aal2');
select test.throws(format($$select ai.save_settings(%L, '{"enabled":true,"provider":"openai","model":"m","monthly_budget_usd":0}')$$, :'fam'), '23514', 'không bật AI khi ngân sách = 0');
select ai.save_settings(:'fam', '{"enabled":true,"provider":"openai","model":"gpt-x","price_in_per_mtok":1,"price_out_per_mtok":4,"monthly_budget_usd":0.01,"per_request_max_usd":0.005,"daily_requests_per_user":3,"max_output_tokens":500,"allowed_roles":["owner"]}');
select test.ok(exists (select 1 from core.activity_log where action = 'ai_settings'), 'thay đổi cấu hình AI ghi nhật ký');
select test.ok((select can_use from ai.status(:'fam')), 'chủ hệ thống dùng được sau khi bật');

-- Ước tính: (1000 × 1 + 500 × 4) / 1e6 = 0.003 USD
select test.throws(format($$select * from ai.reserve(%L, 'chat', 1000, 500, false, 0.002)$$, :'fam'), '22023', 'ước tính cao hơn mức người dùng đã xác nhận → phải xác nhận lại');
select test.throws(format($$select * from ai.reserve(%L, 'chat', 4000, 500, false, 1)$$, :'fam'), '22023', 'vượt mức tối đa mỗi lần');
select test.throws(format($$select * from ai.reserve(%L, 'ocr', 100, 100, true, 1)$$, :'fam'), '42501', 'chưa cho phép gửi ảnh');
select usage_id as u1, est_cost_usd as e1 from ai.reserve(:'fam', 'chat', 1000, 500, false, 0.003) \gset
select test.ok(:'e1'::numeric = 0.003, 'ước tính đúng theo giá chủ hệ thống nhập');
select usage_id as u2 from ai.reserve(:'fam', 'chat', 1000, 500, false, 0.003) \gset
select usage_id as u3 from ai.reserve(:'fam', 'chat', 1000, 500, false, 0.003) \gset
select test.throws(format($$select * from ai.reserve(%L, 'chat', 10, 10, false, 1)$$, :'fam'), '42501', 'đạt giới hạn lượt/ngày');
reset role;
select test.ok(ai.finalize(:'u1', 800, 300, true) = 0.002, 'chi phí thật tính theo token thật');
update ai.settings set daily_requests_per_user = 10 where family_id = :'fam';
select test.act_as('chu', 'aal2'); set role authenticated;
select test.throws(format($$select * from ai.reserve(%L, 'chat', 1000, 500, false, 0.003)$$, :'fam'), '42501', 'không vượt ngân sách tháng (tính cả lượt đang giữ chỗ)');
reset role;
select ai.finalize(:'u2', 1000, 500, true);
select test.ok(exists (select 1 from core.notifications where kind = 'ai_budget'), 'báo quản trị khi dùng 80% ngân sách');
select test.ok(ai.expire_reservations() = 0, 'lượt mới giữ chỗ chưa hết hạn');
update ai.usage set created_at = now() - interval '11 minutes' where id = :'u3';
select test.ok(ai.expire_reservations() = 1, 'lượt bỏ dở quá 10 phút hết hạn, không tính tiền');

select test.act_as('bob', 'aal1'); set role authenticated;
select test.ok(not (select can_use from ai.status(:'fam')), 'vai trò chưa được cho phép thì không dùng AI');
select test.throws(format($$select ai.finalize(%L, 1, 1, true)$$, :'u1'), '42501', 'người dùng không tự ghi chi phí');
select test.ok(not exists (select 1 from ai.usage where user_id <> test.uid('bob')), 'chỉ thấy lượt dùng AI của chính mình');
select test.throws($$update ai.settings set enabled = false$$, '42501', 'không sửa cấu hình AI trực tiếp');
reset role;
