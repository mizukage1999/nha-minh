// Bộ định tuyến nhỏ dựa trên History API (không cần thư viện ngoài).
import { createContext, useContext, useEffect, useState, type AnchorHTMLAttributes, type ReactNode } from 'react';

interface RouterState { path: string; navigate: (to: string, replace?: boolean) => void }
const Ctx = createContext<RouterState>({ path: '/', navigate: () => {} });

// Chế độ "bộ nhớ" (bản xem thử nhúng trong khung): không đụng tới địa chỉ trình duyệt.
const memory = () => (window as unknown as { __NM_MEMORY_ROUTER__?: boolean }).__NM_MEMORY_ROUTER__ === true;
let memSearch = '';
export const currentSearch = () => (memory() ? memSearch : window.location.search);
/** Đổi địa chỉ mà không chuyển trang (an toàn trong khung nhúng). */
export function replaceUrl(to: string) { if (memory()) { memSearch = new URL(to, 'http://x').search; return; } try { window.history.replaceState(null, '', to); } catch { /* bỏ qua */ } }

export function RouterProvider({ children }: { children: ReactNode }) {
  const [path, setPath] = useState(() => (memory() ? '/' : window.location.pathname));
  useEffect(() => {
    const onPop = () => setPath(window.location.pathname);
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);
  const navigate = (to: string, replace = false) => {
    const u = new URL(to, 'http://x');
    if (memory()) { memSearch = u.search; setPath(u.pathname); window.scrollTo(0, 0); return; }
    if (to === window.location.pathname + window.location.search) return;
    try { if (replace) window.history.replaceState(null, '', to); else window.history.pushState(null, '', to); } catch { /* khung nhúng chặn đổi địa chỉ */ }
    setPath(u.pathname);
    window.scrollTo(0, 0);
  };
  // Bản xem thử (khung nhúng): cho thanh "Xem như…" chuyển trang.
  if (memory()) (window as unknown as { __NM_NAV__?: (to: string) => void }).__NM_NAV__ = navigate;
  return <Ctx.Provider value={{ path, navigate }}>{children}</Ctx.Provider>;
}

export const useRouter = () => useContext(Ctx);

/** So khớp mẫu đường dẫn có tham số, vd "/thanh-vien/:id". */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split('/').filter(Boolean);
  const a = path.split('/').filter(Boolean);
  if (p.length !== a.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    if (p[i].startsWith(':')) params[p[i].slice(1)] = decodeURIComponent(a[i]);
    else if (p[i] !== a[i]) return null;
  }
  return params;
}

export function Link({ to, children, className, onClick, ...rest }: { to: string; children: ReactNode } & AnchorHTMLAttributes<HTMLAnchorElement>) {
  const { navigate } = useRouter();
  return (
    <a href={to} className={className} {...rest}
      onClick={(e) => {
        onClick?.(e);
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault(); navigate(to);
      }}>{children}</a>
  );
}

export function Redirect({ to }: { to: string }) {
  const { navigate } = useRouter();
  useEffect(() => { navigate(to, true); }, [to]);   // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}
