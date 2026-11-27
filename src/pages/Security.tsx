// Bảo mật cá nhân: 2 lớp, mã khôi phục, mật khẩu, phiên đăng nhập, bàn giao & yêu cầu khẩn cấp liên quan đến tôi.
import { useState } from 'react';
import { useAuth, usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDateTime } from '../lib/format';
import { generateRecoveryCodes } from '../lib/security';
import { core } from '../lib/supabase';
import type { EmergencyRequest, OwnerTransfer, SessionRow } from '../lib/types';
import { PalettePicker } from '../ui/PalettePicker';
import { Badge, Confirm, ErrorBox, Loading, Modal, PageHead, useAction, useLoad, useToast } from '../ui/kit';
import { SetPasswordForm } from './AuthPages';
import { MfaEnroll, RecoveryCodesView } from './MfaPages';

export function SecurityPage() {
  const { me, refresh } = useAuth();
  const perms = usePerms();
  const toast = useToast();
  const [enrolling, setEnrolling] = useState(false);
  const [newCodes, setNewCodes] = useState<string[] | null>(null);
  const [changingPw, setChangingPw] = useState(false);
  const [revoke, setRevoke] = useState<SessionRow | null>(null);
  const act = useAction();
  const sessions = useLoad(async () => (await unwrap(core().rpc('my_sessions'))) as SessionRow[], []);
  const pending = useLoad(async () => {
    const [t, e] = await Promise.all([
      unwrap(core().from('owner_transfers').select('*').in('status', ['pending', 'accepted'])) as Promise<OwnerTransfer[]>,
      unwrap(core().from('emergency_requests').select('*').eq('status', 'waiting').eq('target_user', perms.userId)) as Promise<EmergencyRequest[]>,
    ]);
    return { transfers: t.filter((x) => x.from_user === perms.userId || x.to_user === perms.userId), emergencies: e };
  }, [perms.userId]);

  return (
    <div>
      <PageHead title="Bảo mật & cá nhân" sub={me?.email} />
      <PalettePicker />

      {pending.data?.emergencies.map((e) => (
        <div key={e.id} className="alert error" style={{ marginBottom: 12 }}>
          <b>Có yêu cầu khôi phục khẩn cấp tài khoản của bạn</b> (gửi lúc {fmtDateTime(e.created_at)}, lý do: “{e.reason}”).
          Nếu bạn không nhờ, hãy hủy ngay. Hiệu lực từ {fmtDateTime(e.executable_at)}.
          <div className="form-actions"><button className="btn danger small" disabled={act.busy} onClick={() => act.run(async () => {
            await unwrap(core().rpc('cancel_emergency_recovery', { p_id: e.id })); pending.reload();
          }, 'Đã hủy yêu cầu')}>Hủy yêu cầu này</button></div>
        </div>
      ))}
      {pending.data?.transfers.map((t) => (
        <div key={t.id} className="alert warn" style={{ marginBottom: 12 }}>
          {t.to_user === perms.userId ? 'Bạn được đề nghị nhận quyền chủ hệ thống.' : 'Bạn đang bàn giao quyền chủ hệ thống.'}
          {t.status === 'accepted' && <> Hiệu lực từ <b>{fmtDateTime(t.executable_at)}</b>.</>}
          <div className="form-actions">
            {t.to_user === perms.userId && t.status === 'pending' && (
              <button className="btn small" disabled={act.busy || !perms.aal2} onClick={() => act.run(async () => {
                await unwrap(core().rpc('accept_owner_transfer', { p_id: t.id })); pending.reload();
              }, 'Đã chấp nhận. Bàn giao có hiệu lực sau 72 giờ.')}>Chấp nhận (cần 2 lớp)</button>
            )}
            {t.status === 'accepted' && t.executable_at && new Date(t.executable_at) <= new Date() && (
              <button className="btn small" disabled={act.busy} onClick={() => act.run(async () => {
                await unwrap(core().rpc('complete_owner_transfer', { p_id: t.id })); await refresh(); pending.reload();
              }, 'Đã hoàn tất bàn giao')}>Hoàn tất bàn giao</button>
            )}
            <button className="btn secondary small" disabled={act.busy} onClick={() => act.run(async () => {
              await unwrap(core().rpc('cancel_owner_transfer', { p_id: t.id })); pending.reload();
            }, 'Đã hủy bàn giao')}>Hủy</button>
          </div>
        </div>
      ))}

      <div className="grid grid-2">
        <section className="card">
          <h2>Xác thực 2 lớp</h2>
          {me?.has_mfa ? (
            <>
              <p><Badge tone="green">Đang bật</Badge> {perms.aal2 ? 'Phiên này đã xác thực 2 lớp.' : 'Phiên này chưa xác thực 2 lớp.'}</p>
              <p className="muted">Còn <b>{me.recovery_codes_left}</b>/10 mã khôi phục.</p>
              <button className="btn secondary" disabled={!perms.aal2 || act.busy} onClick={() => act.run(async () => {
                const codes = generateRecoveryCodes();
                await unwrap(core().rpc('set_recovery_codes', { p_codes: codes })); setNewCodes(codes);
              })}>Tạo bộ mã khôi phục mới</button>
              <p className="faint">Bộ mã mới thay thế toàn bộ mã cũ.</p>
            </>
          ) : (
            <>
              <p><Badge tone="amber">Chưa bật</Badge> Nên bật để bảo vệ dữ liệu gia đình. Bắt buộc với quản trị viên.</p>
              <button className="btn" onClick={() => setEnrolling(true)}>Bật xác thực 2 lớp</button>
            </>
          )}
        </section>
        <section className="card">
          <h2>Mật khẩu</h2>
          <p className="muted">Mật khẩu được mã hóa một chiều; không ai, kể cả quản trị viên, xem được.</p>
          <button className="btn secondary" onClick={() => setChangingPw(true)}>Đổi mật khẩu</button>
        </section>
      </div>

      <section className="card">
        <div className="card-head"><h2>Thiết bị đang đăng nhập</h2></div>
        {sessions.loading ? <Loading /> : sessions.error ? <ErrorBox error={sessions.error} onRetry={sessions.reload} /> : (
          <ul className="list">{(sessions.data ?? []).map((s) => (
            <li key={s.id}>
              <div className="grow">
                <div className="title truncate">{s.user_agent ?? 'Thiết bị không rõ'}</div>
                <div className="faint">Đăng nhập {fmtDateTime(s.created_at)} · hoạt động {fmtDateTime(s.updated_at)}{s.ip ? ` · IP ${s.ip}` : ''}</div>
              </div>
              {s.aal === 'aal2' && <Badge tone="green">2 lớp</Badge>}
              <button className="btn ghost small" onClick={() => setRevoke(s)}>Đăng xuất</button>
            </li>
          ))}</ul>
        )}
        <p className="faint">Sau khi đăng xuất từ xa, thiết bị đó mất quyền làm mới phiên; tối đa 1 giờ sau phải đăng nhập lại.</p>
      </section>

      {enrolling && <Modal title="Bật xác thực 2 lớp" onClose={() => setEnrolling(false)}><MfaEnroll onDone={() => setEnrolling(false)} /></Modal>}
      {newCodes && <Modal title="Mã khôi phục mới" onClose={() => setNewCodes(null)}><RecoveryCodesView codes={newCodes} onDone={async () => { setNewCodes(null); await refresh(); }} /></Modal>}
      {changingPw && <Modal title="Đổi mật khẩu" onClose={() => setChangingPw(false)}><SetPasswordForm onDone={() => { setChangingPw(false); toast.ok('Đã đổi mật khẩu'); }} /></Modal>}
      {revoke && (
        <Confirm title="Đăng xuất thiết bị này?" onClose={() => setRevoke(null)} confirmText="Đăng xuất" onConfirm={async () => {
          try { await unwrap(core().rpc('revoke_session', { p_session: revoke.id })); toast.ok('Đã đăng xuất thiết bị'); setRevoke(null); sessions.reload(); }
          catch (e) { toast.error(e); }
        }}>{revoke.user_agent}</Confirm>
      )}
    </div>
  );
}
