// Cài đặt thông báo của tôi: bật đẩy trên thiết bị này, giờ yên lặng, loại thông báo muốn nhận.
import { useEffect, useState } from 'react';
import { unwrap } from '../lib/errors';
import { disablePush, enablePush, pushStatus, type PushStatus } from '../lib/push';
import { core } from '../lib/supabase';
import type { NotificationPrefs } from '../lib/types';
import { Badge, Spinner, useAction, useLoad } from '../ui/kit';

const KINDS: [string, string][] = [['event_reminder', 'Sinh nhật, ngày giỗ, kỷ niệm'], ['bill_due', 'Hóa đơn đến hạn'], ['recurring_due', 'Khoản định kỳ cần xác nhận'],
  ['security', 'Bảo mật (đăng nhập lạ…)'], ['backup_failed', 'Sao lưu lỗi'], ['bulk_delete', 'Xóa hàng loạt']];

const STATUS_TEXT: Record<PushStatus, string> = {
  'unsupported': 'Trình duyệt này không hỗ trợ thông báo đẩy.',
  'needs-install': 'Trên iPhone/iPad: mở bằng Safari → Chia sẻ → “Thêm vào Màn hình chính”, rồi mở Nhà Mình từ màn hình chính để bật.',
  'not-configured': 'Máy chủ chưa cấu hình khóa thông báo đẩy (docs/SETUP.md, bước 11).',
  'denied': 'Bạn đã chặn thông báo. Mở cài đặt trang web trong trình duyệt để cho phép lại.',
  'off': 'Chưa bật trên thiết bị này.',
  'on': 'Đang bật trên thiết bị này.',
};

export function NotifySettings() {
  const [status, setStatus] = useState<PushStatus | null>(null);
  const act = useAction();
  const prefs = useLoad(async () => (await unwrap(core().from('notification_prefs').select('*').maybeSingle())) as NotificationPrefs | null, []);
  const subs = useLoad(async () => (await unwrap(core().from('push_subscriptions').select('id, device_label, created_at, last_success_at'))) as { id: string; device_label: string }[], []);
  const [p, setP] = useState<{ push: boolean; qs: string; qe: string; muted: string[]; hide: boolean } | null>(null);
  useEffect(() => { pushStatus().then(setStatus, () => setStatus('unsupported')); }, []);
  useEffect(() => { if (!prefs.loading) setP({ push: prefs.data?.push_enabled ?? true, qs: (prefs.data?.quiet_start ?? '22:00').slice(0, 5),
    qe: (prefs.data?.quiet_end ?? '06:30').slice(0, 5), muted: prefs.data?.muted_kinds ?? [], hide: !!(prefs.data as { hide_preview?: boolean } | null)?.hide_preview }); }, [prefs.loading, prefs.data]);

  return (
    <section className="card">
      <h2>Nhận thông báo trên điện thoại / máy tính</h2>
      <p className="muted">Thông báo luôn có trong trang này. Bật thêm “thông báo đẩy” để điện thoại báo ngay cả khi không mở Nhà Mình.</p>
      <div className="row" style={{ marginBottom: 10 }}>
        {status === null ? <Spinner /> : <><Badge tone={status === 'on' ? 'green' : status === 'off' ? undefined : 'amber'}>{status === 'on' ? 'Đang bật' : 'Chưa bật'}</Badge>
          <span className="faint">{STATUS_TEXT[status]}</span></>}
        <span className="spacer" />
        {status === 'off' && <button className="btn" disabled={act.busy} onClick={() => act.run(async () => { await enablePush(); setStatus(await pushStatus()); subs.reload(); }, 'Đã bật thông báo trên thiết bị này')}>Bật thông báo</button>}
        {status === 'on' && <button className="btn secondary" disabled={act.busy} onClick={() => act.run(async () => { await disablePush(); setStatus(await pushStatus()); subs.reload(); }, 'Đã tắt trên thiết bị này')}>Tắt trên thiết bị này</button>}
      </div>
      {(subs.data ?? []).length > 0 && <p className="faint">Các thiết bị đang nhận: {subs.data!.map((s) => s.device_label || 'Thiết bị').join(', ')}</p>}
      {p && (
        <div className="stack">
          <label className="check"><input type="checkbox" checked={p.push} onChange={(e) => setP({ ...p, push: e.target.checked })} /> Cho phép gửi thông báo đẩy tới tôi</label>
          <div className="alert info" style={{ margin: 0 }}>🔒 Thông báo về <b>tài chính, hóa đơn, giấy tờ, sức khỏe, thuốc</b> và <b>chia sẻ riêng</b> luôn chỉ hiện
            “Bạn có thông báo mới — mở ứng dụng để xem” trên màn hình khóa. Nội dung đầy đủ chỉ xem được trong ứng dụng.</div>
          <label className="check"><input type="checkbox" checked={p.hide} onChange={(e) => setP({ ...p, hide: e.target.checked })} /> Ẩn nội dung của <b>mọi</b> thông báo trên màn hình khóa</label>
          <div className="form-grid">
            <label className="field">Giờ yên lặng từ<input type="time" value={p.qs} onChange={(e) => setP({ ...p, qs: e.target.value })} /></label>
            <label className="field">đến<input type="time" value={p.qe} onChange={(e) => setP({ ...p, qe: e.target.value })} /></label>
          </div>
          <div className="field">Loại thông báo đẩy muốn nhận
            <div className="chips">{KINDS.map(([k, l]) => (
              <button type="button" key={k} className={`chip ${p.muted.includes(k) ? 'off' : 'on'}`}
                onClick={() => setP({ ...p, muted: p.muted.includes(k) ? p.muted.filter((x) => x !== k) : [...p.muted, k] })}>{p.muted.includes(k) ? '○' : '●'} {l}</button>))}</div>
          </div>
          <div className="form-actions"><button className="btn" disabled={act.busy} onClick={() => act.run(async () => {
            await unwrap(core().rpc('set_notification_prefs', { p_push: p.push, p_quiet_start: p.qs, p_quiet_end: p.qe, p_muted: p.muted }));
            await unwrap(core().rpc('set_push_privacy', { p_hide: p.hide }));
          }, 'Đã lưu cài đặt thông báo')}>Lưu</button></div>
        </div>
      )}
    </section>
  );
}
