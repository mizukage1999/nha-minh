// MODULE 12 — Family Vault: kho riêng mã hóa đầu cuối. Mật khẩu kho tách biệt mật khẩu đăng nhập, tự khóa.
// Mọi mã hóa / giải mã diễn ra trên thiết bị; máy chủ chỉ giữ dữ liệu đã mã hóa. Quản trị viên cũng không mở được.
import { Fragment, useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fileUrl, uploadBlob } from '../lib/files';
import { fmtDateTime } from '../lib/format';
import { core, familyVault } from '../lib/supabase';
import {
  createVault, decryptBytes, decryptJson, encryptBytes, encryptJson, passwordStrength, rewrapWithPassword,
  unlockWithPassword, unlockWithRecovery, type VaultKeyRow,
} from '../lib/vaultCrypto';
import { Confirm, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, useToast } from '../ui/kit';

interface VaultFile { id: string; name: string; type: string; size: number }
interface Payload { kind: string; title: string; body?: string; fields?: { label: string; value: string; secret?: boolean }[]; files?: VaultFile[] }
interface Row { id: string; ciphertext: string; iv: string; file_ids: string[]; updated_at: string }
interface Item extends Payload { id: string; updated_at: string; file_ids: string[] }
const KINDS: [string, string, string][] = [['ghi_chu', 'Ghi chú bí mật', '📝'], ['tai_khoan', 'Thông tin tài khoản', '👤'], ['tai_lieu', 'Tài liệu quan trọng', '📁'],
  ['di_chuc', 'Di nguyện, thư gửi gia đình', '✉️'], ['khac', 'Khác', '🔐']];
const BANNED = /(otp|m[aã] pin|\bpin\b|internet ?banking|smart ?otp|m[aã] x[aá]c (th[uự]c|nh[aậ]n) giao d[iị]ch)/i;

export function VaultPage() {
  const perms = usePerms();
  const status = useLoad(async () => {
    const [st] = await unwrap(familyVault().rpc('status')) as { has_vault: boolean; item_count: number; locked_until: string | null; auto_lock_minutes: number | null }[];
    const key = st.has_vault ? await unwrap(familyVault().from('keys').select('*').maybeSingle()) as (VaultKeyRow & { auto_lock_minutes: number }) | null : null;
    return { st, key };
  }, []);
  const [dek, setDek] = useState<CryptoKey | null>(null);
  if (!perms.can('vault')) return <Empty icon="🔒">Bạn chưa được cấp quyền dùng Family Vault.</Empty>;
  if (status.loading) return <Loading />;
  if (status.error) return <ErrorBox error={status.error} onRetry={status.reload} />;
  const { st, key } = status.data!;
  return (
    <div>
      <PageHead title="Family Vault" sub="Kho riêng mã hóa đầu cuối. Chỉ bạn mở được bằng mật khẩu kho — quản trị viên và máy chủ cũng không đọc được.">
        {dek && <button className="btn secondary" onClick={() => setDek(null)}>🔒 Khóa kho</button>}
      </PageHead>
      {!st.has_vault || !key ? <Setup onDone={(k) => { setDek(k); status.reload(); }} />
        : !dek ? <Unlock row={key} lockedUntil={st.locked_until} count={st.item_count} onUnlock={setDek} onChanged={status.reload} />
          : <Unlocked dek={dek} row={key} autoLock={key.auto_lock_minutes ?? 5} onLock={() => setDek(null)} onRekeyed={status.reload} />}
    </div>
  );
}

