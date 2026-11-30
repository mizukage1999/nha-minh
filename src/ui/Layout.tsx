// Khung ứng dụng: thanh bên (máy tính), thanh trên + thanh dưới (điện thoại), tự khóa, báo mất mạng.
import { Icon, NAV_ICON } from './icons';
import { useUiPrefs } from '../lib/uiPrefs';
import { store } from '../lib/store';
import { PalettePicker } from './PalettePicker';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth, usePerms } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { Link, useRouter } from '../lib/router';
import { core, supabase } from '../lib/supabase';
import { ROLE_LABEL, Spinner } from './kit';

export interface NavItem { to: string; label: string; icon: string; admin?: boolean; owner?: boolean; adult?: boolean; mobile?: boolean; short?: string; need?: string; group: string }
export const NAV: NavItem[] = [
  { to: '/', label: 'Tổng quan', icon: '🏠', mobile: true, group: 'Hằng ngày' },
  { to: '/hop-thu', label: 'Family Inbox', icon: '📥', need: 'inbox', short: 'Inbox', group: 'Hằng ngày' },
  { to: '/lich', label: 'Lịch', icon: '📅', need: 'calendar', group: 'Hằng ngày' },
  { to: '/cong-viec', label: 'Công việc', icon: '✅', need: 'tasks', group: 'Hằng ngày' },
  { to: '/thong-bao', label: 'Thông báo', icon: '🔔', mobile: true, group: 'Hằng ngày' },
  { to: '/tro-ly', label: 'Trợ lý AI', icon: '✨', need: 'assistant', group: 'Hằng ngày' },
  { to: '/tai-chinh', label: 'Tài chính', icon: '💰', mobile: true, need: 'finance', group: 'Tiền bạc' },
  { to: '/hoa-don', label: 'Hóa đơn', icon: '🧾', need: 'bills', group: 'Tiền bạc' },
  { to: '/mua-sam', label: 'Mua sắm', icon: '🛒', mobile: true, need: 'shopping', group: 'Tiền bạc' },
  { to: '/the-thong-tin', label: 'Thẻ thông tin', icon: '🪪', need: 'infocard', group: 'Gia đình' },
  { to: '/thanh-vien', label: 'Hồ sơ thành viên', icon: '👨‍👩‍👧', mobile: true, short: 'Thành viên', group: 'Gia đình' },
  { to: '/cay-gia-dinh', label: 'Cây gia đình', icon: '🌳', need: 'family_tree', group: 'Gia đình' },
  { to: '/suc-khoe', label: 'Sức khỏe', icon: '🩺', need: 'health', group: 'Gia đình' },
  { to: '/giay-to', label: 'Giấy tờ', icon: '🪪', need: 'documents', group: 'Gia đình' },
  { to: '/kho-bao-mat', label: 'Family Vault', icon: '🔐', need: 'vault', group: 'Gia đình' },
  { to: '/nha-cua', label: 'Nhà cửa & tài sản', icon: '🏡', need: 'home', group: 'Gia đình' },
  { to: '/so-tay', label: 'Thực đơn & sổ tay', icon: '🍲', need: 'notebook', group: 'Gia đình' },
  { to: '/album', label: 'Album & kỷ niệm', icon: '🖼️', need: 'album', short: 'Album', group: 'Kỷ niệm' },
  { to: '/hanh-trinh-cua-be', label: 'Hành trình của bé', icon: '👶', need: 'baby', group: 'Kỷ niệm' },
  { to: '/hop-thoi-gian', label: 'Hộp thời gian', icon: '⏳', need: 'time_capsule', group: 'Kỷ niệm' },
  { to: '/tai-khoan-gia-dinh', label: 'Tài khoản & vai trò', icon: '🔑', group: 'Hệ thống' },
  { to: '/phan-quyen', label: 'Phân quyền', icon: '🧩', admin: true, group: 'Hệ thống' },
  { to: '/thung-rac', adult: true, label: 'Thùng rác', icon: '🗑️', group: 'Hệ thống' },
  { to: '/nhat-ky', adult: true, label: 'Nhật ký hoạt động', icon: '📜', group: 'Hệ thống' },
  { to: '/sao-luu', adult: true, label: 'Sao lưu & xuất dữ liệu', icon: '💾', group: 'Hệ thống' },
  { to: '/tinh-trang', label: 'Tình trạng hệ thống', icon: '🩻', admin: true, group: 'Hệ thống' },
  { to: '/bao-mat', label: 'Bảo mật', icon: '🛡️', group: 'Hệ thống' },
  { to: '/cai-dat', label: 'Cài đặt', icon: '⚙️', admin: true, group: 'Hệ thống' },
];
const GROUPS = ['Hằng ngày', 'Tiền bạc', 'Gia đình', 'Kỷ niệm', 'Hệ thống'];

