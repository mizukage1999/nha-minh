// Phân quyền: ai được xem gì — theo thành viên (quyền thực tế + cho phép/chặn riêng), theo vai trò, chia sẻ riêng, lịch sử.
// Mọi thay đổi do database kiểm tra (core.set_member_permission / set_role_permission) và ghi nhật ký chống sửa.
import { useState } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, fmtDateTime } from '../lib/format';
import { core } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, PageHead, ROLE_LABEL, Spinner, useAction, useLoad, useToast } from '../ui/kit';

interface Access { user_id: string; display_name: string; role_key: string; status: string; module_key: string; module_name: string; module_no: number;
  locked: boolean; actions: string[]; allows: string[]; denies: string[] }
const ACTIONS: [string, string][] = [['summary', 'Tổng quan'], ['view', 'Xem'], ['create', 'Thêm'], ['edit', 'Sửa'], ['delete', 'Xóa'], ['download', 'Tải'], ['share', 'Chia sẻ']];
const FIN_LABEL: Record<string, string> = { summary: 'Xem tổng quan', view: 'Xem chi tiết', create: 'Thêm giao dịch', edit: 'Quản lý (sửa)', delete: 'Quản lý (xóa)', download: 'Xuất / tải', share: 'Chia sẻ' };
const ROLES = ['backup_admin', 'adult', 'child', 'guest'];
type Tab = 'members' | 'roles' | 'shares' | 'history';

/** Mức tóm tắt cho ô của bảng "Ai xem được gì". */
function levelOf(a: Access): [string, string] {
  if (a.locked) return ['🔒 Khóa', 'lock'];
  if (a.role_key === 'owner' || a.role_key === 'admin') return ['Toàn quyền', 'full'];
  const has = (x: string) => a.actions.includes(x);
  if (has('edit') || has('delete')) return ['Đầy đủ', 'full'];
  if (has('create')) return [a.module_key === 'finance' && !has('view') ? 'Tổng quan + thêm' : 'Xem + thêm', 'add'];
  if (has('view')) return ['Xem', 'view'];
  if (has('summary')) return ['Tổng quan', 'view'];
  return ['—', 'none'];
}

