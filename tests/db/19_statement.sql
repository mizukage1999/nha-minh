-- KIỂM THỬ: nhập sao kê ngân hàng
select id as fam from core.families limit 1 \gset
select test.act_as('bob', 'aal1'); set role authenticated;
select id as bank from finance.accounts where name = 'Vietcombank' limit 1 \gset
select * from finance.import_statement(:'bank', '[
  {"date":"2026-11-27","amount":-45000,"description":"PHO BO THANH TOAN QR","external_id":"ref:5213.A"},
  {"date":"2026-11-26","amount":15000000,"description":"LUONG THANG 11","external_id":"ref:5212.B"},
  {"date":"2026-11-26","amount":-890000,"description":"Sua Meiji","external_id":"h:abc"}]', 'saoke.csv') \gset
select test.ok(:inserted = 3 and :duplicates = 0, 'nhập 3 dòng sao kê');
select test.ok((select count(*) from finance.transactions where import_id = :'import_id' and source = 'import') = 3, 'giao dịch gắn với lần nhập');
select test.ok((select kind from finance.transactions where external_id = 'ref:5212.B') = 'income', 'số dương là khoản thu');
select test.ok((select category_id from finance.transactions where external_id = 'ref:5213.A') =
  (select id from finance.categories where family_id = :'fam' and system_key = 'an_uong'), 'tự gợi ý danh mục theo các lần ghi trước (phở → Ăn uống)');
select * from finance.import_statement(:'bank', '[
  {"date":"2026-11-27","amount":-45000,"description":"PHO BO THANH TOAN QR","external_id":"ref:5213.A"},
  {"date":"2026-11-28","amount":-30000,"description":"Gui xe","external_id":"h:def"}]', 'saoke-2.csv') \gset
select test.ok(:inserted = 1 and :duplicates = 1, 'nhập lại tệp chồng ngày: bỏ qua dòng đã có, không trùng');
select test.throws(format($$select * from finance.import_statement(%L, '[{"date":"2026-11-27","amount":0,"description":"x","external_id":"z"}]')$$, :'bank'), '22023', 'từ chối dòng số tiền 0');
select test.throws(format($$select * from finance.import_statement(%L, '[]')$$, :'bank'), '22023', 'từ chối tệp rỗng');
select test.act_as('be', 'aal1');
select test.throws(format($$select * from finance.import_statement(%L, '[{"date":"2026-11-27","amount":-1000,"description":"x","external_id":"q"}]')$$, :'bank'), null, 'trẻ em không nhập sao kê');
select test.act_as('bob', 'aal1');
select test.ok(exists (select 1 from finance.imports where id = :'import_id'), 'lịch sử các lần nhập');
reset role;
select test.ok(exists (select 1 from core.activity_log where action = 'import' and module = 'finance'), 'nhập sao kê ghi nhật ký');
