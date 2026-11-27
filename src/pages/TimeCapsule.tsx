// MODULE 17 — Hộp thời gian: cả nhà viết thư / ghi âm / gửi ảnh cho tương lai, niêm phong tới ngày mở.
// Sau khi niêm phong, KHÔNG AI đọc được (kể cả người tạo và quản trị viên) cho tới ngày mở — database kiểm tra, không chỉ giao diện.
import { useEffect, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fileUrl, uploadBlob } from '../lib/files';
import { fmtDate, fmtDateTime, todayVN } from '../lib/format';
import { core, people, timeCapsule } from '../lib/supabase';
import { Badge, Confirm, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, useToast } from '../ui/kit';

interface Capsule { capsule_id: string; title: string; owner_id: string; for_person_id: string | null; recipients: string[]; open_on: string;
  sealed_at: string | null; entry_count: number; my_entries: number; is_open: boolean; can_read: boolean; days_left: number; is_protected: boolean }
interface Entry { id: string; author_id: string; body: string | null; file_id: string | null; created_at: string }
interface Member { user_id: string; display_name: string }

function countdown(days: number) {
  if (days <= 0) return 'Đã tới ngày mở';
  const y = Math.floor(days / 365), m = Math.floor((days % 365) / 30), d = days % 365 % 30;
  return 'Còn ' + [y && `${y} năm`, m && `${m} tháng`, (!y && d) && `${d} ngày`].filter(Boolean).join(' ');
}

export function TimeCapsulePage() {
  const perms = usePerms();
  const [creating, setCreating] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const data = useLoad(async () => {
    const [caps, members, persons] = await Promise.all([
      unwrap(timeCapsule().rpc('list', { p_family: perms.familyId })) as Promise<Capsule[]>,
      unwrap(core().from('memberships').select('user_id, display_name').eq('status', 'active')) as Promise<Member[]>,
      unwrap(people().from('persons').select('id, full_name, nickname')) as Promise<{ id: string; full_name: string; nickname: string | null }[]>,
    ]);
    return { caps, members, persons };
  }, [perms.familyId]);
  if (!perms.can('time_capsule')) return <Empty icon="🔒">Bạn chưa được cấp quyền dùng Hộp thời gian.</Empty>;
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { caps, members, persons } = data.data!;
  const name = (u: string) => members.find((m) => m.user_id === u)?.display_name ?? 'Thành viên cũ';
  const groups: [string, Capsule[]][] = [['Đang viết', caps.filter((c) => !c.sealed_at)], ['Đã mở', caps.filter((c) => c.is_open)], ['Đang niêm phong', caps.filter((c) => c.sealed_at && !c.is_open)]];
  const cur = caps.find((c) => c.capsule_id === open);
  return (
    <div>
      <PageHead title="Hộp thời gian" sub="Viết thư, ghi âm, gửi ảnh cho tương lai. Niêm phong rồi thì không ai mở được — kể cả bạn — cho tới đúng ngày.">
        {perms.can('time_capsule', 'create') && <button className="btn" onClick={() => setCreating(true)}>+ Hộp mới</button>}
      </PageHead>
      {caps.length === 0 ? <div className="card"><Empty icon="⏳">Chưa có hộp nào. Thử “Gửi Bin năm 18 tuổi” hay “Nhà mình 10 năm nữa”.</Empty></div> :
        groups.filter(([, l]) => l.length).map(([g, l]) => (
          <section key={g}><div className="list-date">{g}</div>
            <div className="grid grid-2">{l.map((c) => (
              <button key={c.capsule_id} className={`card capsule ${c.sealed_at ? (c.is_open ? 'opened' : 'sealed') : ''}`} onClick={() => setOpen(c.capsule_id)}>
                <div className="capsule-icon">{c.is_open ? '📬' : c.sealed_at ? '🔒' : '✉️'}</div>
                <div className="stack" style={{ gap: 4, textAlign: 'left' }}>
                  <b>{c.title}</b>
                  <span className="faint">Mở ngày {fmtDate(c.open_on)} · {c.sealed_at ? countdown(c.days_left) : 'chưa niêm phong'}</span>
                  <span className="faint">{c.entry_count} thư · tạo bởi {name(c.owner_id)}{c.for_person_id ? ' · gửi ' + (persons.find((p) => p.id === c.for_person_id)?.nickname || persons.find((p) => p.id === c.for_person_id)?.full_name || '') : ''}</span>
                </div>
              </button>))}</div>
          </section>))}
      {creating && <CapsuleForm members={members} persons={persons} onClose={() => setCreating(false)} onSaved={(id) => { setCreating(false); data.reload(); setOpen(id); }} />}
      {cur && <CapsuleView c={cur} name={name} onClose={() => setOpen(null)} onChanged={data.reload} />}
    </div>
  );
}

