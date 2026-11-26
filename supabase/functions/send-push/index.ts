// Gửi thông báo đẩy (Web Push) cho các thông báo đang chờ. Được pg_cron gọi mỗi 5 phút.
// Không dùng JWT người dùng: xác thực bằng header x-cron-secret (bí mật lưu trong Supabase Vault + Edge Function secrets).
// Nội dung đẩy được mã hóa đầu-cuối theo chuẩn Web Push; chỉ trình duyệt của người nhận giải mã được.
import webpush from 'npm:web-push@3.6.7';
import { adminClient, json } from '../_shared/common.ts';

const SECRET = Deno.env.get('CRON_SECRET') ?? '';
webpush.setVapidDetails(Deno.env.get('VAPID_SUBJECT') ?? 'mailto:admin@example.com',
  Deno.env.get('VAPID_PUBLIC_KEY') ?? '', Deno.env.get('VAPID_PRIVATE_KEY') ?? '');

interface Claimed { notification_id: string; user_id: string; title: string; body: string; link: string | null; kind: string }
interface Sub { id: string; user_id: string; endpoint: string; p256dh: string; auth_key: string }

/** So sánh chuỗi thời gian hằng định (chống đoán bí mật theo thời gian phản hồi). */
function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length || a.length === 0) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'Chỉ nhận POST' }, 405);
  if (!SECRET || !safeEqual(req.headers.get('x-cron-secret') ?? '', SECRET)) return json({ error: 'Không được phép' }, 401);
  const admin = adminClient();
  const { data: batch, error } = await admin.schema('core').rpc('claim_push_batch', { p_limit: 100 });
  if (error) return json({ error: error.message }, 500);
  const items = (batch ?? []) as Claimed[];
  if (items.length === 0) return json({ sent: 0 });

  const userIds = [...new Set(items.map((i) => i.user_id))];
  const { data: subsData, error: e2 } = await admin.schema('core').from('push_subscriptions').select('id, user_id, endpoint, p256dh, auth_key').in('user_id', userIds);
  if (e2) return json({ error: e2.message }, 500);
  const subs = (subsData ?? []) as Sub[];

  let sent = 0, failed = 0;
  for (const n of items) {
    let anyOk = false;
    const payload = JSON.stringify({ title: n.title.slice(0, 120), body: (n.body ?? '').slice(0, 200), link: n.link ?? '/thong-bao', tag: n.notification_id });
    for (const s of subs.filter((x) => x.user_id === n.user_id)) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth_key } }, payload, { TTL: 86400, urgency: 'normal' });
        anyOk = true; sent++;
        await admin.schema('core').rpc('record_push_result', { p_notification: n.notification_id, p_subscription: s.id, p_ok: true, p_detail: null, p_gone: false });
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode ?? 0;
        failed++;
        await admin.schema('core').rpc('record_push_result', { p_notification: n.notification_id, p_subscription: s.id, p_ok: false,
          p_detail: `${status} ${(err as Error).message ?? ''}`.slice(0, 300), p_gone: status === 404 || status === 410 });
      }
    }
    await admin.schema('core').rpc('finish_push', { p_notification: n.notification_id, p_any_ok: anyOk });
  }
  return json({ notifications: items.length, sent, failed });
});
