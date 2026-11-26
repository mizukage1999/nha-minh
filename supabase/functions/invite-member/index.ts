// Mời thành viên mới. Chỉ quản trị viên (phiên 2 lớp). Lời mời chỉ cấp vai trò adult / child / guest.
import { adminClient, findUserByEmail, handle, HttpError, json, userClient, whoami } from '../_shared/common.ts';

const ROLES = new Set(['adult', 'child', 'guest']);

Deno.serve(handle(async (req) => {
  const body = await req.json().catch(() => ({}));
  const email = String(body.email ?? '').trim().toLowerCase();
  const displayName = String(body.display_name ?? '').trim();
  const role = String(body.role ?? '');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new HttpError(400, 'Email không hợp lệ');
  if (displayName.length < 1 || displayName.length > 100) throw new HttpError(400, 'Tên hiển thị 1–100 ký tự');
  if (!ROLES.has(role)) throw new HttpError(400, 'Vai trò không hợp lệ');

  const me = await whoami(userClient(req));
  if (!me.membership || me.membership.status !== 'active' || !['owner', 'admin'].includes(me.membership.role)) {
    throw new HttpError(403, 'Chỉ quản trị viên được mời thành viên');
  }
  if (me.aal !== 'aal2') throw new HttpError(403, 'Cần xác thực 2 lớp trước khi mời thành viên');

  const admin = adminClient();
  const redirectTo = `${Deno.env.get('APP_URL') ?? ''}/chap-nhan-loi-moi`;
  let user = await findUserByEmail(admin, email);
  if (!user) {
    const { data, error } = await admin.auth.admin.inviteUserByEmail(email, { redirectTo, data: { display_name: displayName } });
    if (error) throw new HttpError(400, `Không gửi được thư mời: ${error.message}`);
    user = data.user;
  }

  const { data: membershipId, error } = await admin.schema('core').rpc('create_invitation', {
    p_inviter: me.user_id, p_family: me.membership.family_id, p_user: user!.id, p_display_name: displayName, p_role: role,
  });
  if (error) throw new HttpError(400, error.message);
  return json({ ok: true, membership_id: membershipId, email_sent: true });
}));