function CapsuleForm({ members, persons, onClose, onSaved }: { members: Member[]; persons: { id: string; full_name: string; nickname: string | null }[];
  onClose: () => void; onSaved: (id: string) => void }) {
  const perms = usePerms();
  const tomorrow = new Date(Date.now() + 864e5).toISOString().slice(0, 10);
  const [f, setF] = useState({ title: '', open_on: '', for_person_id: '', everyone: true, recipients: [] as string[] });
  const { busy, run } = useAction();
  return (
    <Modal title="Hộp thời gian mới" onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const r = await unwrap(timeCapsule().from('capsules').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId,
          title: f.title.trim(), open_on: f.open_on, for_person_id: f.for_person_id || null,
          recipients: f.everyone ? [] : [...new Set([perms.userId, ...f.recipients])] }).select('id').single()) as { id: string };
        onSaved(r.id);
      }); }}>
        <label className="field">Tên hộp<input required autoFocus maxLength={160} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Gửi Bin năm 18 tuổi" /></label>
        <div className="form-grid">
          <label className="field">Ngày mở<input type="date" required min={tomorrow} value={f.open_on} onChange={(e) => setF({ ...f, open_on: e.target.value })} /></label>
          <label className="field">Gửi cho (tùy chọn)
            <select value={f.for_person_id} onChange={(e) => setF({ ...f, for_person_id: e.target.value })}>
              <option value="">—</option>{persons.map((p) => <option key={p.id} value={p.id}>{p.nickname || p.full_name}</option>)}
            </select>
          </label>
        </div>
        <label className="check"><input type="checkbox" checked={f.everyone} onChange={(e) => setF({ ...f, everyone: e.target.checked })} /> Cả nhà cùng viết và cùng mở</label>
        {!f.everyone && <div className="field"><span>Ai được viết và mở hộp (luôn gồm bạn)</span>
          <div className="chips">{members.filter((m) => m.user_id !== perms.userId).map((m) => {
            const on = f.recipients.includes(m.user_id);
            return <button type="button" key={m.user_id} className={`chip ${on ? 'on' : ''}`} aria-pressed={on}
              onClick={() => setF({ ...f, recipients: on ? f.recipients.filter((x) => x !== m.user_id) : [...f.recipients, m.user_id] })}>{m.display_name}</button>;
          })}</div></div>}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Tạo hộp</button></div>
      </form>
    </Modal>
  );
}