function Setup({ onDone }: { onDone: (dek: CryptoKey) => void }) {
  const perms = usePerms();
  const [p1, setP1] = useState(''); const [p2, setP2] = useState('');
  const [made, setMade] = useState<{ words: string; dek: CryptoKey } | null>(null);
  const [check, setCheck] = useState({ a: '', b: '', saved: false });
  const { busy, run } = useAction();
  const s = passwordStrength(p1);
  if (made) {
    const w = made.words.split(' ');
    const ok = check.saved && check.a.trim().toLowerCase() === w[4] && check.b.trim().toLowerCase() === w[16];
    return (
      <div className="card stack">
        <h2>Bước 2 — Chép mã khôi phục ra giấy</h2>
        <div className="alert warn">Đây là cách DUY NHẤT mở kho nếu bạn quên mật khẩu kho. Ứng dụng không lưu mã này ở đâu cả. Chép tay ra giấy, cất cùng chỗ với mã khôi phục 2 lớp. Mất cả mật khẩu kho lẫn mã này = mất dữ liệu trong kho.</div>
        <div className="codes recovery-words">{w.map((x, i) => <span key={i}><small>{i + 1}.</small> {x}</span>)}</div>
        <button type="button" className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => window.print()}>🖨 In trang này</button>
        <label className="check"><input type="checkbox" checked={check.saved} onChange={(e) => setCheck({ ...check, saved: e.target.checked })} /> Tôi đã chép đủ 24 tiếng</label>
        <div className="form-grid">
          <label className="field">Tiếng thứ 5<input value={check.a} onChange={(e) => setCheck({ ...check, a: e.target.value })} autoComplete="off" /></label>
          <label className="field">Tiếng thứ 17<input value={check.b} onChange={(e) => setCheck({ ...check, b: e.target.value })} autoComplete="off" /></label>
        </div>
        <div className="form-actions"><button className="btn" disabled={!ok} onClick={() => onDone(made.dek)}>Xong, mở kho</button></div>
      </div>
    );
  }
  return (
    <form className="card stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
      if (!s.ok) throw new Error(s.msg);
      if (p1 !== p2) throw new Error('Hai lần nhập mật khẩu kho không giống nhau.');
      const { row, recoveryWords, dek } = await createVault(p1);
      await unwrap(familyVault().from('keys').insert({ user_id: perms.userId, family_id: perms.familyId, ...row }));
      setMade({ words: recoveryWords, dek });
    }); }}>
      <h2>Bước 1 — Đặt mật khẩu kho</h2>
      <p className="faint">Khác mật khẩu đăng nhập. Mật khẩu kho không bao giờ rời khỏi thiết bị — quản trị viên hay người quản lý máy chủ cũng không lấy lại được.</p>
      <div className="form-grid">
        <label className="field">Mật khẩu kho<input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} />
          {p1 && <span className="hint" style={{ color: s.ok ? 'var(--green)' : 'var(--red)' }}>{s.msg}</span>}</label>
        <label className="field">Nhập lại<input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
      </div>
      <div className="form-actions"><button className="btn" disabled={busy}>{busy ? <><Spinner /> Đang tạo khóa…</> : 'Tạo kho'}</button></div>
    </form>
  );
}

function Unlock({ row, lockedUntil, count, onUnlock, onChanged }: { row: VaultKeyRow; lockedUntil: string | null; count: number; onUnlock: (k: CryptoKey) => void; onChanged: () => void }) {
  const toast = useToast();
  const [mode, setMode] = useState<'password' | 'recovery'>('password');
  const [v, setV] = useState('');
  const [busy, setBusy] = useState(false);
  const blocked = lockedUntil && new Date(lockedUntil) > new Date();
  const go = async (e: FormEvent) => {
    e.preventDefault(); setBusy(true);
    try {
      const k = mode === 'password' ? await unlockWithPassword(row, v) : await unlockWithRecovery(row, v);
      await familyVault().rpc('report_unlock', { p_ok: true });
      onUnlock(k);
    } catch (err) {
      if (mode === 'password') await familyVault().rpc('report_unlock', { p_ok: false });
      toast.error(err); onChanged();
    } finally { setBusy(false); setV(''); }
  };
  return (
    <form className="card stack vault-lock" onSubmit={go}>
      <div style={{ fontSize: 44 }}>🔐</div>
      <p>Kho đang khóa · {count} mục đã mã hóa</p>
      {blocked ? <div className="alert error">Nhập sai nhiều lần — kho tạm khóa tới {fmtDateTime(lockedUntil)}.</div> : (
        <>
          {mode === 'password'
            ? <label className="field">Mật khẩu kho<input type="password" autoFocus autoComplete="current-password" value={v} onChange={(e) => setV(e.target.value)} /></label>
            : <label className="field">Mã khôi phục 24 tiếng<textarea rows={3} autoFocus value={v} onChange={(e) => setV(e.target.value)} placeholder="ba can dang …" /></label>}
          <button className="btn" disabled={busy || !v}>{busy ? <><Spinner /> Đang mở…</> : 'Mở kho'}</button>
          <button type="button" className="link-btn" onClick={() => { setMode(mode === 'password' ? 'recovery' : 'password'); setV(''); }}>{mode === 'password' ? 'Quên mật khẩu kho? Dùng mã khôi phục' : 'Dùng mật khẩu kho'}</button>
        </>
      )}
    </form>
  );
}

