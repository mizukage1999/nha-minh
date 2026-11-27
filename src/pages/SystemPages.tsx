// Giai đoạn 6 — Tìm kiếm toàn hệ thống, Bảng phân quyền (chủ hệ thống), Tình trạng hệ thống (quản trị).
import { useEffect, useState } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtBytes, fmtDateTime, fold } from '../lib/format';
import { Link, currentSearch, replaceUrl } from '../lib/router';
import { core } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, PageHead, Spinner, ROLE_LABEL, useLoad, useToast } from '../ui/kit';

const MODULE_LABEL: Record<string, [string, string]> = {
  people: ['👨‍👩‍👧', 'Hồ sơ'], finance: ['💰', 'Tài chính'], bills: ['🧾', 'Hóa đơn'], shopping: ['🛒', 'Mua sắm'], album: ['🖼️', 'Album'], baby: ['👶', 'Hành trình của bé'],
  calendar: ['📅', 'Lịch'], tasks: ['✅', 'Công việc'], health: ['🩺', 'Sức khỏe'], documents: ['🪪', 'Giấy tờ'], home: ['🏡', 'Nhà cửa'], notebook: ['🍲', 'Sổ tay'], inbox: ['📥', 'Inbox'],
};

function Highlight({ text, q }: { text: string; q: string }) {
  const f = fold(text), k = fold(q.trim());
  const i = k ? f.indexOf(k) : -1;
  if (i < 0) return <>{text}</>;
  return <>{text.slice(0, i)}<mark className="hl">{text.slice(i, i + k.length)}</mark>{text.slice(i + k.length)}</>;
}

export function SearchPage() {
  const perms = usePerms();
  const [q, setQ] = useState(() => new URLSearchParams(currentSearch()).get('q') ?? '');
  const [debounced, setDebounced] = useState(q);
  useEffect(() => { const t = setTimeout(() => setDebounced(q), 300); return () => clearTimeout(t); }, [q]);
  useEffect(() => { replaceUrl(debounced ? `/tim-kiem?q=${encodeURIComponent(debounced)}` : '/tim-kiem'); }, [debounced]);
  const res = useLoad(async () => (debounced.trim().length < 2 ? [] : unwrap(core().rpc('search', { p_family: perms.familyId, p_q: debounced, p_limit: 80 })) as Promise<{ module: string; title: string; snippet: string | null; link: string; at: string | null }[]>), [debounced, perms.familyId]);
  return (
    <div>
      <PageHead title="Tìm kiếm" sub="Tìm trong mọi module bạn được xem — gõ không dấu cũng được. Không tìm trong Family Vault và các thông tin đã mã hóa." />
      <input className="search-box" autoFocus type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="vd: pho bo, may lanh, cccd, sinh nhat…" aria-label="Từ khóa" />
      <div style={{ marginTop: 14 }}>
        {debounced.trim().length < 2 ? <p className="faint">Gõ ít nhất 2 ký tự.</p> : res.loading ? <Loading /> : res.error ? <ErrorBox error={res.error} /> :
          res.data!.length === 0 ? <div className="card"><Empty icon="🔍">Không tìm thấy “{debounced}”.</Empty></div> : (
            <div className="card"><ul className="list">{res.data!.map((r, i) => (
              <li key={i}><Link to={r.link} className="row" style={{ color: 'inherit' }}>
                <span style={{ fontSize: '1.2rem' }}>{MODULE_LABEL[r.module]?.[0] ?? '•'}</span>
                <span className="grow"><b><Highlight text={r.title ?? ''} q={debounced} /></b><div className="faint">{MODULE_LABEL[r.module]?.[1]}{r.snippet ? ' · ' + r.snippet : ''}</div></span>
                {r.at && <span className="faint">{fmtDateTime(r.at).slice(0, 10)}</span>}
              </Link></li>))}</ul></div>)}
      </div>
    </div>
  );
}

const ACTIONS: [string, string][] = [['view', 'Xem'], ['create', 'Thêm'], ['edit', 'Sửa'], ['delete', 'Xóa'], ['download', 'Tải'], ['share', 'Chia sẻ']];
const ROLES = ['backup_admin', 'adult', 'child', 'guest'];