export function PermissionsPage() {
  const perms = usePerms();
  const [tab, setTab] = useState<Tab>('members');
  if (!perms.isAdmin) return <Empty icon="🔒">Chỉ quản trị viên (đăng nhập 2 lớp) xem được phân quyền.</Empty>;
  return (
    <div>
      <PageHead title="Phân quyền" sub="Ai được xem gì trong nhà. Database kiểm tra mọi quyền — giao diện chỉ hiển thị. Mọi thay đổi ghi nhật ký và báo cho người được đổi." />
      <div className="tabs" role="tablist">
        {([['members', 'Theo thành viên'], ['roles', 'Theo vai trò'], ['shares', 'Chia sẻ riêng'], ['history', 'Lịch sử']] as [Tab, string][]).map(([k, l]) =>
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'members' && <MembersTab />}
      {tab === 'roles' && <RolesTab />}
      {tab === 'shares' && <SharesTab />}
      {tab === 'history' && <HistoryTab />}
    </div>
  );
}

function MembersTab() {
  const perms = usePerms();
  const toast = useToast();
  const [sel, setSel] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const m = useLoad(() => unwrap(core().rpc('member_access', { p_family: perms.familyId })) as Promise<Access[]>, [perms.familyId]);
  if (m.loading) return <Loading />;
  if (m.error) return <ErrorBox error={m.error} onRetry={m.reload} />;
  const rows = m.data!;
  const members = [...new Map(rows.map((r) => [r.user_id, r])).values()];
  const modules = [...new Map(rows.map((r) => [r.module_key, r])).values()].sort((a, b) => a.module_no - b.module_no);
  const cell = (u: string, mod: string) => rows.find((r) => r.user_id === u && r.module_key === mod)!;
  const current = members.find((x) => x.user_id === sel) ?? null;

  const cycle = async (a: Access, action: string) => {
    // Mặc định → Cho phép → Chặn → Mặc định
    const now = a.allows.includes(action) ? 'allow' : a.denies.includes(action) ? 'deny' : null;
    const next = now === null ? 'allow' : now === 'allow' ? 'deny' : null;
    const k = `${a.module_key}:${action}`; setBusy(k);
    try {
      await unwrap(core().rpc('set_member_permission', { p_family: perms.familyId, p_user: a.user_id, p_module: a.module_key, p_action: action, p_effect: next }));
      toast.ok(next === 'allow' ? 'Đã cho phép' : next === 'deny' ? 'Đã chặn' : 'Đã trả về mặc định của vai trò'); m.reload();
    } catch (e) { toast.error(e); } finally { setBusy(null); }
  };

  return (
    <div className="stack">
      <div className="alert info">Bảng dưới là quyền <b>thực tế</b> (vai trò + quyền riêng). Dù có quyền module, mục đặt <b>“Chỉ mình tôi”</b> vẫn chỉ chủ nhân thấy;
        mục <b>“Người lớn”</b> trẻ em không thấy. 6 module tài chính, hóa đơn, giấy tờ, vault, sức khỏe, trợ lý AI bị <b>khóa cứng</b> với trẻ em — không ai cấp được.</div>
      <section className="card table-wrap">
        <h2>Ai xem được gì</h2>
        <table className="table access-grid">
          <thead><tr><th>Module</th>{members.map((x) => (
            <th key={x.user_id}><button className={`link-btn ${sel === x.user_id ? 'on' : ''}`} onClick={() => setSel(x.user_id)}>{x.display_name}</button><small>{ROLE_LABEL[x.role_key]}</small></th>))}</tr></thead>
          <tbody>{modules.map((mo) => (
            <tr key={mo.module_key}><td>{mo.module_no}. {mo.module_name}</td>
              {members.map((x) => { const c = cell(x.user_id, mo.module_key); const [l, tone] = levelOf(c);
                return <td key={x.user_id}><span className={`lv lv-${tone}`}>{l}</span>{(c.allows.length > 0 || c.denies.length > 0) && <span className="lv-mark" title="Có quyền riêng">●</span>}</td>; })}
            </tr>))}</tbody>
        </table>
        <p className="faint" style={{ fontSize: '.82rem', marginTop: 8 }}>● = có quyền riêng khác với vai trò. Bấm tên một người để chỉnh.</p>
      </section>

      {current && (
        <section className="card">
          <div className="card-head"><h2>{current.display_name} <Badge>{ROLE_LABEL[current.role_key]}</Badge></h2>
            <button className="btn ghost small" onClick={() => setSel(null)}>Đóng</button></div>
          {current.role_key === 'owner' || current.role_key === 'admin' ? (
            <p className="muted">Quản trị viên có toàn quyền quản trị khi đăng nhập 2 lớp — nhưng vẫn <b>không</b> đọc được mục “Chỉ mình tôi” và Family Vault của người khác.</p>
          ) : <>
            <p className="faint" style={{ fontSize: '.85rem' }}>Bấm một ô để đổi: <b>Mặc định</b> (theo vai trò) → <b className="ok-t">Cho phép</b> → <b className="bad-t">Chặn</b>. Chặn luôn thắng.</p>
            <div className="table-wrap"><table className="table matrix">
              <thead><tr><th>Module</th>{ACTIONS.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
              <tbody>{modules.map((mo) => { const c = cell(current.user_id, mo.module_key); return (
                <tr key={mo.module_key}><td>{mo.module_no}. {mo.module_name}{c.locked && <small className="bad-t"> · khóa cứng</small>}</td>
                  {ACTIONS.map(([a]) => {
                    if (a === 'summary' && mo.module_key !== 'finance') return <td key={a} className="faint">·</td>;
                    const on = c.actions.includes(a); const ov = c.allows.includes(a) ? 'allow' : c.denies.includes(a) ? 'deny' : null;
                    const k = `${mo.module_key}:${a}`;
                    return <td key={a}>{busy === k ? <Spinner /> : c.locked ? <span title="Khóa cứng với trẻ em / khách">🔒</span> : (
                      <button className={`pm ${on ? 'on' : ''} ${ov ?? ''}`} aria-label={`${mo.module_name} – ${mo.module_key === 'finance' ? FIN_LABEL[a] : a}: ${ov === 'allow' ? 'cho phép riêng' : ov === 'deny' ? 'chặn riêng' : 'mặc định'}`}
                        title={mo.module_key === 'finance' ? FIN_LABEL[a] : undefined} onClick={() => void cycle(c, a)}>
                        {ov === 'deny' ? '⛔' : on ? '✓' : '–'}{ov === 'allow' && <sup>+</sup>}</button>)}</td>;
                  })}</tr>); })}</tbody>
            </table></div>
          </>}
        </section>)}
    </div>
  );
}

function RolesTab() {
  const perms = usePerms();
  const toast = useToast();
  const [role, setRole] = useState('adult');
  const [busy, setBusy] = useState<string | null>(null);
  const m = useLoad(() => unwrap(core().rpc('permission_matrix', { p_family: perms.familyId })) as Promise<{ role_key: string; module_key: string; module_name: string; module_no: number; actions: string[] }[]>, [perms.familyId]);
  if (m.loading) return <Loading />;
  if (m.error) return <ErrorBox error={m.error} onRetry={m.reload} />;
  const rows = m.data!.filter((r) => r.role_key === role);
  const LOCKED = ['finance', 'bills', 'documents', 'vault', 'health', 'assistant'];
  const toggle = async (module: string, action: string, on: boolean) => {
    const k = `${module}:${action}`; setBusy(k);
    try { await unwrap(core().rpc('set_role_permission', { p_family: perms.familyId, p_role: role, p_module: module, p_action: action, p_on: on })); toast.ok(on ? 'Đã cấp quyền' : 'Đã bỏ quyền'); m.reload(); }
    catch (e) { toast.error(e); } finally { setBusy(null); }
  };
  return (
    <div className="stack">
      <div className="alert info">Quyền mặc định của từng vai trò. {perms.isOwner ? 'Chỉ chủ hệ thống đổi được.' : 'Chỉ chủ hệ thống đổi được — bạn đang xem.'} Không có quyền nào được cấp tự động.</div>
      <div className="seg">{ROLES.map((r) => <button key={r} className={role === r ? 'on' : ''} onClick={() => setRole(r)}>{ROLE_LABEL[r]}</button>)}</div>
      <div className="card table-wrap"><table className="table matrix">
        <thead><tr><th>Module</th>{ACTIONS.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>{rows.map((r) => {
          const locked = (role === 'child' || role === 'guest') && LOCKED.includes(r.module_key);
          return (
            <tr key={r.module_key}><td>{r.module_no}. {r.module_name}{locked && <small className="bad-t"> · khóa cứng</small>}</td>{ACTIONS.map(([a]) => {
              if (a === 'summary' && r.module_key !== 'finance') return <td key={a} className="faint">·</td>;
              const on = r.actions.includes(a); const k = `${r.module_key}:${a}`;
              return <td key={a}>{busy === k ? <Spinner /> : locked ? '🔒' : <input type="checkbox" aria-label={`${r.module_name} – ${a}`} checked={on} disabled={!perms.isOwner} onChange={() => void toggle(r.module_key, a, !on)} />}</td>;
            })}</tr>);
        })}</tbody>
      </table></div>
    </div>
  );
}

interface ShareRow { id: string; module_name: string; label: string | null; owner_name: string; grantee_name: string; expires_at: string | null; created_at: string }
function SharesTab() {
  const perms = usePerms();
  const act = useAction();
  const s = useLoad(() => unwrap(core().rpc('list_shares', { p_family: perms.familyId })) as Promise<ShareRow[]>, [perms.familyId]);
  if (s.loading) return <Loading />;
  if (s.error) return <ErrorBox error={s.error} onRetry={s.reload} />;
  return (
    <div className="stack">
      <div className="alert info">Những mục chủ nhân đã chia sẻ riêng cho từng người. Quản trị viên thấy <b>ai chia sẻ cho ai</b> nhưng không thấy tên mục (trừ mục của chính mình), và có thể thu hồi khi cần.</div>
      <div className="card">{s.data!.length === 0 ? <Empty icon="🔒">Chưa có mục nào được chia sẻ riêng.</Empty> : (
        <ul className="list">{s.data!.map((x) => (
          <li key={x.id}><div className="grow"><b>{x.label ?? `Một mục trong ${x.module_name}`}</b>
            <div className="faint">{x.module_name} · {x.owner_name} → {x.grantee_name} · {x.expires_at ? `đến ${fmtDate(x.expires_at.slice(0, 10))}` : 'không thời hạn'}</div></div>
            <button className="btn small secondary" disabled={act.busy} onClick={() => void act.run(async () => { await unwrap(core().rpc('revoke_share', { p_share: x.id })); s.reload(); }, 'Đã thu hồi')}>Thu hồi</button></li>))}</ul>)}</div>
    </div>
  );
}

interface Audit { at: string; actor_name: string; action: string; module: string; detail: Record<string, unknown> }
const ACT_TEXT: Record<string, string> = { grant: 'cấp quyền vai trò', revoke: 'bỏ quyền vai trò', member_permission: 'đổi quyền riêng', change_role: 'đổi vai trò', change_status: 'đổi trạng thái tài khoản',
  share: 'chia sẻ riêng', unshare: 'thu hồi chia sẻ', reveal: 'xem số giấy tờ', unlock: 'mở Family Vault', unlock_failed: 'nhập sai mật khẩu Vault', reauth: 'xác thực lại' };
function HistoryTab() {
  const perms = usePerms();
  const h = useLoad(() => unwrap(core().rpc('permission_audit', { p_family: perms.familyId, p_limit: 200 })) as Promise<Audit[]>, [perms.familyId]);
  if (h.loading) return <Loading />;
  if (h.error) return <ErrorBox error={h.error} onRetry={h.reload} />;
  const describe = (a: Audit) => {
    const d = a.detail as Record<string, string>;
    if (a.action === 'member_permission') return `${d.name ?? ''} · ${d.module} · ${d.action} → ${d.effect === 'allow' ? 'cho phép' : d.effect === 'deny' ? 'chặn' : 'mặc định'}`;
    if (a.action === 'grant' || a.action === 'revoke') return `${ROLE_LABEL[d.role] ?? d.role} · ${d.module} · ${d.action}`;
    if (a.action === 'reveal') return d.title ? String(d.title) : 'một giấy tờ';
    return a.module;
  };
  return (
    <div className="card">{h.data!.length === 0 ? <Empty icon="📜">Chưa có thay đổi quyền hay lần truy cập nhạy cảm nào.</Empty> : (
      <ul className="list">{h.data!.map((a, i) => (
        <li key={i}><div className="grow"><b>{a.actor_name}</b> {ACT_TEXT[a.action] ?? a.action}<div className="faint">{describe(a)}</div></div>
          <span className="faint" style={{ fontSize: '.8rem', whiteSpace: 'nowrap' }}>{fmtDateTime(a.at)}</span></li>))}</ul>)}</div>
  );
}
