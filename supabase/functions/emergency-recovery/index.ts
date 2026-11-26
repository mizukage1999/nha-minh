// Thực hiện yêu cầu khôi phục khẩn cấp SAU khi đã chờ đủ 48 giờ mà chủ tài khoản không hủy.
// Chỉ người đã gửi yêu cầu gọi được. Kết quả: gỡ 2 lớp của chủ tài khoản và gửi email đặt lại mật khẩu
// tới CHÍNH email của chủ tài khoản — người gửi yêu cầu không bao giờ nhận được mật khẩu hay quyền truy cập.
import { adminClient, handle, HttpError, json, removeAllFactors, userClient, whoami } from '../_shared/common.ts';

Deno.serve(handle(async (req) => {
  const body = await req.json().catch(() => ({}));
  const requestId = String(body.request_id ?? '');
  if (!/^[0-9a-f-]{36}$/.test(requestId)) throw new HttpError(400, 'Mã yêu cầu không hợp lệ');

  const me = await whoami(userClient(req));
  if (me.aal !== 'aal2') throw new HttpError(403, 'Cần phiên xác thực 2 lớp');
  const admin = adminClient();

  const { data: target, error } = await admin.schema('core').rpc('claim_emergency_recovery', { p_id: requestId, p_caller: me.user_id });
  if (error) throw new HttpError(403, error.message);

  const { data: u, error: e2 } = await admin.auth.admin.getUserById(target as string);
  if (e2 || !u.user?.email) throw new HttpError(500, 'Không tìm thấy tài khoản cần khôi phục');
  await removeAllFactors(admin, u.user.id);
  const { error: e3 } = await admin.auth.resetPasswordForEmail(u.user.email, {
    redirectTo: `${Deno.env.get('APP_URL') ?? ''}/dat-lai-mat-khau`,
  });
  if (e3) throw new HttpError(500, `Đã gỡ 2 lớp nhưng chưa gửi được email: ${e3.message}`);
  return json({ ok: true, message: 'Đã gửi email đặt lại mật khẩu tới chủ tài khoản' });
}));
