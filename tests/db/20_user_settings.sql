-- KIỂM THỬ: tùy chỉnh trang chính & thanh dưới
select test.act_as('bob', 'aal1'); set role authenticated;
insert into core.user_settings (home_blocks, bottom_nav) values ('{loi_chao,the_thong_tin,hom_nay}', '{/,/the-thong-tin,/lich,/mua-sam}');
select test.ok((select cardinality(home_blocks) from core.user_settings) = 3, 'lưu được thứ tự khối trên trang chính');
select test.throws($$update core.user_settings set bottom_nav = '{/,/a,/b,/c,/d}'$$, '23514', 'thanh dưới tối đa 4 mục');
select test.throws($$update core.user_settings set home_blocks = '{"<script>"}'$$, '23514', 'chặn giá trị lạ');
select test.act_as('be', 'aal1');
select test.ok(not exists (select 1 from core.user_settings), 'không thấy tùy chỉnh của người khác');
update core.user_settings set home_blocks = '{}';
select test.act_as('bob', 'aal1');
select test.ok((select cardinality(home_blocks) from core.user_settings) = 3, 'không sửa được tùy chỉnh của người khác');
reset role;