export function PermissionsPage() {
  const perms = usePerms();
  const toast = useToast();
  const [role, setRole] = useState('adult');
  const [busy, setBusy] = useState<string | null>(null);
  const m = useLoad(() => unwrap(core().rpc('permission_matrix', { p_family: perms.familyId })) as Promise<{ role_key: string; module_key: string; module_name: string; module_no: number; actions: string[] }[]>, [perms.familyId]);
  if (!perms.isAdmin) return <Empty icon="🔒">Chỉ quản trị viên xem được bảng phân quyền.</Empty>;
  if (m.loading) return <Loading />;
  if (m.error) return <ErrorBox error={m.error} onRetry={m.reload} />;
  const rows = m.data!.filter((r) => r.role_key === role);
  const toggle = async (module: string, action: string, on: boolean) => {
    const k = `${module}:${action}`; setBusy(k);
    try { await unwrap(core().rpc('set_role_permission', { p_family: perms.familyId, p_role: role, p_module: module, p_action: action, p_on: on })); toast.ok(on ? 'Đã cấp quyền' : 'Đã bỏ quyền'); m.reload(); }
    catch (e) { toast.error(e); } finally { setBusy(null); }
  };
  return (
    <div>
      <PageHead title="Phân quyền" sub={perms.isOwner ? 'Bật / tắt từng quyền theo vai trò. Mọi thay đổi ghi nhật ký và báo cho quản trị viên. Không có quyền nào được cấp tự động.' : 'Chỉ chủ hệ thống thay đổi được. Bạn đang xem.'} />
      <div className="alert info" style={{ marginBottom: 12 }}>Chủ hệ thống và quản trị viên luôn có toàn quyền (khi đăng nhập 2 lớp). Mục <b>“Chỉ mình tôi”</b> của từng người vẫn riêng tư dù vai trò có quyền xem module. Trẻ em và khách không bao giờ dùng được Trợ lý AI; khách không được xóa / chia sẻ.</div>
      <div className="seg" style={{ marginBottom: 10 }}>{ROLES.map((r) => <button key={r} className={role === r ? 'on' : ''} onClick={() => setRole(r)}>{ROLE_LABEL[r]}</button>)}</div>
      <div className="card table-wrap"><table className="table matrix">
        <thead><tr><th>Module</th>{ACTIONS.map(([, l]) => <th key={l}>{l}</th>)}</tr></thead>
        <tbody>{rows.map((r) => (
          <tr key={r.module_key}><td>{r.module_no}. {r.module_name}</td>{ACTIONS.map(([a]) => {
            const on = r.actions.includes(a); const k = `${r.module_key}:${a}`;
            return <td key={a}>{busy === k ? <Spinner /> : <input type="checkbox" aria-label={`${r.module_name} – ${a}`} checked={on} disabled={!perms.isOwner} onChange={() => void toggle(r.module_key, a, !on)} />}</td>;
          })}</tr>))}</tbody>
      </table></div>
    </div>
  );
}

interface Health { db_bytes: number; db_limit_bytes: number; storage_bytes: number; storage_quota_bytes: number; files: number; last_backup: { at: string; status: string; verified: boolean; kind: string } | null;
  last_verified_backup_at: string | null; column_key: boolean; cron: boolean; push_devices: number; push_pending: number; ai_enabled: boolean; ai_month_spent_usd: number; trash_items: number;
  members: number; admins: number; admins_with_mfa: number; has_backup_admin: boolean; modules_enabled: number; activity_chain_ok: boolean }