function Unlocked({ dek, row, autoLock, onLock, onRekeyed }: { dek: CryptoKey; row: VaultKeyRow; autoLock: number; onLock: () => void; onRekeyed: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState<Item | null | undefined>(undefined);
  const [open, setOpen] = useState<string | null>(null);
  const [rekey, setRekey] = useState(false);
  const [q, setQ] = useState('');
  const last = useRef(Date.now());
  // Tự khóa: không thao tác N phút, hoặc rời tab quá 1 phút
  useEffect(() => {
    const bump = () => { last.current = Date.now(); };
    let hiddenAt = 0;
    const vis = () => { if (document.hidden) hiddenAt = Date.now(); else if (hiddenAt && Date.now() - hiddenAt > 60_000) onLock(); };
    ['pointerdown', 'keydown', 'scroll'].forEach((e) => window.addEventListener(e, bump, { passive: true }));
    document.addEventListener('visibilitychange', vis);
    const t = setInterval(() => { if (Date.now() - last.current > autoLock * 60_000) onLock(); }, 5000);
    return () => { ['pointerdown', 'keydown', 'scroll'].forEach((e) => window.removeEventListener(e, bump)); document.removeEventListener('visibilitychange', vis); clearInterval(t); };
  }, [autoLock, onLock]);
  const items = useLoad(async () => {
    const rows = await unwrap(familyVault().from('items').select('id, ciphertext, iv, file_ids, updated_at').order('updated_at', { ascending: false })) as Row[];
    const out: Item[] = [];
    for (const r of rows) {
      try { out.push({ ...(await decryptJson<Payload>(dek, r.ciphertext, r.iv)), id: r.id, updated_at: r.updated_at, file_ids: r.file_ids }); }
      catch { out.push({ id: r.id, kind: 'khac', title: '⚠ Không giải mã được mục này', updated_at: r.updated_at, file_ids: r.file_ids }); }
    }
    return out;
  }, [dek]);
  const list = (items.data ?? []).filter((i) => !q || (i.title + ' ' + (i.body ?? '')).toLowerCase().includes(q.toLowerCase()));
  const cur = items.data?.find((i) => i.id === open);
  return (
    <div className="stack">
      <div className="vault-open">
        <span>🔓 Đang mở · tự khóa sau {autoLock} phút không thao tác, hoặc khi rời trang / ẩn ứng dụng quá 1 phút.</span>
        <button className="btn small" onClick={onLock}>🔒 Khóa ngay</button>
      </div>
      <div className="alert info"><b>Không lưu</b> mật khẩu Internet Banking, mã PIN thẻ, mã OTP — kể cả trong kho.</div>
      <div className="row">
        <input className="grow" placeholder="Tìm trong kho (tìm trên máy, không gửi đi)" value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn" onClick={() => setEditing(null)}>+ Thêm</button>
        <button className="btn ghost small" onClick={() => setRekey(true)}>Đổi mật khẩu kho</button>
      </div>
      {items.loading ? <Loading /> : items.error ? <ErrorBox error={items.error} onRetry={items.reload} /> : list.length === 0 ? <div className="card"><Empty icon="🔐">Kho trống.</Empty></div> : (
        <div className="card"><ul className="list">{list.map((i) => (
          <li key={i.id}><button className="link-plain row" style={{ width: '100%' }} onClick={() => setOpen(i.id)}>
            <span style={{ fontSize: '1.3rem' }}>{KINDS.find(([k]) => k === i.kind)?.[2] ?? '🔐'}</span>
            <span className="grow" style={{ textAlign: 'left' }}><b>{i.title}</b><div className="faint">{KINDS.find(([k]) => k === i.kind)?.[1]} · {fmtDateTime(i.updated_at)}{i.files?.length ? ` · ${i.files.length} tệp` : ''}</div></span>
          </button></li>))}</ul></div>)}
      {editing !== undefined && <ItemForm dek={dek} item={editing} onClose={() => setEditing(undefined)} onSaved={() => { setEditing(undefined); items.reload(); }} />}
      {cur && <ItemView dek={dek} item={cur} onEdit={() => { setOpen(null); setEditing(cur); }} onClose={() => setOpen(null)}
        onDeleted={() => { setOpen(null); items.reload(); toast.ok('Đã chuyển vào thùng rác'); }} />}
      {rekey && <Rekey dek={dek} row={row} onClose={() => setRekey(false)} onDone={() => { setRekey(false); onRekeyed(); toast.ok('Đã đổi mật khẩu kho. Mã khôi phục giữ nguyên.'); }} />}
    </div>
  );
}

function ItemForm({ dek, item, onClose, onSaved }: { dek: CryptoKey; item: Item | null; onClose: () => void; onSaved: () => void }) {
  const perms = usePerms();
  const [p, setP] = useState<Payload>(() => item ? { kind: item.kind, title: item.title, body: item.body ?? '', fields: item.fields ?? [], files: item.files ?? [] }
    : { kind: 'ghi_chu', title: '', body: '', fields: [], files: [] });
  const [newFiles, setNewFiles] = useState<File[]>([]);
  const { busy, run } = useAction();
  const warn = BANNED.test([p.title, p.body, ...(p.fields ?? []).flatMap((f) => [f.label, f.value])].join(' '));
  return (
    <Modal title={item ? 'Sửa mục' : 'Mục mới trong kho'} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        if (warn) throw new Error('Không lưu mật khẩu Internet Banking, mã PIN hay mã OTP vào ứng dụng — kể cả trong kho.');
        const files = [...(p.files ?? [])];
        for (const f of newFiles) {
          if (f.size > 45 * 1048576) throw new Error(`“${f.name}” lớn hơn 45 MB.`);
          const blob = await encryptBytes(dek, await f.arrayBuffer());
          const id = await uploadBlob(perms.familyId, blob, `vault-${crypto.randomUUID()}.bin`, 'original', null, 'private');
          files.push({ id, name: f.name, type: f.type || 'application/octet-stream', size: f.size });
        }
        const payload: Payload = { ...p, title: p.title.trim(), fields: (p.fields ?? []).filter((f) => f.label.trim() || f.value.trim()), files };
        const box = await encryptJson(dek, payload);
        if (item) await unwrap(familyVault().from('items').update({ ...box, file_ids: files.map((f) => f.id) }).eq('id', item.id));
        else await unwrap(familyVault().from('items').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, ...box, file_ids: files.map((f) => f.id) }));
        onSaved();
      }); }}>
        <div className="form-grid">
          <label className="field">Loại<select value={p.kind} onChange={(e) => setP({ ...p, kind: e.target.value })}>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
          <label className="field">Tiêu đề<input required maxLength={200} value={p.title} onChange={(e) => setP({ ...p, title: e.target.value })} /></label>
        </div>
        <label className="field">Nội dung<textarea rows={5} value={p.body} onChange={(e) => setP({ ...p, body: e.target.value })} /></label>
        <div className="field"><span>Thông tin thêm</span>
          {(p.fields ?? []).map((f, i) => (
            <div key={i} className="row">
              <input placeholder="Tên (vd: Tên đăng nhập)" value={f.label} onChange={(e) => setP({ ...p, fields: p.fields!.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)) })} />
              <input className="grow" placeholder="Giá trị" type={f.secret ? 'password' : 'text'} value={f.value} onChange={(e) => setP({ ...p, fields: p.fields!.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)) })} />
              <label className="check"><input type="checkbox" checked={!!f.secret} onChange={(e) => setP({ ...p, fields: p.fields!.map((x, j) => (j === i ? { ...x, secret: e.target.checked } : x)) })} />ẩn</label>
              <button type="button" className="link-btn" onClick={() => setP({ ...p, fields: p.fields!.filter((_, j) => j !== i) })}>bỏ</button>
            </div>))}
          <button type="button" className="btn ghost small" style={{ alignSelf: 'flex-start' }} onClick={() => setP({ ...p, fields: [...(p.fields ?? []), { label: '', value: '' }] })}>+ Dòng</button>
        </div>
        <div className="field"><span>Tệp (mã hóa trên máy trước khi tải lên)</span>
          {(p.files ?? []).map((f) => <span key={f.id} className="faint">📎 {f.name} <button type="button" className="link-btn" onClick={() => setP({ ...p, files: p.files!.filter((x) => x.id !== f.id) })}>bỏ</button></span>)}
          <input type="file" multiple onChange={(e) => setNewFiles([...(e.target.files ?? [])])} />
        </div>
        {warn && <div className="alert error">Có vẻ bạn đang lưu mã PIN / OTP / mật khẩu Internet Banking. Ứng dụng không cho lưu các thông tin này.</div>}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <><Spinner /> Đang mã hóa…</> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

