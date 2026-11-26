// Xác thực 2 lớp (TOTP bằng ứng dụng như Google Authenticator / Microsoft Authenticator).
import { useEffect, useState } from 'react';
import { useAuth } from '../lib/auth';
import { friendlyError, unwrap } from '../lib/errors';
import { generateRecoveryCodes } from '../lib/security';
import { core, supabase } from '../lib/supabase';
import { Spinner } from '../ui/kit';
import { AuthLayout } from './AuthPages';

/** Nhập mã 6 số khi đăng nhập (đã bật 2 lớp). Có lối thoát: dùng mã khôi phục. */
export function MfaChallengePage() {
  const { refresh, signOut } = useAuth();
  const [code, setCode] = useState('');
  const [mode, setMode] = useState<'totp' | 'recovery'>('totp');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const verify = async () => {
    setBusy(true); setError(null);
    try {
      const { data, error } = await supabase.auth.mfa.listFactors();
      if (error) throw error;
      const factor = data.totp[0];
      if (!factor) throw new Error('Không tìm thấy thiết bị xác thực. Hãy dùng mã khôi phục.');
      const { error: e2 } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
      if (e2) { await core().rpc('log_client_event', { p_family: null, p_action: 'mfa_failed' }).then(() => {}, () => {}); throw e2; }
      await refresh();
    } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
  };

  const recover = async () => {
    setBusy(true); setError(null);
    try {
      const { data, error } = await supabase.functions.invoke('recover-mfa', { body: { code: code.trim().toUpperCase() } });
      if (error) {
        const ctx = (error as { context?: Response }).context;
        const body = ctx ? await ctx.json().catch(() => null) : null;
        throw new Error(body?.error ?? error.message);
      }
      if (!data?.ok) throw new Error('Không dùng được mã khôi phục.');
      await supabase.auth.refreshSession();
      await refresh();
    } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
  };

  return (
    <AuthLayout title="Xác thực 2 lớp">
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void (mode === 'totp' ? verify() : recover()); }}>
        {mode === 'totp' ? (
          <label className="field">Mã 6 số trong ứng dụng xác thực
            <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required autoFocus
              value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} style={{ fontSize: '1.4rem', letterSpacing: '.3em', textAlign: 'center' }} />
          </label>
        ) : (
          <label className="field">Mã khôi phục<span className="hint">Một trong 10 mã bạn đã lưu, dạng XXXX-XXXX-XXXX. Mỗi mã chỉ dùng được một lần.</span>
            <input required autoFocus value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} maxLength={14} />
          </label>
        )}
        {error && <div className="alert error">{error}</div>}
        <button className="btn block" disabled={busy}>{busy ? <Spinner /> : mode === 'totp' ? 'Xác nhận' : 'Dùng mã khôi phục'}</button>
        <button type="button" className="btn ghost block" onClick={() => { setMode(mode === 'totp' ? 'recovery' : 'totp'); setCode(''); setError(null); }}>
          {mode === 'totp' ? 'Mất điện thoại? Dùng mã khôi phục' : 'Quay lại nhập mã 6 số'}
        </button>
        {mode === 'recovery' && <p className="faint">Dùng mã khôi phục sẽ gỡ thiết bị xác thực cũ. Bạn cần bật lại 2 lớp ngay sau đó.</p>}
        <button type="button" className="btn ghost small" onClick={signOut}>Đăng xuất</button>
      </form>
    </AuthLayout>
  );
}

