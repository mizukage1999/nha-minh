// Tài khoản & vai trò: mời thành viên, đổi vai trò, khóa, bàn giao chủ hệ thống, khôi phục khẩn cấp.
import { useState } from 'react';
import { usePerms } from '../lib/auth';
import { friendlyError, unwrap } from '../lib/errors';
import { fmtDateTime } from '../lib/format';
import { core, supabase } from '../lib/supabase';
import type { EmergencyRequest, MemberRow, OwnerTransfer, Role } from '../lib/types';
import { Badge, Confirm, ErrorBox, Loading, Modal, PageHead, ROLE_LABEL, Spinner, useAction, useLoad, useToast } from '../ui/kit';

const STATUS: Record<string, [string, 'green' | 'amber' | 'red' | undefined]> = {
  active: ['Đang dùng', 'green'], invited: ['Chờ chấp nhận', 'amber'], suspended: ['Tạm khóa', 'red'], removed: ['Đã gỡ', undefined],
};

export function FamilyAccountsPage() {
  const perms = usePerms();
  const toast = useToast();
  const [inviting, setInviting] = useState(false);
  const [roleFor, setRoleFor] = useState<MemberRow | null>(null);
  const [confirm, setConfirm] = useState<{ kind: 'suspend' | 'remove' | 'activate' | 'transfer' | 'emergency'; m: MemberRow } | null>(null);
  const [reason, setReason] = useState('');
  const data = useLoad(async () => {
    const [members, transfers, emergencies] = await Promise.all([
      unwrap(core().from('memberships').select('*').neq('status', 'removed').order('created_at')) as Promise<MemberRow[]>,
      unwrap(core().from('owner_transfers').select('*').in('status', ['pending', 'accepted'])) as Promise<OwnerTransfer[]>,
      unwrap(core().from('emergency_requests').select('*').eq('status', 'waiting')) as Promise<EmergencyRequest[]>,
    ]);
    return { members, transfers, emergencies };
  }, []);
  const act = useAction();
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { members, transfers, emergencies } = data.data!;
  const name = (uid: string) => members.find((m) => m.user_id === uid)?.display_name ?? 'Thành viên';

  const doConfirm = async () => {
    if (!confirm) return;
    const { kind, m } = confirm;
    try {
      if (kind === 'transfer') await unwrap(core().rpc('start_owner_transfer', { p_to_membership: m.id }));
      else if (kind === 'emergency') await unwrap(core().rpc('request_emergency_recovery', { p_target_membership: m.id, p_reason: reason }));
      else await unwrap(core().rpc('set_member_status', { p_membership: m.id, p_status: kind === 'activate' ? 'active' : kind === 'suspend' ? 'suspended' : 'removed' }));
      toast.ok('Đã thực hiện'); setConfirm(null); setReason(''); data.reload();
    } catch (e) { toast.error(e); }
  };

  return (
    <div>
      <PageHead title="Tài khoản & vai trò" sub="Ai được đăng nhập vào Nhà Mình và được làm gì.">
        {perms.isAdmin && <button className="btn" onClick={() => setInviting(true)}>+ Mời thành viên</button>}
      </PageHead>
      {!perms.isAdmin && perms.role && ['owner', 'admin'].includes(perms.role) && (
        <div className="alert warn" style={{ marginBottom: 14 }}>Cần phiên xác thực 2 lớp để quản lý tài khoản.</div>
      )}

      {transfers.map((t) => (
        <div key={t.id} className="alert warn" style={{ marginBottom: 10 }}>
          Đang bàn giao chủ hệ thống từ <b>{name(t.from_user)}</b> sang <b>{name(t.to_user)}</b> —
          {t.status === 'pending' ? ' chờ người nhận chấp nhận.' : ` có hiệu lực từ ${fmtDateTime(t.executable_at)}.`} Xem ở mục Bảo mật.
        </div>
      ))}
      {emergencies.map((e) => (
        <div key={e.id} className="alert error" style={{ marginBottom: 10 }}>
          Yêu cầu khôi phục khẩn cấp cho <b>{name(e.target_user)}</b> do <b>{name(e.requested_by)}</b> gửi, có hiệu lực từ {fmtDateTime(e.executable_at)}.
          {e.requested_by === perms.userId && new Date(e.executable_at) <= new Date() && (
            <button className="btn small" style={{ marginLeft: 8 }} disabled={act.busy} onClick={() => act.run(async () => {
              const { data: r, error } = await supabase.functions.invoke('emergency-recovery', { body: { request_id: e.id } });
              if (error) { const ctx = (error as { context?: Response }).context; const b = ctx ? await ctx.json().catch(() => null) : null; throw new Error(b?.error ?? error.message); }
              data.reload(); return r;
            }, 'Đã gỡ 2 lớp và gửi email đặt lại mật khẩu tới chủ tài khoản')}>Thực hiện</button>
          )}
        </div>
      ))}

      <div className="card table-wrap">
        <table className="table">
          <thead><tr><th>Thành viên</th><th>Vai trò</th><th>Trạng thái</th><th>Tham gia</th><th /></tr></thead>
          <tbody>{members.map((m) => (
            <tr key={m.id}>
              <td><b>{m.display_name}</b>{m.user_id === perms.userId && <span className="faint"> (bạn)</span>}</td>
              <td>{ROLE_LABEL[m.role_key]}</td>
              <td><Badge tone={STATUS[m.status][1]}>{STATUS[m.status][0]}</Badge></td>
              <td className="faint">{fmtDateTime(m.accepted_at ?? m.created_at)}</td>
              <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                {perms.isAdmin && m.role_key !== 'owner' && m.user_id !== perms.userId && (
                  <>
                    {m.status === 'active' && <button className="btn ghost small" onClick={() => setRoleFor(m)}>Đổi vai trò</button>}
                    {m.status === 'active' && <button className="btn ghost small" onClick={() => setConfirm({ kind: 'suspend', m })}>Tạm khóa</button>}
                    {m.status === 'suspended' && <button className="btn ghost small" onClick={() => setConfirm({ kind: 'activate', m })}>Mở khóa</button>}
                    <button className="btn ghost small" onClick={() => setConfirm({ kind: 'remove', m })}>Gỡ</button>
                  </>
                )}
                {perms.isOwner && m.status === 'active' && m.user_id !== perms.userId && ['admin', 'backup_admin', 'adult'].includes(m.role_key) && (
                  <button className="btn ghost small" onClick={() => setConfirm({ kind: 'transfer', m })}>Bàn giao chủ</button>
                )}
                {perms.canEmergency && m.status === 'active' && m.user_id !== perms.userId && (
                  <button className="btn ghost small" onClick={() => setConfirm({ kind: 'emergency', m })}>Khôi phục khẩn cấp</button>
                )}
              </td>
            </tr>
          ))}</tbody>
        </table>
      </div>

      <section className="card">
        <h2>Vai trò nghĩa là gì?</h2>
        <ul style={{ margin: 0, paddingLeft: 18 }}>
          <li><b>Chủ hệ thống</b>: toàn quyền, chỉ một người, chỉ đổi qua bàn giao (chờ 72 giờ).</li>
          <li><b>Quản trị viên</b>: quản lý thành viên và dữ liệu chung. Chỉ chủ hệ thống cấp, người nhận phải bật 2 lớp.</li>
          <li><b>Quản trị dự phòng</b>: như người lớn, thêm quyền gửi yêu cầu khôi phục khẩn cấp (chờ 48 giờ, chủ tài khoản hủy được).</li>
          <li><b>Người lớn</b>: xem, thêm, sửa dữ liệu chung. <b>Con</b>: chỉ xem. <b>Khách</b>: chỉ thấy nội dung được chia sẻ riêng.</li>
          <li>Thông tin cá nhân và hồ sơ riêng tư: <b>không ai khác xem được</b>, kể cả quản trị viên.</li>
        </ul>
      </section>

      {inviting && <InviteForm onClose={() => setInviting(false)} onDone={() => { setInviting(false); data.reload(); }} />}
      {roleFor && <RoleForm m={roleFor} isOwner={perms.isOwner} onClose={() => setRoleFor(null)} onDone={() => { setRoleFor(null); data.reload(); }} />}
      {confirm && (
        <Confirm title={{ suspend: 'Tạm khóa tài khoản?', remove: 'Gỡ thành viên?', activate: 'Mở khóa tài khoản?',
          transfer: 'Bàn giao quyền chủ hệ thống?', emergency: 'Gửi yêu cầu khôi phục khẩn cấp?' }[confirm.kind]}
          danger={confirm.kind !== 'activate'} typeToConfirm={confirm.kind === 'transfer' ? 'BAN GIAO' : undefined}
          onClose={() => { setConfirm(null); setReason(''); }} onConfirm={doConfirm}>
          {confirm.kind === 'suspend' && <><b>{confirm.m.display_name}</b> sẽ bị đăng xuất khỏi mọi thiết bị và không đăng nhập được cho tới khi mở khóa. Dữ liệu giữ nguyên.</>}
          {confirm.kind === 'remove' && <><b>{confirm.m.display_name}</b> sẽ mất quyền truy cập. Hồ sơ và dữ liệu do họ tạo vẫn được giữ.</>}
          {confirm.kind === 'activate' && <>Cho phép <b>{confirm.m.display_name}</b> đăng nhập lại.</>}
          {confirm.kind === 'transfer' && <>Người nhận <b>{confirm.m.display_name}</b> phải chấp nhận bằng xác thực 2 lớp. Sau đó có <b>72 giờ chờ</b>, trong thời gian này cả hai đều hủy được. Khi hoàn tất, bạn trở thành Quản trị viên.</>}
          {confirm.kind === 'emergency' && (
            <div className="stack">
              <span>Dùng khi <b>{confirm.m.display_name}</b> mất cả điện thoại lẫn mã khôi phục. Họ sẽ nhận cảnh báo ngay và có <b>48 giờ</b> để hủy. Sau đó hệ thống gỡ 2 lớp và gửi email đặt lại mật khẩu tới <b>chính email của họ</b> — bạn không nhận được mật khẩu hay quyền truy cập nào.</span>
              <label className="field">Lý do (bắt buộc)<textarea value={reason} onChange={(e) => setReason(e.target.value)} minLength={10} maxLength={1000} /></label>
            </div>
          )}
        </Confirm>
      )}
    </div>
  );
}