function CapsuleView({ c, name, onClose, onChanged }: { c: Capsule; name: (u: string) => string; onClose: () => void; onChanged: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [seal, setSeal] = useState(false);
  const entries = useLoad(() => unwrap(timeCapsule().from('entries').select('id, author_id, body, file_id, created_at').eq('capsule_id', c.capsule_id).order('created_at')) as Promise<Entry[]>, [c.capsule_id, c.sealed_at]);
  const isOwner = c.owner_id === perms.userId;
  return (
    <Modal title={c.title} onClose={onClose}>
      <div className="stack">
        <div className="row">
          <Badge tone={c.is_open ? 'green' : c.sealed_at ? 'amber' : undefined}>{c.is_open ? 'Đã mở' : c.sealed_at ? 'Đã niêm phong' : 'Đang viết'}</Badge>
          <span className="faint">Mở ngày {fmtDate(c.open_on)}{c.sealed_at ? ` · niêm phong ${fmtDateTime(c.sealed_at)}` : ''}</span>
        </div>
        {c.sealed_at && !c.can_read ? (
          <div className="sealed-box"><div style={{ fontSize: 48 }}>🔒</div><b>{countdown(c.days_left)}</b>
            <p className="faint">Hộp có {c.entry_count} thư. Không ai đọc được cho tới ngày {fmtDate(c.open_on)} — kể cả người tạo và quản trị viên.</p></div>
        ) : entries.loading ? <Loading /> : entries.error ? <ErrorBox error={entries.error} /> : (
          <>
            {!c.sealed_at && <p className="faint">Trước khi niêm phong, mỗi người chỉ thấy thư của chính mình. Hộp hiện có {c.entry_count} thư.</p>}
            {entries.data!.length === 0 ? <Empty icon="✉️">{c.sealed_at ? 'Hộp trống.' : 'Bạn chưa viết gì trong hộp này.'}</Empty> :
              <ul className="list letters">{entries.data!.map((e) => <Letter key={e.id} e={e} author={name(e.author_id)} editable={!c.sealed_at && e.author_id === perms.userId} onChanged={entries.reload} />)}</ul>}
            {!c.sealed_at && perms.can('time_capsule', 'create') && <Compose capsule={c} onSaved={() => { entries.reload(); onChanged(); }} />}
          </>
        )}
        {!c.sealed_at && isOwner && (
          <div className="form-actions"><button className="btn" disabled={c.entry_count === 0} onClick={() => setSeal(true)}>🔒 Niêm phong</button></div>
        )}
        {seal && <Confirm title="Niêm phong hộp thời gian?" confirmText="Niêm phong" typeToConfirm="NIEM PHONG" onClose={() => setSeal(false)}
          onConfirm={async () => { try { await unwrap(timeCapsule().rpc('seal', { p_capsule: c.capsule_id })); toast.ok('Đã niêm phong'); setSeal(false); onChanged(); onClose(); } catch (e) { toast.error(e); } }}>
          Sau khi niêm phong: không ai thêm, sửa hay đọc được thư — kể cả bạn — cho tới ngày <b>{fmtDate(c.open_on)}</b>. Không hoàn tác được.
          {c.entry_count > 0 && <> Hộp có {c.entry_count} thư (có thể gồm thư người khác đã viết).</>}
        </Confirm>}
      </div>
    </Modal>
  );
}

function Letter({ e, author, editable, onChanged }: { e: Entry; author: string; editable: boolean; onChanged: () => void }) {
  const toast = useToast();
  const [url, setUrl] = useState<string | null>(null);
  const [mime, setMime] = useState('');
  useEffect(() => {
    if (!e.file_id) return;
    void core().from('files').select('mime_type').eq('id', e.file_id).maybeSingle().then(({ data }) => setMime((data?.mime_type as string) ?? ''));
    void fileUrl(e.file_id).then(setUrl);
  }, [e.file_id]);
  return (
    <li className="letter">
      <div className="faint">{author} · {fmtDateTime(e.created_at)}</div>
      {e.body && <p className="pre">{e.body}</p>}
      {e.file_id && (!url ? <Spinner /> : mime.startsWith('audio/') ? <audio src={url} controls /> : mime.startsWith('video/') ? <video src={url} controls playsInline style={{ maxWidth: '100%' }} /> : <img src={url} alt="" style={{ maxWidth: '100%', borderRadius: 10 }} />)}
      {editable && <button className="link-btn" onClick={async () => { try { await unwrap(timeCapsule().from('entries').update({ deleted_at: new Date().toISOString() }).eq('id', e.id)); onChanged(); } catch (err) { toast.error(err); } }}>Bỏ thư này</button>}
    </li>
  );
}

function Compose({ capsule, onSaved }: { capsule: Capsule; onSaved: () => void }) {
  const perms = usePerms();
  const [body, setBody] = useState('');
  const [file, setFile] = useState<Blob | null>(null);
  const [fileName, setFileName] = useState('');
  const { busy, run } = useAction();
  return (
    <form className="stack compose" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
      let file_id: string | null = null;
      if (file) file_id = await uploadBlob(perms.familyId, file, fileName || 'loi-nhan.webm', 'original', null, 'private');
      await unwrap(timeCapsule().from('entries').insert({ family_id: perms.familyId, capsule_id: capsule.capsule_id, author_id: perms.userId, body: body.trim() || null, file_id }));
      setBody(''); setFile(null); setFileName(''); onSaved();
    }); }}>
      <label className="field">Viết thư<textarea rows={5} maxLength={20000} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Gửi con của 18 năm sau…" /></label>
      <div className="row">
        {perms.canCreate && <Recorder onDone={(b) => { setFile(b); setFileName(`ghi-am-${todayVN()}.webm`); }} />}
        {perms.canCreate && <label className="btn secondary small">📎 Ảnh / video<input type="file" hidden accept="image/*,video/mp4,video/quicktime,video/webm"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) { setFile(f); setFileName(f.name); } }} /></label>}
        {file && <span className="faint">Đính kèm: {fileName} <button type="button" className="link-btn" onClick={() => { setFile(null); setFileName(''); }}>bỏ</button></span>}
        <span className="spacer" />
        <button className="btn" disabled={busy || (!body.trim() && !file)}>{busy ? <Spinner /> : 'Bỏ vào hộp'}</button>
      </div>
      {!perms.canCreate && <p className="faint">Tài khoản trẻ em viết thư được; đính kèm tệp cần người lớn.</p>}
    </form>
  );
}

/** Ghi âm bằng micro của trình duyệt (MediaRecorder). Chỉ ghi khi bấm, dừng khi bấm lại. */
function Recorder({ onDone }: { onDone: (b: Blob) => void }) {
  const [rec, setRec] = useState<MediaRecorder | null>(null);
  const [secs, setSecs] = useState(0);
  const toast = useToast();
  useEffect(() => { if (!rec) return; const t = setInterval(() => setSecs((s) => s + 1), 1000); return () => clearInterval(t); }, [rec]);
  if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices) return null;
  const start = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const type = MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm' : 'audio/mp4';
      const r = new MediaRecorder(stream, { mimeType: type });
      const chunks: Blob[] = [];
      r.ondataavailable = (e) => chunks.push(e.data);
      r.onstop = () => { stream.getTracks().forEach((t) => t.stop()); onDone(new Blob(chunks, { type })); };
      r.start(); setSecs(0); setRec(r);
    } catch { toast.error(new Error('Không mở được micro. Hãy cho phép trình duyệt dùng micro.')); }
  };
  return rec
    ? <button type="button" className="btn danger small" onClick={() => { rec.stop(); setRec(null); }}>⏹ Dừng ({secs}s)</button>
    : <button type="button" className="btn secondary small" onClick={() => void start()}>🎙 Ghi âm</button>;
}