/** Bật 2 lớp: quét mã QR → nhập mã → nhận 10 mã khôi phục. */
export function MfaEnroll({ required, onDone }: { required?: boolean; onDone: () => void }) {
  const { refresh } = useAuth();
  const [factor, setFactor] = useState<{ id: string; qr: string; secret: string } | null>(null);
  const [code, setCode] = useState('');
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    (async () => {
      try {
        // Dọn các lần bật dở dang trước đó.
        const { data: list } = await supabase.auth.mfa.listFactors();
        for (const f of list?.all ?? []) if (f.status === 'unverified') await supabase.auth.mfa.unenroll({ factorId: f.id });
        const { data, error } = await supabase.auth.mfa.enroll({ factorType: 'totp', friendlyName: `Nhà Mình ${new Date().toISOString().slice(0, 10)}` });
        if (error) throw error;
        setFactor({ id: data.id, qr: data.totp.qr_code, secret: data.totp.secret });
      } catch (e) { setError(friendlyError(e)); }
    })();
  }, []);

  const verify = async () => {
    if (!factor) return;
    setBusy(true); setError(null);
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({ factorId: factor.id, code: code.trim() });
      if (error) throw error;
      const fresh = generateRecoveryCodes();
      await unwrap(core().rpc('set_recovery_codes', { p_codes: fresh }));
      await core().rpc('log_client_event', { p_family: null, p_action: 'mfa_enrolled' }).then(() => {}, () => {});
      setCodes(fresh);
    } catch (e) { setError(friendlyError(e)); } finally { setBusy(false); }
  };

  if (codes) return <RecoveryCodesView codes={codes} onDone={async () => { await refresh(); onDone(); }} />;

  return (
    <div className="stack">
      {required && <div className="alert warn">Tài khoản quản trị bắt buộc bật xác thực 2 lớp trước khi sử dụng.</div>}
      <ol style={{ paddingLeft: 18, margin: 0 }}>
        <li>Cài ứng dụng xác thực (Google Authenticator, Microsoft Authenticator…) trên điện thoại.</li>
        <li>Quét mã QR bên dưới (hoặc nhập mã bí mật).</li>
        <li>Nhập mã 6 số ứng dụng hiển thị.</li>
      </ol>
      {!factor && !error && <Spinner />}
      {factor && (
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <img className="qr" src={factor.qr} alt="Mã QR xác thực 2 lớp" />
          <div className="faint" style={{ wordBreak: 'break-all', maxWidth: 260 }}>Mã bí mật (nếu không quét được):<br /><code>{factor.secret}</code></div>
        </div>
      )}
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void verify(); }}>
        <label className="field">Mã 6 số
          <input inputMode="numeric" autoComplete="one-time-code" maxLength={6} required value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} />
        </label>
        {error && <div className="alert error">{error}</div>}
        <button className="btn" disabled={busy || !factor}>{busy ? <Spinner /> : 'Bật xác thực 2 lớp'}</button>
      </form>
    </div>
  );
}

export function RecoveryCodesView({ codes, onDone }: { codes: string[]; onDone: () => void }) {
  const [saved, setSaved] = useState(false);
  const download = () => {
    const text = `NHÀ MÌNH – MÃ KHÔI PHỤC XÁC THỰC 2 LỚP\nTạo lúc: ${new Date().toLocaleString('vi-VN')}\nMỗi mã chỉ dùng được MỘT lần. Cất ở nơi an toàn, không chụp gửi qua tin nhắn.\n\n${codes.join('\n')}\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain;charset=utf-8' }));
    a.download = 'nha-minh-ma-khoi-phuc.txt'; a.click();
    URL.revokeObjectURL(a.href);
  };
  return (
    <div className="stack">
      <div className="alert ok">Đã bật xác thực 2 lớp.</div>
      <p><b>Lưu 10 mã khôi phục này.</b> Khi mất điện thoại, mỗi mã giúp bạn vào lại tài khoản một lần. Mã chỉ hiện <b>một lần duy nhất</b>.</p>
      <div className="codes">{codes.map((c) => <span key={c}>{c}</span>)}</div>
      <div className="row">
        <button className="btn secondary" onClick={download}>Tải tệp .txt</button>
        <button className="btn secondary" onClick={() => window.print()}>In ra giấy</button>
      </div>
      <label className="check"><input type="checkbox" checked={saved} onChange={(e) => setSaved(e.target.checked)} /> Tôi đã cất giữ các mã này</label>
      <button className="btn" disabled={!saved} onClick={onDone}>Hoàn tất</button>
    </div>
  );
}

export function MfaRequiredPage() {
  const { signOut } = useAuth();
  return (
    <AuthLayout title="Bật xác thực 2 lớp">
      <MfaEnroll required onDone={() => {}} />
      <div style={{ textAlign: 'center', marginTop: 12 }}><button className="btn ghost small" onClick={signOut}>Đăng xuất</button></div>
    </AuthLayout>
  );
}