type Perms = ReturnType<typeof usePerms>;
export function navAllowed(n: NavItem, perms: Perms) {
  if (n.admin && !perms.isAdmin) return false;
  if (n.adult && !perms.isAdult) return false;
  if (!n.need) return true;
  if (n.need === 'infocard') return perms.can('health') || perms.can('documents');
  if (n.need === 'finance') return perms.canFinance;
  if (n.need === 'shopping') return perms.canShopping;
  return perms.can(n.need);
}

function useUnread() {
  const [n, setN] = useState(0);
  const { path } = useRouter();
  useEffect(() => {
    core().from('notifications').select('id', { count: 'exact', head: true }).is('read_at', null)
      .then(({ count }) => setN(count ?? 0), () => {});
  }, [path]);
  return n;
}

function useOnline() {
  const [on, setOn] = useState(navigator.onLine);
  useEffect(() => {
    const a = () => setOn(true), b = () => setOn(false);
    window.addEventListener('online', a); window.addEventListener('offline', b);
    return () => { window.removeEventListener('online', a); window.removeEventListener('offline', b); };
  }, []);
  return on;
}

/** Tự khóa sau N phút không thao tác: phải nhập lại mật khẩu (và mã 2 lớp nếu có). */
function useIdleLock(minutes: number) {
  const [locked, setLocked] = useState(() => store.get('nm-locked', 'session') === '1');
  const last = useRef(Date.now());
  useEffect(() => {
    const bump = () => { last.current = Date.now(); };
    const evs = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => {
      if (Date.now() - last.current > minutes * 60_000) { setLocked(true); store.set('nm-locked', '1', 'session'); }
    }, 15_000);
    return () => { evs.forEach((e) => window.removeEventListener(e, bump)); clearInterval(t); };
  }, [minutes]);
  const unlock = () => { last.current = Date.now(); setLocked(false); store.remove('nm-locked', 'session'); };
  return { locked, unlock };
}

function LockScreen({ onUnlock }: { onUnlock: () => void }) {
  const { me, signOut, refresh } = useAuth();
  const [pw, setPw] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  return (
    <div className="lock-screen">
      <form className="card auth-card stack" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setErr(null);
        try {
          const { error } = await supabase.auth.signInWithPassword({ email: me!.email, password: pw });
          if (error) throw error;
          onUnlock(); await refresh();   // nếu có 2 lớp, ứng dụng sẽ yêu cầu nhập mã tiếp
        } catch (x) { setErr(friendlyError(x)); } finally { setBusy(false); }
      }}>
        <div className="brand" style={{ justifyContent: 'center' }}><img src="/icon.svg" alt="" />Nhà Mình đã tự khóa</div>
        <p className="muted" style={{ textAlign: 'center' }}>Vì không có thao tác trong một thời gian. Nhập mật khẩu của {me?.email} để tiếp tục.</p>
        <input type="password" autoFocus required value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" />
        {err && <div className="alert error">{err}</div>}
        <button className="btn block" disabled={busy}>{busy ? <Spinner /> : 'Mở khóa'}</button>
        <button type="button" className="btn ghost small" onClick={() => { store.remove('nm-locked', 'session'); void signOut(); }}>Đăng xuất</button>
      </form>
    </div>
  );
}

