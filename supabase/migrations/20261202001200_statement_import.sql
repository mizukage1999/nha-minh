-- =====================================================================
-- Migration 0012 · Nhập sao kê ngân hàng (CSV) vào Tài chính
--   Tệp được đọc trên máy người dùng; database chỉ nhận các dòng đã tách (ngày, số tiền, nội dung, mã dòng).
--   Không kết nối ngân hàng, không cần mật khẩu / OTP. Nhập lại cùng tệp không bị trùng (account_id + external_id).
-- =====================================================================
create table finance.imports (
  id uuid primary key default gen_random_uuid(),
  family_id uuid not null references core.families(id) on delete cascade,
  account_id uuid not null references finance.accounts(id),
  file_name text check (char_length(file_name) <= 255),
  rows_total integer not null, rows_inserted integer not null, rows_duplicate integer not null,
  date_from date, date_to date,
  created_by uuid not null default auth.uid() references auth.users(id),
  created_at timestamptz not null default now()
);
alter table finance.imports enable row level security;
create policy imports_read on finance.imports for select to authenticated using (core.can(family_id, 'finance', 'view'));
grant select on finance.imports to authenticated;
grant all on finance.imports to service_role;

alter table finance.transactions add column import_id uuid references finance.imports(id) on delete set null;

-- p_rows: [{date, amount (âm = chi, dương = thu), description, external_id}]
create or replace function finance.import_statement(p_account uuid, p_rows jsonb, p_file_name text default null)
returns table (import_id uuid, inserted integer, duplicates integer)
language plpgsql security definer set search_path = '' as $$
declare a record; v_id uuid; v_ins int := 0; v_total int; r jsonb; v_amt bigint; v_kind text; v_note text; v_cat uuid; v_new uuid;
begin
  select * into a from finance.accounts where id = p_account and deleted_at is null;
  if a.id is null or not core.row_visible(a.family_id, a.owner_id, a.visibility, 'finance') then raise exception 'Không tìm thấy tài khoản' using errcode = 'P0002'; end if;
  if not core.can(a.family_id, 'finance', 'create') then raise exception 'Không có quyền ghi thu chi' using errcode = '42501'; end if;
  v_total := jsonb_array_length(coalesce(p_rows, '[]'));
  if v_total = 0 or v_total > 3000 then raise exception 'Mỗi lần nhập 1–3000 dòng' using errcode = '22023'; end if;
  insert into finance.imports (family_id, account_id, file_name, rows_total, rows_inserted, rows_duplicate, created_by)
  values (a.family_id, a.id, left(p_file_name, 255), v_total, 0, 0, auth.uid()) returning id into v_id;
  for r in select * from jsonb_array_elements(p_rows) loop
    v_amt := (r ->> 'amount')::bigint;
    if v_amt is null or v_amt = 0 or (r ->> 'date') is null or coalesce(r ->> 'external_id', '') = '' then
      raise exception 'Dòng không hợp lệ: %', left(r::text, 200) using errcode = '22023'; end if;
    v_kind := case when v_amt < 0 then 'expense' else 'income' end;
    v_note := left(coalesce(r ->> 'description', ''), 500);
    select s.category_id into v_cat from finance.suggest_category(a.family_id, v_note, v_kind) s order by s.score desc limit 1;
    insert into finance.transactions (family_id, owner_id, visibility, kind, amount, occurred_on, account_id, category_id, note, source, external_id, import_id, created_by)
    values (a.family_id, auth.uid(), a.visibility, v_kind, abs(v_amt), (r ->> 'date')::date, a.id, v_cat, nullif(v_note, ''), 'import', left(r ->> 'external_id', 120), v_id, auth.uid())
    on conflict (account_id, external_id) where external_id is not null do nothing
    returning id into v_new;
    if v_new is not null then v_ins := v_ins + 1; v_new := null; end if;
    v_cat := null;
  end loop;
  update finance.imports set rows_inserted = v_ins, rows_duplicate = v_total - v_ins,
    date_from = (select min((x ->> 'date')::date) from jsonb_array_elements(p_rows) x),
    date_to = (select max((x ->> 'date')::date) from jsonb_array_elements(p_rows) x)
  where id = v_id;
  perform core.write_log(a.family_id, 'import', 'finance', 'finance.imports', v_id, jsonb_build_object('rows', v_total, 'inserted', v_ins));
  return query select v_id, v_ins, v_total - v_ins;
end $$;
grant execute on function finance.import_statement(uuid, jsonb, text) to authenticated;

-- Gợi ý danh mục so khớp KHÔNG DẤU: sao kê ngân hàng thường viết "PHO BO" thay cho "phở bò".
-- Bỏ qua các từ chung của ngân hàng (thanh toán, chuyển khoản, QR…) để không gợi ý sai.
create or replace function finance.suggest_category(p_family uuid, p_note text, p_kind text default 'expense')
returns table (category_id uuid, score integer)
language sql stable security invoker set search_path = '' as $$
  with words as (select distinct w from regexp_split_to_table(core.fold(p_note), '[^[:alnum:]]+') w
                 where length(w) >= 2 and w not in ('thanh','toan','chuyen','khoan','tien','qr','tai','tu','den','cho','ck','tt','gd','ft','ibft','napas','mbvcb','vcb','the','pos','den','va','cua'))
  select t.category_id, count(*)::integer
  from finance.transactions t, words
  where t.family_id = p_family and t.kind = p_kind and t.category_id is not null
    and core.fold(t.note) ~ ('(^|[^[:alnum:]])' || words.w || '($|[^[:alnum:]])')
    and t.occurred_on > (now() - interval '1 year')::date
  group by t.category_id order by 2 desc limit 3
$$;
