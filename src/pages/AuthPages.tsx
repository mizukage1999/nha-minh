// Các màn hình trước khi vào ứng dụng: đăng nhập, quên/đặt lại mật khẩu, khởi tạo, chấp nhận lời mời.
import { useState, type FormEvent, type ReactNode } from 'react';
import { useAuth } from '../lib/auth';
import { friendlyError, unwrap } from '../lib/errors';
import { Link, useRouter } from '../lib/router';
import { passwordProblem } from '../lib/security';
import { core, supabase } from '../lib/supabase';
import { Spinner } from '../ui/kit';

export function AuthLayout({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="auth-page">
      <div className="card auth-card">
        <div className="brand"><img src="/icon.svg" alt="" /><div>Nhà Mình<small>FAMILY HUB</small></div></div>
        <h1 style={{ textAlign: 'center', fontSize: '1.2rem' }}>{title}</h1>
        {children}
      </div>
    </div>
  );
}

function useSubmit() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const submit = (fn: () => Promise<string | void>) => async (e: FormEvent) => {
    e.preventDefault(); setBusy(true); setError(null);
    try { const r = await fn(); if (r) setDone(r); } catch (err) { setError(friendlyError(err)); } finally { setBusy(false); }
  };
  return { busy, error, done, submit, setError };
}

export function LoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const s = useSubmit();
  return (
    <AuthLayout title="Đăng nhập">
      <form className="stack" onSubmit={s.submit(async () => {
        const { error } = await supabase.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
      })}>
        <label className="field">Email<input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
        <label className="field">Mật khẩu<input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
        {s.error && <div className="alert error">{s.error}</div>}
        <button className="btn block" disabled={s.busy}>{s.busy ? <Spinner /> : 'Đăng nhập'}</button>
        <div style={{ textAlign: 'center' }}><Link to="/quen-mat-khau">Quên mật khẩu?</Link></div>
        <p className="faint" style={{ textAlign: 'center' }}>Tài khoản do quản trị viên gia đình mời. Hệ thống không cho tự đăng ký.</p>
      </form>
    </AuthLayout>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState('');
  const s = useSubmit();
  return (
    <AuthLayout title="Quên mật khẩu">
      {s.done ? <div className="alert ok">{s.done}</div> : (
        <form className="stack" onSubmit={s.submit(async () => {
          const { error } = await supabase.auth.resetPasswordForEmail(email.trim(), { redirectTo: `${location.origin}/dat-lai-mat-khau` });
          if (error) throw error;
          return 'Nếu email có trong hệ thống, bạn sẽ nhận được thư hướng dẫn đặt lại mật khẩu trong vài phút.';
        })}>
          <label className="field">Email<input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></label>
          {s.error && <div className="alert error">{s.error}</div>}
          <button className="btn block" disabled={s.busy}>{s.busy ? <Spinner /> : 'Gửi thư đặt lại mật khẩu'}</button>
        </form>
      )}
      <div style={{ textAlign: 'center', marginTop: 12 }}><Link to="/dang-nhap">← Quay lại đăng nhập</Link></div>
    </AuthLayout>
  );
}

/** Đặt mật khẩu mới: dùng sau khi bấm link trong thư đặt lại mật khẩu HOẶC thư mời. */
export function SetPasswordForm({ onDone, submitText = 'Lưu mật khẩu' }: { onDone: () => void; submitText?: string }) {
  const [pw, setPw] = useState(''); const [pw2, setPw2] = useState('');
  const s = useSubmit();
  return (
    <form className="stack" onSubmit={s.submit(async () => {
      const p = passwordProblem(pw); if (p) throw new Error(p);
      if (pw !== pw2) throw new Error('Hai mật khẩu chưa khớp.');
      const { error } = await supabase.auth.updateUser({ password: pw });
      if (error) throw error;
      onDone();
    })}>
      <label className="field">Mật khẩu mới<span className="hint">Tối thiểu 10 ký tự, có chữ và số</span>
        <input type="password" autoComplete="new-password" required value={pw} onChange={(e) => setPw(e.target.value)} /></label>
      <label className="field">Nhập lại mật khẩu<input type="password" autoComplete="new-password" required value={pw2} onChange={(e) => setPw2(e.target.value)} /></label>
      {s.error && <div className="alert error">{s.error}</div>}
      <button className="btn block" disabled={s.busy}>{s.busy ? <Spinner /> : submitText}</button>
    </form>
  );
}