export function Layout({ children }: { children: ReactNode }) {
  const { me, signOut } = useAuth();
  const perms = usePerms();
  const { path } = useRouter();
  const unread = useUnread();
  const online = useOnline();
  const { locked, unlock } = useIdleLock(me?.membership?.auto_lock_minutes ?? 15);
  const { prefs } = useUiPrefs();
  const items = NAV.filter((n) => navAllowed(n, perms));
  // Thanh dưới điện thoại: Tổng quan + 4 mục người dùng chọn (hoặc mặc định) + Thêm
  const chosen = (prefs.bottom_nav ?? NAV.filter((n) => n.mobile && n.to !== '/').map((n) => n.to))
    .map((t) => items.find((n) => n.to === t)).filter((n): n is NavItem => !!n).slice(0, 4);
  const bottomItems = [items.find((n) => n.to === '/')!, ...chosen];
  const isActive = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));

  if (locked) return <LockScreen onUnlock={unlock} />;
  return (
    <>
      {!online && <div className="offline-banner">Đang mất mạng — dữ liệu sẽ không lưu được cho đến khi có mạng lại.</div>}
      <header className="topbar">
        <div className="brand"><img src="/icon.svg" alt="" />Nhà Mình</div>
        <span className="row" style={{ gap: 4 }}><Link to="/tim-kiem" className="btn ghost small" aria-label="Tìm kiếm"><Icon name="search" /></Link><Link to="/menu" className="btn ghost small" aria-label="Menu"><Icon name="menu" /></Link></span>
      </header>
      <div className="shell">
        <nav className="sidebar" aria-label="Điều hướng chính">
          <div className="brand"><img src="/icon.svg" alt="" /><div>{me?.membership?.family_name ?? 'Nhà Mình'}<small>NHÀ MÌNH · FAMILY HUB</small></div></div>
          <Link to="/tim-kiem" className={`nav-link search-link ${isActive('/tim-kiem') ? 'active' : ''}`}><span className="ico" aria-hidden><Icon name="search" size={18} /></span>Tìm kiếm…</Link>
          {GROUPS.map((g, gi) => {
            const list = items.filter((n) => n.group === g);
            if (!list.length) return null;
            return <div key={g} className="nav-group" data-g={gi}><div className="nav-group-title">{g}</div>{list.map((n) => (
              <Link key={n.to} to={n.to} className={`nav-link ${isActive(n.to) ? 'active' : ''}`}>
                <span className="ico" aria-hidden><Icon name={NAV_ICON[n.to] ?? "circle"} size={18} /></span>{n.label}
                {n.to === '/thong-bao' && unread > 0 && <span className="nav-badge">{unread}</span>}
              </Link>))}</div>;
          })}
          <div className="spacer" />
          <div className="nav-sep" />
          <div className="faint" style={{ padding: '0 10px' }}>
            {me?.membership?.display_name} · {ROLE_LABEL[me?.membership?.role ?? ''] ?? ''}
            {perms.aal2 ? ' · 2 lớp ✓' : ''}
          </div>
          <button className="btn ghost small" style={{ margin: '6px 4px 0', justifyContent: 'flex-start' }} onClick={signOut}>Đăng xuất</button>
        </nav>
        <main className="main">{children}</main>
      </div>
      <nav className="bottom-nav" aria-label="Điều hướng nhanh">
        {bottomItems.map((n) => (
          <Link key={n.to} to={n.to} className={isActive(n.to) ? 'active' : ''}>
            <span className="ico" aria-hidden><Icon name={NAV_ICON[n.to] ?? "circle"} size={22} /></span><span className="lbl">{n.to === '/' ? 'Trang chủ' : (n.short ?? n.label)}</span>
            {n.to === '/thong-bao' && unread > 0 && <span className="dot-badge">{unread}</span>}
          </Link>
        ))}
        <Link to="/menu" className={path === '/menu' ? 'active' : ''}><span className="ico" aria-hidden><Icon name="menu" size={22} /></span><span className="lbl">Thêm</span></Link>
      </nav>
    </>
  );
}

/** Trang menu đầy đủ cho điện thoại. */
export function MenuPage() {
  const perms = usePerms();
  const { signOut, me } = useAuth();
  return (
    <div className="stack">
      <h1>Menu</h1>
      <Link to="/tim-kiem" className="card row" style={{ color: 'inherit' }}><Icon name="search" /> Tìm trong cả nhà…</Link>
      {GROUPS.map((g, gi) => {
        const list = NAV.filter((n) => n.group === g && navAllowed(n, perms));
        if (!list.length) return null;
        return <div key={g} className="card nav-group" data-g={gi}><div className="nav-group-title">{g}</div><ul className="list menu-grid">
          {list.map((n) => <li key={n.to}><Link to={n.to} className="grow row" style={{ color: 'inherit' }}><span className="menu-ico" aria-hidden><Icon name={NAV_ICON[n.to] ?? "circle"} size={18} /></span>{n.label}</Link></li>)}
        </ul></div>;
      })}
      <div className="card row">
        <div className="grow"><b>{me?.membership?.display_name}</b><div className="faint">{me?.email}</div></div>
        <PalettePicker />
        <Link to="/?tuy-chinh=1" className="card row" style={{ color: 'inherit' }}>⚙️ Tùy chỉnh trang chính & thanh dưới</Link>
        <button className="btn secondary" onClick={signOut}>Đăng xuất</button>
      </div>
    </div>
  );
}
