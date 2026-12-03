-- =====================================================================
-- Migration 0018 · LIÊN KẾT TÀI KHOẢN ↔ HỒ SƠ THÀNH VIÊN
-- Vá: người có quyền sửa hồ sơ tự gán persons.user_id = mình → trở thành "chính chủ" hồ sơ đó
--     → đọc được thông tin chi tiết riêng tư (điện thoại, địa chỉ…) của người khác.
-- Nay chỉ QUẢN TRỊ VIÊN (đăng nhập 2 lớp) mới liên kết / đổi liên kết; mỗi người tự tạo hồ sơ của chính mình
-- khi chưa có; người được liên kết tự gỡ được. Mọi thay đổi ghi nhật ký và báo cho người được liên kết.
-- =====================================================================

create or replace function people.guard_user_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_old uuid := case when tg_op = 'UPDATE' then old.user_id end;
begin
  if new.user_id is not distinct from v_old then return new; end if;
  if auth.uid() is null then return new; end if;                      -- tác vụ hệ thống / khôi phục
  if core.is_admin(new.family_id) then
    if new.user_id is not null and not exists (select 1 from core.memberships m where m.family_id = new.family_id
                                                and m.user_id = new.user_id and m.status in ('active','invited','suspended')) then
      raise exception 'Tài khoản này không thuộc gia đình' using errcode = '22023';
    end if;
  elsif tg_op = 'INSERT' and new.user_id = auth.uid() then
    null;                                                                -- tự tạo hồ sơ của chính mình
  elsif tg_op = 'UPDATE' and new.user_id is null and v_old = auth.uid() then
    null;                                                                -- tự gỡ liên kết của mình
  else
    raise exception 'Chỉ quản trị viên (đăng nhập 2 lớp) mới liên kết tài khoản với hồ sơ' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' then
    perform core.write_log(new.family_id, 'link_account', 'people', 'people.persons', new.id,
      jsonb_build_object('from', v_old, 'to', new.user_id));
    if new.user_id is not null and new.user_id <> auth.uid() then
      perform core.notify(new.user_id, new.family_id, 'security', 'Tài khoản của bạn được liên kết với một hồ sơ',
        'Quản trị viên đã liên kết tài khoản của bạn với hồ sơ "' || new.full_name || '".', '/thanh-vien/' || new.id, null);
    end if;
  end if;
  return new;
end $$;
revoke execute on function people.guard_user_link() from public, anon, authenticated;
drop trigger if exists persons_guard_user_link on people.persons;
create trigger persons_guard_user_link before insert or update of user_id on people.persons
  for each row execute function people.guard_user_link();

-- Tài khoản chưa gắn hồ sơ nào (để quản trị viên chọn khi liên kết).
create or replace function people.unlinked_accounts(p_family uuid)
returns table (user_id uuid, display_name text, role_key text)
language plpgsql stable security definer set search_path = '' as $$
begin
  if not core.is_admin(p_family) then raise exception 'Chỉ quản trị viên' using errcode = '42501'; end if;
  return query select m.user_id, m.display_name, m.role_key from core.memberships m
  where m.family_id = p_family and m.status in ('active','invited','suspended')
    and not exists (select 1 from people.persons p where p.family_id = p_family and p.user_id = m.user_id and p.deleted_at is null)
  order by m.display_name;
end $$;
grant execute on function people.unlinked_accounts(uuid) to authenticated;