export function ResetPasswordPage() {
  const { session, refresh } = useAuth();
  const { navigate } = useRouter();
  if (!session) {
    return <AuthLayout title="Đặt lại mật khẩu"><div className="alert warn">Liên kết đã hết hạn hoặc không hợp lệ. Hãy yêu cầu thư mới.</div>
      <div style={{ textAlign: 'center', marginTop: 12 }}><Link to="/quen-mat-khau">Gửi lại thư</Link></div></AuthLayout>;
  }
  return <AuthLayout title="Đặt mật khẩu mới"><SetPasswordForm onDone={async () => { await refresh(); navigate('/', true); }} /></AuthLayout>;
}

export function BootstrapPage() {
  const { refresh, me } = useAuth();
  const [family, setFamily] = useState('Nhà Mình');
  const [name, setName] = useState('');
  const s = useSubmit();
  return (
    <AuthLayout title="Khởi tạo gia đình">
      <p className="muted" style={{ textAlign: 'center' }}>Bạn là chủ hệ thống ({me?.email}). Bước này chỉ làm một lần.</p>
      <form className="stack" onSubmit={s.submit(async () => {
        await unwrap(core().rpc('bootstrap_owner', { p_family_name: family.trim(), p_display_name: name.trim() }));
        await refresh();
      })}>
        <label className="field">Tên gia đình<input required maxLength={100} value={family} onChange={(e) => setFamily(e.target.value)} /></label>
        <label className="field">Tên hiển thị của bạn<span className="hint">Ví dụ: Mẹ, Bố, Rose</span>
          <input required maxLength={100} value={name} onChange={(e) => setName(e.target.value)} /></label>
        {s.error && <div className="alert error">{s.error}</div>}
        <button className="btn block" disabled={s.busy}>{s.busy ? <Spinner /> : 'Khởi tạo'}</button>
      </form>
    </AuthLayout>
  );
}

export function AcceptInvitePage() {
  const { me, refresh, signOut } = useAuth();
  const [step, setStep] = useState<'password' | 'accept'>('password');
  const s = useSubmit();
  return (
    <AuthLayout title="Tham gia gia đình">
      <p className="muted" style={{ textAlign: 'center' }}>
        Bạn được mời vào <b>{me?.membership?.family_name}</b> với tên <b>{me?.membership?.display_name}</b>.
      </p>
      {step === 'password' ? (
        <>
          <p className="faint">Bước 1/2: đặt mật khẩu để đăng nhập lần sau.</p>
          <SetPasswordForm submitText="Tiếp tục" onDone={() => setStep('accept')} />
        </>
      ) : (
        <form className="stack" onSubmit={s.submit(async () => { await unwrap(core().rpc('accept_invitation')); await refresh(); })}>
          <p className="faint">Bước 2/2: xác nhận tham gia. Dữ liệu cá nhân của bạn mặc định là riêng tư.</p>
          {s.error && <div className="alert error">{s.error}</div>}
          <button className="btn block" disabled={s.busy}>{s.busy ? <Spinner /> : 'Tham gia gia đình'}</button>
        </form>
      )}
      <div style={{ textAlign: 'center', marginTop: 12 }}><button className="btn ghost small" onClick={signOut}>Đăng xuất</button></div>
    </AuthLayout>
  );
}

export function NoFamilyPage() {
  const { me, signOut } = useAuth();
  return (
    <AuthLayout title="Chưa thuộc gia đình nào">
      <div className="alert info">
        {me?.installation_ready
          ? <>Tài khoản <b>{me?.email}</b> chưa được mời vào gia đình nào, hoặc đã bị tạm khóa. Hãy liên hệ quản trị viên gia đình.</>
          : <>Hệ thống chưa được cài đặt xong: chưa khai báo email chủ hệ thống. Xem <b>docs/SETUP.md, bước 4</b>.</>}
      </div>
      <div className="form-actions"><button className="btn secondary" onClick={signOut}>Đăng xuất</button></div>
    </AuthLayout>
  );
}