function ItemView({ dek, item, onEdit, onClose, onDeleted }: { dek: CryptoKey; item: Item; onEdit: () => void; onClose: () => void; onDeleted: () => void }) {
  const toast = useToast();
  const [reveal, setReveal] = useState<Set<number>>(new Set());
  const [del, setDel] = useState(false);
  const download = useCallback(async (f: VaultFile) => {
    try {
      const url = await fileUrl(f.id); if (!url) throw new Error('Không lấy được tệp');
      const plain = await decryptBytes(dek, await (await fetch(url)).arrayBuffer());
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([plain], { type: f.type })); a.download = f.name; a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
    } catch (e) { toast.error(e); }
  }, [dek, toast]);
  return (
    <Modal title={item.title} onClose={onClose}>
      <div className="stack">
        {item.body && <p className="pre">{item.body}</p>}
        {(item.fields ?? []).length > 0 && <dl className="kv">{item.fields!.map((f, i) => <Fragment key={i}><dt>{f.label}</dt><dd className="row">
          <span className="mono">{f.secret && !reveal.has(i) ? '••••••••' : f.value}</span>
          {f.secret && <button className="link-btn" onClick={() => setReveal((s) => { const n = new Set(s); if (n.has(i)) n.delete(i); else n.add(i); return n; })}>{reveal.has(i) ? 'ẩn' : 'hiện'}</button>}
          <button className="link-btn" onClick={() => { void navigator.clipboard.writeText(f.value); toast.ok('Đã chép (tự xóa khỏi bộ nhớ tạm sau 30 giây)'); setTimeout(() => void navigator.clipboard.writeText(''), 30_000); }}>chép</button>
        </dd></Fragment>)}</dl>}
        {(item.files ?? []).map((f) => <button key={f.id} className="btn secondary small" style={{ alignSelf: 'flex-start' }} onClick={() => void download(f)}>⬇ {f.name}</button>)}
        <div className="form-actions"><button className="btn ghost small danger-text" onClick={() => setDel(true)}>Xóa</button><button className="btn secondary" onClick={onEdit}>Sửa</button></div>
        {del && <Confirm title="Xóa mục khỏi kho?" danger confirmText="Chuyển vào thùng rác" onClose={() => setDel(false)}
          onConfirm={async () => { try { await unwrap(core().rpc('trash_rows', { p_table: 'family_vault.items', p_ids: [item.id] })); onDeleted(); } catch (e) { toast.error(e); } }}>
          Mục vẫn mã hóa trong thùng rác 1 năm, khôi phục được.</Confirm>}
      </div>
    </Modal>
  );
}

function Rekey({ dek, onClose, onDone }: { dek: CryptoKey; row: VaultKeyRow; onClose: () => void; onDone: () => void }) {
  const perms = usePerms();
  const [p1, setP1] = useState(''); const [p2, setP2] = useState('');
  const { busy, run } = useAction();
  const s = passwordStrength(p1);
  return (
    <Modal title="Đổi mật khẩu kho" onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        if (!s.ok) throw new Error(s.msg); if (p1 !== p2) throw new Error('Hai lần nhập không giống nhau.');
        await unwrap(familyVault().from('keys').update({ ...(await rewrapWithPassword(dek, p1)), updated_at: new Date().toISOString() }).eq('user_id', perms.userId));
        onDone();
      }); }}>
        <label className="field">Mật khẩu kho mới<input type="password" autoComplete="new-password" value={p1} onChange={(e) => setP1(e.target.value)} />{p1 && <span className="hint">{s.msg}</span>}</label>
        <label className="field">Nhập lại<input type="password" autoComplete="new-password" value={p2} onChange={(e) => setP2(e.target.value)} /></label>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Đổi'}</button></div>
      </form>
    </Modal>
  );
}
