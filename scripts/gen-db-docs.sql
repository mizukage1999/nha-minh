-- Sinh docs/DATABASE-COLUMNS.md từ database thật:
--   psql -At -v schemas="$(cat scripts/app-schemas.txt)" -f scripts/gen-db-docs.sql > docs/DATABASE-COLUMNS.md
select '# Cấu trúc database — chi tiết từng cột' || E'\n\n' ||
       '_Tự sinh từ migration bằng scripts/gen-db-docs.sql. Không sửa tay._' || E'\n';
select E'\n## ' || c.table_schema || '.' || c.table_name || E'\n\n| Cột | Kiểu | Bắt buộc | Mặc định |\n| --- | --- | --- | --- |\n' ||
       string_agg(format('| %s | %s | %s | %s |', c.column_name, c.data_type, case when c.is_nullable = 'NO' then 'có' else '' end,
                         coalesce(replace(left(c.column_default, 40), '|', '\|'), '')), E'\n' order by c.ordinal_position)
from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
where c.table_schema = any(string_to_array(:'schemas', ' ')) and t.table_type = 'BASE TABLE'
group by c.table_schema, c.table_name order by c.table_schema, c.table_name;
