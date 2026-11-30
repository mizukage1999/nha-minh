// Xác thực lại trước khi mở thông tin nhạy cảm (số giấy tờ, tệp giấy tờ được bảo vệ, khu vực riêng trên trang chính).
// Database tự kiểm tra (core.recent_auth: JWT có lần nhập mật khẩu / mã 2 lớp trong 10 phút gần nhất) —
// màn hình này chỉ giúp người dùng làm việc đó rồi thử lại.
import { createContext, useCallback, useContext, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { useAuth } from './auth';
import { friendlyError } from './errors';
import { core, supabase } from './supabase';
import { Modal, Spinner } from '../ui/kit';

const WINDOW_SEC = 9 * 60;   // giao diện coi là còn hiệu lực 9 phút (database cho 10 phút) để tránh hụt giờ

/** Số giây kể từ lần xác thực gần nhất ghi trong JWT (amr). null = không đọc được. */
export function secondsSinceAuth(accessToken: string | undefined | null): number | null {
  if (!accessToken) return null;
  try {
    const payload = JSON.parse(atob(accessToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))) as { amr?: { timestamp?: number }[] };
    const ts = Math.max(...(payload.amr ?? []).map((a) => Number(a.timestamp) || 0));
    return ts > 0 ? Math.floor(Date.now() / 1000) - ts : null;
  } catch { return null; }
}

/** Lỗi do database báo "cần xác thực lại". */
export function needsReauth(e: unknown): boolean {
  const x = e as { hint?: string; message?: string } | null;
  return x?.hint === 'reauth' || /xác thực lại/i.test(x?.message ?? '');
}

interface Ctx { ensure: (reason?: string) => Promise<boolean>; isFresh: () => boolean }
const ReauthCtx = createContext<Ctx>({ ensure: async () => false, isFresh: () => false });
export const useReauth = () => useContext(ReauthCtx);

export function ReauthProvider({ children }: { children: ReactNode }) {
  const { session, me, refresh } = useAuth();
  const [ask, setAsk] = useState<string | null>(null);
  const waiter = useRef<((ok: boolean) => void) | null>(null);

  const isFresh = useCallback(() => {
    const s = secondsSinceAuth(session?.access_token);
    return s !== null && s < WINDOW_SEC;
  }, [session]);

  const ensure = useCallback((reason = 'Để bảo vệ thông tin nhạy cảm, vui lòng xác thực lại.') => {
    if (isFresh()) return Promise.resolve(true);
    return new Promise<boolean>((resolve) => { waiter.current = resolve; setAsk(reason); });
  }, [isFresh]);

  const done = (ok: boolean) => { setAsk(null); waiter.current?.(ok); waiter.current = null; };

  return (
    <ReauthCtx.Provider value={{ ensure, isFresh }}>
      {children}
      {ask !== null && me && (
        <ReauthModal reason={ask} email={me.email} familyId={me.membership?.family_id ?? null}
          onDone={async (ok) => { if (ok) await refresh(); done(ok); }} />
      )}
    </ReauthCtx.Provider>
  );
}

function ReauthModal({ reason, email, familyId, onDone }: { reason: string; email: string; familyId: string | null; onDone: (ok: boolean) => void }) {
  const [factorId, setFactorId] = useState<string | null | undefined>(undefined);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  // Có bật 2 lớp → dùng mã 6 số (giữ nguyên phiên 2 lớp); chưa bật → nhập lại mật khẩu.
  useEffect(() => {
    let alive = true;
    supabase.auth.mfa.listFactors().then(({ data }) => alive && setFactorId(data?.totp?.find((f) => f.status === 'verified')?.id ?? null), () => alive && setFactorId(null));
    return () => { alive = false; };
  }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setErr(null);
    try {
      if (factorId) {
        const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId, code: value.trim() });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signInWithPassword({ email, password: value });
        if (error) throw error;
      }
      if (familyId) await core().rpc('log_reauth', { p_family: familyId }).then(() => {}, () => {});
      onDone(true);
    } catch (x) { setErr(friendlyError(x)); } finally { setBusy(false); }
  };

  return (
    <Modal title="Xác thực lại" onClose={() => onDone(false)}>
      <form className="stack" onSubmit={submit}>
        <p className="muted" style={{ margin: 0 }}>{reason}</p>
        {factorId === undefined ? <Spinner /> : factorId ? (
          <label className="field">Mã 6 số trong ứng dụng xác thực
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} autoFocus required value={value} onChange={(e) => setValue(e.target.value.replace(/\D/g, ''))} />
          </label>
        ) : (
          <label className="field">Mật khẩu của {email}
            <input type="password" autoComplete="current-password" autoFocus required value={value} onChange={(e) => setValue(e.target.value)} />
          </label>
        )}
        <span className="hint">Có hiệu lực 10 phút. Mỗi lần xác thực được ghi vào nhật ký.</span>
        {err && <div className="alert error">{err}</div>}
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={() => onDone(false)}>Hủy</button>
          <button className="btn" disabled={busy || factorId === undefined}>{busy ? <Spinner /> : 'Xác nhận'}</button>
        </div>
      </form>
    </Modal>
  );
}