export function SystemHealthPage() {
  const perms = usePerms();
  const h = useLoad(() => unwrap(core().rpc('system_health', { p_family: perms.familyId })) as Promise<Health>, [perms.familyId]);
  if (!perms.isAdmin) return <Empty icon="🔒">Chỉ quản trị viên xem được tình trạng hệ thống.</Empty>;
  if (h.loading) return <Loading />;
  if (h.error) return <ErrorBox error={h.error} onRetry={h.reload} />;
  const x = h.data!;
  const hoursSince = (iso: string | null) => (iso ? (Date.now() - new Date(iso).getTime()) / 3.6e6 : Infinity);
  const pct = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
  const items: [string, 'ok' | 'warn' | 'bad', string, string?][] = [
    ['Sao lưu đã khôi phục thử', hoursSince(x.last_verified_backup_at) < 36 ? 'ok' : hoursSince(x.last_verified_backup_at) < 24 * 7 ? 'warn' : 'bad',
      x.last_verified_backup_at ? `Lần gần nhất ${fmtDateTime(x.last_verified_backup_at)}` : 'Chưa có bản sao lưu nào được khôi phục thử', '/sao-luu'],
    ['Dung lượng database', pct(x.db_bytes, x.db_limit_bytes) < 70 ? 'ok' : pct(x.db_bytes, x.db_limit_bytes) < 90 ? 'warn' : 'bad', `${fmtBytes(x.db_bytes)} / ${fmtBytes(x.db_limit_bytes)} (gói Free)`],
    ['Kho tệp', pct(x.storage_bytes, x.storage_quota_bytes) < 70 ? 'ok' : pct(x.storage_bytes, x.storage_quota_bytes) < 90 ? 'warn' : 'bad', `${fmtBytes(x.storage_bytes)} / ${fmtBytes(x.storage_quota_bytes)} · ${x.files} tệp gốc`, '/cai-dat'],
    ['Khóa mã hóa dữ liệu nhạy cảm', x.column_key ? 'ok' : 'bad', x.column_key ? 'Đã có (nhớ giữ bản giấy/USB)' : 'Chưa tạo — xem SETUP bước 15'],
    ['Việc tự động (pg_cron)', x.cron ? 'ok' : 'bad', x.cron ? 'Đang chạy: nhắc việc, dọn thùng rác, gửi thông báo' : 'Chưa bật — nhắc việc và thông báo đẩy sẽ không chạy'],
    ['Thông báo đẩy', x.push_pending < 50 ? 'ok' : 'warn', `${x.push_devices} thiết bị đã bật · ${x.push_pending} thông báo chờ gửi`, '/thong-bao'],
    ['Quản trị có 2 lớp', x.admins_with_mfa === x.admins ? 'ok' : 'bad', `${x.admins_with_mfa}/${x.admins} tài khoản quản trị`, '/tai-khoan-gia-dinh'],
    ['Quản trị viên dự phòng', x.has_backup_admin ? 'ok' : 'warn', x.has_backup_admin ? 'Đã có' : 'Chưa có — nên chỉ định để khôi phục khi bạn mất cả điện thoại lẫn mã', '/tai-khoan-gia-dinh'],
    ['Nhật ký toàn vẹn', x.activity_chain_ok ? 'ok' : 'bad', x.activity_chain_ok ? 'Chuỗi băm khớp' : 'Phát hiện nhật ký bị sửa — kiểm tra ngay', '/nhat-ky'],
    ['Trợ lý AI', 'ok', x.ai_enabled ? `Đang bật · tháng này ${Number(x.ai_month_spent_usd).toFixed(4)} USD` : 'Đang tắt (0 đồng)', '/tro-ly'],
    ['Module', x.modules_enabled === 18 ? 'ok' : 'warn', `${x.modules_enabled}/18 đã bật · ${x.members} thành viên · ${x.trash_items} mục trong thùng rác`],
  ];
  const bad = items.filter((i) => i[1] === 'bad').length, warn = items.filter((i) => i[1] === 'warn').length;
  return (
    <div>
      <PageHead title="Tình trạng hệ thống" sub="Kiểm tra nhanh mọi thứ cần để hệ thống chạy lâu dài, an toàn, 0 đồng.">
        <button className="btn secondary" onClick={h.reload}>Kiểm tra lại</button>
      </PageHead>
      <div className={`alert ${bad ? 'error' : warn ? 'warn' : 'ok'}`} style={{ marginBottom: 12 }}>{bad ? `${bad} mục cần xử lý ngay` : warn ? `${warn} mục nên xem` : 'Mọi thứ ổn ✓'}</div>
      <div className="card"><ul className="list">{items.map(([name, st, detail, link]) => (
        <li key={name} className="row"><span className={`health-${st}`} style={{ fontSize: '1.2rem' }}>{st === 'ok' ? '●' : st === 'warn' ? '▲' : '✖'}</span>
          <span className="grow"><b>{name}</b><div className="faint">{detail}</div></span>
          {st !== 'ok' && <Badge tone={st === 'bad' ? 'red' : 'amber'}>{st === 'bad' ? 'Cần xử lý' : 'Nên xem'}</Badge>}
          {link && <Link to={link} className="btn ghost small">Mở</Link>}</li>))}</ul></div>
    </div>
  );
}
