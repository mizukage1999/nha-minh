// Mất thiết bị xác thực 2 lớp: đăng nhập bằng mật khẩu (phiên 1 lớp) rồi dùng MỘT mã khôi phục.
// Thành công → gỡ toàn bộ yếu tố 2 lớp cũ; người dùng phải bật lại 2 lớp ngay sau đó.
import { adminClient, handle, HttpError, json, userClient, whoami } from '../_shared/common.ts';

Deno.serve(handle(async (req) => {
  const body = await req.json().catch(() => ({}));
  const code = String(body.code ?? '').trim().toUpperCase();
  if (!/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(code)) throw new HttpError(400, 'Mã khôi phục có dạng XXXX-XXXX-XXXX');

  const me = await whoami(userClient(req));
  const admin = adminClient();

  const { data: attempts, error: e1 } = await admin.schema('core').rpc('recovery_attempts_last_hour', { p_user: me.user_id });
  if (e1) throw e1;
  if ((attempts as number) >= 5) throw new HttpError(429, 'Sai quá 5 lần trong 1 giờ. Vui lòng thử lại sau.');

  const { data: ok, error: e2 } = await admin.schema('core').rpc('consume_recovery_code', { p_user: me.user_id, p_code: code });
  if (e2) throw e2;
  if (!ok) throw new HttpError(400, 'Mã không đúng hoặc đã được dùng');

  const { data: factors, error: e3 } = await admin.auth.admin.mfa.listFactors({ userId: me.user_id });
  if (e3) throw e3;
  for (const f of factors.factors) {
    const { error } = await admin.auth.admin.mfa.deleteFactor({ userId: me.user_id, id: f.id });
    if (error) throw error;
  }
  return json({ ok: true, removed_factors: factors.factors.length, next: 'Bật lại xác thực 2 lớp ngay bây giờ' });
}));
