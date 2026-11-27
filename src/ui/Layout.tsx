// Khung ứng dụng: thanh bên (máy tính), thanh trên + thanh dưới (điện thoại), tự khóa, báo mất mạng.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useAuth, usePerms } from '../lib/auth';
import { friendlyError } from '../lib/errors';
import { Link, useRouter } from '../lib/router';
import { core, supabase } from '../lib/supabase';
import { ROLE_LABEL, Spinner } from './kit';

interface NavItem { to: string; label: string; icon: string; admin?: boolean; mobile?: boolean; short?: string; need?: string }
const NAV: NavItem[] = [
  { to: '/', label: 'Tổng quan', icon: '🏠', mobile: true },
  { to: '/thanh-vien', label: 'Hồ sơ thành viên', icon: '👨‍👩‍👧', mobile: true, short: 'Thành viên' },
  { to: '/tai-chinh', label: 'Tài chính', icon: '💰', mobile: true, need: 'finance' },
  { to: '/hoa-don', label: 'Hóa đơn', icon: '🧾', need: 'finance' },
  { to: '/mua-sam', label: 'Mua sắm', icon: '🛒', mobile: true, need: 'shopping' },
  { to: '/hop-thu', label: 'Family Inbox', icon: '📥', need: 'inbox', short: 'Inbox' },
  { to: '/lich', label: 'Lịch', icon: '📅', need: 'calendar' },
  { to: '/cong-viec', label: 'Công việc', icon: '✅', need: 'tasks' },
  { to: '/suc-khoe', label: 'Sức khỏe', icon: '🩺', need: 'health' },
  { to: '/giay-to', label: 'Giấy tờ', icon: '🪪', need: 'documents' },
  { to: '/kho-bao-mat', label: 'Family Vault', icon: '🔐', need: 'vault' },
  { to: '/nha-cua', label: 'Nhà cửa & tài sản', icon: '🏠', need: 'home' },
  { to: '/so-tay', label: 'Thực đơn & sổ tay', icon: '🍲', need: 'notebook' },
  { to: '/album', label: 'Album & kỷ niệm', icon: '🖼️', need: 'album', short: 'Album' },
  { to: '/hanh-trinh-cua-be', label: 'Hành trình của bé', icon: '👶', need: 'baby' },
  { to: '/cay-gia-dinh', label: 'Cây gia đình', icon: '🌳', need: 'family_tree' },
  { to: '/hop-thoi-gian', label: 'Hộp thời gian', icon: '⏳', need: 'time_capsule' },
  { to: '/tro-ly', label: 'Trợ lý AI', icon: '✨', need: 'assistant' },
  { to: '/thong-bao', label: 'Thông báo', icon: '🔔', mobile: true },
  { to: '/tai-khoan-gia-dinh', label: 'Tài khoản & vai trò', icon: '🔑' },
  { to: '/thung-rac', label: 'Thùng rác', icon: '🗑️' },
  { to: '/nhat-ky', label: 'Nhật ký hoạt động', icon: '📜' },
  { to: '/sao-luu', label: 'Sao lưu & xuất dữ liệu', icon: '💾' },
  { to: '/bao-mat', label: 'Bảo mật', icon: '🛡️' },
  { to: '/cai-dat', label: 'Cài đặt', icon: '⚙️', admin: true },
];

type Perms = ReturnType<typeof usePerms>;
export function navAllowed(n: NavItem, perms: Perms) {
  if (n.admin && !perms.isAdmin) return false;
  if (!n.need) return true;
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
  const [locked, setLocked] = useState(() => sessionStorage.getItem('nm-locked') === '1');
  const last = useRef(Date.now());
  useEffect(() => {
    const bump = () => { last.current = Date.now(); };
    const evs = ['pointerdown', 'keydown', 'scroll', 'touchstart'];
    evs.forEach((e) => window.addEventListener(e, bump, { passive: true }));
    const t = setInterval(() => {
      if (Date.now() - last.current > minutes * 60_000) { setLocked(true); sessionStorage.setItem('nm-locked', '1'); }
    }, 15_000);
    return () => { evs.forEach((e) => window.removeEventListener(e, bump)); clearInterval(t); };
  }, [minutes]);
  const unlock = () => { last.current = Date.now(); setLocked(false); sessionStorage.removeItem('nm-locked'); };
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
        <button type="button" className="btn ghost small" onClick={() => { sessionStorage.removeItem('nm-locked'); void signOut(); }}>Đăng xuất</button>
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
  const items = NAV.filter((n) => navAllowed(n, perms));
  const isActive = (to: string) => (to === '/' ? path === '/' : path.startsWith(to));

  if (locked) return <LockScreen onUnlock={unlock} />;
  return (
    <>
      {!online && <div className="offline-banner">Đang mất mạng — dữ liệu sẽ không lưu được cho đến khi có mạng lại.</div>}
      <header className="topbar">
        <div className="brand"><img src="/icon.svg" alt="" />Nhà Mình</div>
        <Link to="/menu" className="btn ghost small" aria-label="Menu">☰</Link>
      </header>
      <div className="shell">
        <nav className="sidebar" aria-label="Điều hướng chính">
          <div className="brand"><img src="/icon.svg" alt="" /><div>{me?.membership?.family_name ?? 'Nhà Mình'}<small>NHÀ MÌNH · FAMILY HUB</small></div></div>
          {items.map((n) => (
            <Link key={n.to} to={n.to} className={`nav-link ${isActive(n.to) ? 'active' : ''}`}>
              <span className="ico" aria-hidden>{n.icon}</span>{n.label}
              {n.to === '/thong-bao' && unread > 0 && <span className="nav-badge">{unread}</span>}
            </Link>
          ))}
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
        {items.filter((n) => n.mobile).map((n) => (
          <Link key={n.to} to={n.to} className={isActive(n.to) ? 'active' : ''}>
            <span className="ico" aria-hidden>{n.icon}</span>{n.short ?? n.label}
            {n.to === '/thong-bao' && unread > 0 ? ` (${unread})` : ''}
          </Link>
        ))}
        <Link to="/menu" className={path === '/menu' ? 'active' : ''}><span className="ico" aria-hidden>☰</span>Thêm</Link>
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
      <div className="card">
        <ul className="list">
          {NAV.filter((n) => navAllowed(n, perms)).map((n) => (
            <li key={n.to}><Link to={n.to} className="grow row" style={{ color: 'inherit' }}><span aria-hidden>{n.icon}</span>{n.label}</Link></li>
          ))}
        </ul>
      </div>
      <div className="card row">
        <div className="grow"><b>{me?.membership?.display_name}</b><div className="faint">{me?.email}</div></div>
        <button className="btn secondary" onClick={signOut}>Đăng xuất</button>
      </div>
    </div>
  );
}