function InviteForm({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [email, setEmail] = useState(''); const [name, setName] = useState(''); const [role, setRole] = useState<Role>('adult');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState<string | null>(null);
  const toast = useToast();
  return (
    <Modal title="Mời thành viên" onClose={onClose}>
      <form className="stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try {
          const { error } = await supabase.functions.invoke('invite-member', { body: { email: email.trim(), display_name: name.trim(), role } });
          if (error) { const ctx = (error as { context?: Response }).context; const b = ctx ? await ctx.json().catch(() => null) : null; throw new Error(b?.error ?? error.message); }
          toast.ok(`Đã gửi thư mời tới ${email.trim()}`); onDone();
        } catch (x) { setErr(friendlyError(x)); } finally { setBusy(false); }
      }}>
        <label className="field">Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Tên hiển thị<span className="hint">Ví dụ: Bố, Bà ngoại, Chị Hai</span><input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <label className="field">Vai trò
          <select value={role} onChange={(e) => setRole(e.target.value as Role)}>
            <option value="adult">Người lớn</option><option value="child">Con</option><option value="guest">Khách</option>
          </select><span className="hint">Quyền quản trị chỉ cấp sau khi người đó tham gia và tự bật xác thực 2 lớp.</span></label>
        {err && <div className="alert error">{err}</div>}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button>
          <button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Gửi thư mời'}</button></div>
      </form>
    </Modal>
  );
}

function RoleForm({ m, isOwner, onClose, onDone }: { m: MemberRow; isOwner: boolean; onClose: () => void; onDone: () => void }) {
  const [role, setRole] = useState<Role>(m.role_key);
  const { busy, run } = useAction();
  const roles: Role[] = isOwner ? ['admin', 'backup_admin', 'adult', 'child', 'guest'] : ['adult', 'child', 'guest'];
  return (
    <Modal title={`Vai trò của ${m.display_name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        await unwrap(core().rpc('set_member_role', { p_membership: m.id, p_role: role })); onDone();
      }, 'Đã đổi vai trò'); }}>
        <select value={role} onChange={(e) => setRole(e.target.value as Role)}>{roles.map((r) => <option key={r} value={r}>{ROLE_LABEL[r]}</option>)}</select>
        {(role === 'admin' || role === 'backup_admin') && <p className="faint">Người nhận phải đã bật xác thực 2 lớp. Họ sẽ nhận thông báo về thay đổi này.</p>}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button>
          <button className="btn" disabled={busy || role === m.role_key}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}
