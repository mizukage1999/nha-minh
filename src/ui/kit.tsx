// Thành phần giao diện dùng chung.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { friendlyError } from '../lib/errors';
import { initials } from '../lib/format';

// ---------- Thông báo nhanh (toast) ----------
interface Toast { id: number; text: string; kind: 'ok' | 'error' }
const ToastCtx = createContext<{ ok: (t: string) => void; error: (e: unknown) => void }>({ ok: () => {}, error: () => {} });

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<Toast[]>([]);
  const push = useCallback((text: string, kind: Toast['kind']) => {
    const id = Date.now() + Math.random();
    setItems((xs) => [...xs, { id, text, kind }]);
    setTimeout(() => setItems((xs) => xs.filter((x) => x.id !== id)), kind === 'error' ? 7000 : 3500);
  }, []);
  const api = { ok: (t: string) => push(t, 'ok'), error: (e: unknown) => push(friendlyError(e), 'error') };
  return (
    <ToastCtx.Provider value={api}>
      {children}
      <div className="toast-wrap" role="status" aria-live="polite">
        {items.map((t) => <div key={t.id} className={`toast ${t.kind === 'error' ? 'error' : ''}`}>{t.text}</div>)}
      </div>
    </ToastCtx.Provider>
  );
}
export const useToast = () => useContext(ToastCtx);

// ---------- Tải dữ liệu ----------
/** Gọi hàm tải, trả về {data, loading, error, reload}. */
export function useLoad<T>(fn: () => Promise<T>, deps: unknown[] = []) {
  const [state, setState] = useState<{ data: T | null; loading: boolean; error: unknown }>({ data: null, loading: true, error: null });
  const [tick, setTick] = useState(0);
  useEffect(() => {
    let alive = true;
    setState((s) => ({ ...s, loading: true, error: null }));
    fn().then((data) => alive && setState({ data, loading: false, error: null }),
              (error) => alive && setState({ data: null, loading: false, error }));
    return () => { alive = false; };
  }, [...deps, tick]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, reload: () => setTick((t) => t + 1) };
}

/** Bọc thao tác bất đồng bộ: khóa nút khi đang chạy, báo lỗi/thành công. */
export function useAction() {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const run = async <T,>(fn: () => Promise<T>, okText?: string): Promise<T | undefined> => {
    setBusy(true);
    try { const r = await fn(); if (okText) toast.ok(okText); return r; }
    catch (e) { toast.error(e); return undefined; }
    finally { setBusy(false); }
  };
  return { busy, run };
}

// ---------- Thành phần ----------
export function Spinner() { return <span className="spinner" aria-label="Đang tải" />; }
export function Loading() { return <div className="center"><Spinner /></div>; }

export function ErrorBox({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  return (
    <div className="alert error row">
      <span className="grow">{friendlyError(error)}</span>
      {onRetry && <button className="btn small secondary" onClick={onRetry}>Thử lại</button>}
    </div>
  );
}

export function Empty({ icon, children }: { icon: string; children: ReactNode }) {
  return <div className="empty"><span className="ico" aria-hidden>{icon}</span>{children}</div>;
}

export function PageHead({ title, sub, children }: { title: string; sub?: ReactNode; children?: ReactNode }) {
  return (
    <div className="page-head">
      <div><h1>{title}</h1>{sub && <p>{sub}</p>}</div>
      {children && <div className="row">{children}</div>}
    </div>
  );
}

export function Avatar({ name, url, size }: { name: string; url?: string | null; size?: 'lg' }) {
  return <span className={`avatar ${size ?? ''}`} aria-hidden>{url ? <img src={url} alt="" /> : initials(name)}</span>;
}

export function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <div className="card-head"><h2>{title}</h2><button className="btn ghost small" onClick={onClose} aria-label="Đóng">✕</button></div>
        {children}
      </div>
    </div>
  );
}

/** Hộp xác nhận. Nếu có `typeToConfirm`, người dùng phải gõ đúng cụm đó (cho thao tác không hoàn tác được). */
export function Confirm({ title, children, confirmText = 'Xác nhận', danger, typeToConfirm, onConfirm, onClose }: {
  title: string; children: ReactNode; confirmText?: string; danger?: boolean; typeToConfirm?: string;
  onConfirm: (typed: string) => Promise<unknown> | void; onClose: () => void;
}) {
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const ok = !typeToConfirm || typed.trim().toUpperCase() === typeToConfirm;
  return (
    <Modal title={title} onClose={onClose}>
      <div className="stack">
        <div>{children}</div>
        {typeToConfirm && (
          <label className="field">Gõ <b>{typeToConfirm}</b> để xác nhận
            <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus />
          </label>
        )}
        <div className="form-actions">
          <button className="btn secondary" onClick={onClose}>Hủy</button>
          <button className={`btn ${danger ? 'danger' : ''}`} disabled={!ok || busy}
            onClick={async () => { setBusy(true); try { await onConfirm(typed.trim().toUpperCase()); } finally { setBusy(false); } }}>
            {busy ? <Spinner /> : confirmText}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone?: 'green' | 'amber' | 'red' }) {
  return <span className={`badge ${tone ?? ''}`}>{children}</span>;
}

export const ROLE_LABEL: Record<string, string> = {
  owner: 'Chủ hệ thống', admin: 'Quản trị viên', backup_admin: 'Quản trị dự phòng',
  adult: 'Người lớn', child: 'Con', guest: 'Khách',
};
export const VIS_LABEL: Record<string, string> = { private: 'Chỉ mình tôi', admins: 'Quản trị viên', adults: 'Người lớn', family: 'Cả nhà' };
const VIS_OPTIONS: [string, string][] = [
  ['private', 'Chỉ mình tôi'],
  ['adults', 'Người lớn trong nhà (trẻ em không thấy)'],
  ['family', 'Cả nhà (kể cả trẻ em có quyền)'],
  ['admins', 'Chỉ quản trị viên'],
];
/** Chọn "Ai được xem" dùng chung — 4 mức, database kiểm tra (core.row_visible). */
export function VisibilitySelect({ value, onChange, label = 'Ai được xem', hint }: { value: string; onChange: (v: string) => void; label?: string; hint?: string }) {
  return (
    <label className="field">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {VIS_OPTIONS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}
      </select>
      {hint && <span className="hint">{hint}</span>}
    </label>
  );
}
