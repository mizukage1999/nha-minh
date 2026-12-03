// MODULE 09 — Family Inbox: gom mọi thứ "cần xử lý" vào một chỗ rồi chuyển thành việc, lịch, khoản chi, giấy tờ, ghi chú.
// Nguồn: gõ tay, nói (micro), ảnh/tệp, đường dẫn, và nút "Chia sẻ" của điện thoại (chọn Nhà Mình). Không đọc tin nhắn riêng ở ứng dụng khác.
import { currentSearch, replaceUrl } from '../lib/router';
import { useEffect, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { imageForAi, parseAiJson, useAiConfirm } from '../lib/ai';
import { classify, KIND_LABEL, type InboxKind } from '../lib/classify';
import { parseTxMessage, type ParsedTx } from '../lib/txparse';
import { unwrap } from '../lib/errors';
import { fileUrl, uploadDocument } from '../lib/files';
import { fmtDate, fmtDateTime, todayVN } from '../lib/format';
import { parseMoney, vnd } from '../lib/money';
import { useSpeech } from '../lib/speech';
import { ai, finance, inbox } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, useToast } from '../ui/kit';
import { FileLinks, memberName, RecordForm, TrashButton, useCanEdit, useRefs, type Field } from '../ui/crud';

interface Item { id: string; owner_id: string; visibility: string; source: string; body: string | null; url: string | null; file_ids: string[]; status: string;
  assignee: string | null; suggested_kind: InboxKind | null; due_hint: string | null; converted_table: string | null; converted_id: string | null; created_at: string; created_by: string; handled_at: string | null }
const STATUS: [string, string][] = [['moi', 'Mới'], ['dang_xu_ly', 'Đang xử lý'], ['xong', 'Đã xử lý'], ['luu_tru', 'Lưu trữ']];
const SOURCE_ICON: Record<string, string> = { ghi_tay: '✍️', giong_noi: '🎙', chia_se: '📤', tep: '📎', lien_ket: '🔗' };
const TABLE_LABEL: Record<string, string> = { 'tasks.tasks': 'việc', 'calendar.events': 'lịch', 'finance.transactions': 'khoản chi', 'documents.documents': 'giấy tờ', 'notebook.notes': 'ghi chú' };

/** Đọc nội dung được chia sẻ từ ứng dụng khác (service worker đã cất vào Cache "nm-share"). */
async function takeShared(): Promise<{ text: string; url: string; files: File[] } | null> {
  if (!('caches' in window)) return null;
  let c: Cache;
  try { c = await caches.open('nm-share'); } catch { return null; }
  const meta = await c.match('/__share/meta');
  if (!meta) return null;
  const m = await meta.json() as { title?: string; text?: string; url?: string; files: { name: string; type: string }[] };
  const files: File[] = [];
  for (let i = 0; i < m.files.length; i++) { const r = await c.match(`/__share/file/${i}`); if (r) files.push(new File([await r.blob()], m.files[i].name, { type: m.files[i].type })); }
  await caches.delete('nm-share');
  return { text: [m.title, m.text].filter(Boolean).join('\n'), url: m.url ?? '', files };
}

export function InboxPage() {
  const perms = usePerms();
  const refs = useRefs();
  const [tab, setTab] = useState('moi');
  const data = useLoad(async () => {
    const [items, counts] = await Promise.all([
      unwrap(inbox().from('items').select('*').eq('status', tab).order('created_at', { ascending: false }).limit(200)) as Promise<Item[]>,
      unwrap(inbox().rpc('counts', { p_family: perms.familyId })) as Promise<{ status: string; n: number }[]>,
    ]);
    return { items, counts: Object.fromEntries(counts.map((c) => [c.status, c.n])) as Record<string, number> };
  }, [tab, perms.familyId]);
  if (!perms.can('inbox')) return <Empty icon="🔒">Bạn chưa được cấp quyền dùng Inbox.</Empty>;
  return (
    <div>
      <PageHead title="Family Inbox" sub="Thấy gì cần xử lý thì ném vào đây — gõ, nói, chụp ảnh, hoặc bấm Chia sẻ → Nhà Mình từ ứng dụng khác. Rảnh thì chuyển thành việc, lịch, khoản chi…" />
      {perms.can('inbox', 'create') && <Capture onAdded={() => { setTab('moi'); data.reload(); }} />}
      <div className="tabs" role="tablist">
        {STATUS.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}{data.data?.counts[k] ? ` (${data.data.counts[k]})` : ''}</button>)}
      </div>
      {data.loading || refs.loading ? <Loading /> : data.error ? <ErrorBox error={data.error} onRetry={data.reload} /> : data.data!.items.length === 0
        ? <div className="card"><Empty icon="📥">{tab === 'moi' ? 'Inbox trống. Tuyệt!' : 'Không có mục nào.'}</Empty></div>
        : <div className="stack">{data.data!.items.map((x) => <InboxCard key={x.id} item={x} refs={refs.data} onChanged={data.reload} />)}</div>}
    </div>
  );
}

function Capture({ onAdded }: { onAdded: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [text, setText] = useState('');
  const [url, setUrl] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [source, setSource] = useState('ghi_tay');
  const [priv, setPriv] = useState(false);
  const speech = useSpeech((t) => { setText((s) => (s ? s + ' ' : '') + t); setSource('giong_noi'); });
  const { busy, run } = useAction();
  useEffect(() => {
    if (!new URLSearchParams(currentSearch()).has('chia-se')) return;
    void takeShared().then((s) => {
      if (!s) return;
      setText(s.text); setUrl(s.url); setFiles(s.files); setSource('chia_se');
      toast.ok('Đã nhận nội dung chia sẻ — kiểm tra rồi bấm Thêm');
      replaceUrl('/hop-thu');
    });
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  const guess = text.trim() ? classify(text) : null;
  return (
    <form className="card stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
      if (!text.trim() && !url.trim() && !files.length) throw new Error('Nhập nội dung, đường dẫn hoặc chọn tệp.');
      const vis = priv ? 'private' : 'family';
      const ids: string[] = [];
      for (const f of files) ids.push(await uploadDocument(perms.familyId, f, vis));
      await unwrap(inbox().from('items').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, visibility: vis,
        source: files.length && source === 'ghi_tay' ? 'tep' : !text.trim() && url ? 'lien_ket' : source, body: text.trim() || null,
        url: url.trim() || null, file_ids: ids, suggested_kind: guess?.kind ?? null, due_hint: guess?.date ?? null }));
      setText(''); setUrl(''); setFiles([]); setSource('ghi_tay'); onAdded();
    }); }}>
      <div className="row" style={{ alignItems: 'stretch' }}>
        <textarea className="grow" rows={2} maxLength={10000} value={text} onChange={(e) => setText(e.target.value)} placeholder="vd: Mai 7h họp phụ huynh · Tiền điện tháng 11 1tr245 hạn 5/12 · Hết sữa cho Bin" />
        <button type="button" className={`btn ${speech.listening ? 'danger' : 'secondary'}`} aria-label="Nói" onClick={() => (speech.listening ? speech.stop() : speech.start())}>{speech.listening ? '⏹' : '🎙'}</button>
      </div>
      {speech.error && <span className="faint" style={{ color: 'var(--red)' }}>{speech.error}</span>}
      {guess && <span className="faint">Gợi ý: <Badge>{KIND_LABEL[guess.kind]}</Badge>{guess.date ? ` · ngày ${fmtDate(guess.date)}` : ''}{guess.amount ? ` · ${vnd(guess.amount)}` : ''}</span>}
      <div className="row">
        <input className="grow" type="url" placeholder="Đường dẫn (nếu có)" value={url} onChange={(e) => setUrl(e.target.value)} />
        {perms.canCreate && <label className="btn secondary small">📎 {files.length ? `${files.length} tệp` : 'Ảnh / PDF'}<input type="file" hidden multiple accept="image/*,application/pdf" onChange={(e) => setFiles([...(e.target.files ?? [])])} /></label>}
        <label className="check"><input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Riêng tôi</label>
        <button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Thêm'}</button>
      </div>
      <span className="faint">🎙 Nhập giọng nói dùng tính năng có sẵn của trình duyệt (trên Chrome, giọng nói được Google chuyển thành chữ).</span>
    </form>
  );
}

function InboxCard({ item, refs, onChanged }: { item: Item; refs: ReturnType<typeof useRefs>['data']; onChanged: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const canEdit = useCanEdit('inbox');
  const editable = canEdit(item);
  const [convert, setConvert] = useState<{ to: string; prefill: Record<string, unknown> } | null>(null);
  const aiConfirm = useAiConfirm();
  const aiState = useLoad(async () => (await unwrap(ai().rpc('status', { p_family: perms.familyId })) as { can_use: boolean; allow_images: boolean }[])[0], [perms.familyId]);
  const g = classify(item.body ?? '');
  const firstLine = (item.body ?? item.url ?? '').split('\n')[0].slice(0, 120);
  const setStatus = async (status: string) => { try { await unwrap(inbox().from('items').update({ status }).eq('id', item.id)); onChanged(); } catch (e) { toast.error(e); } };
  const open = (to: string, extra: Record<string, unknown> = {}) => setConvert({ to, prefill: { title: firstLine, note: item.body, notes: item.body, body: item.body,
    due_on: item.due_hint, occurred_on: item.due_hint ?? todayVN(), amount: g.amount, starts_at: item.due_hint ? `${item.due_hint}T09:00:00+07:00` : null, ...extra } });
  const readReceipt = async () => {
    try {
      const fid = item.file_ids[0]; const u = await fileUrl(fid); if (!u) throw new Error('Không mở được ảnh');
      const img = await imageForAi(await (await fetch(u)).blob());
      const res = await aiConfirm.ask({ task: 'receipt', messages: [{ role: 'user', content: 'Đọc hóa đơn trong ảnh.' }], image: img, max_output_tokens: 300 });
      if (!res) return;
      const j = parseAiJson<{ amount: number | null; date: string | null; merchant: string | null }>(res.text);
      if (!j) throw new Error('AI không trả về dữ liệu đọc được — hãy nhập tay.');
      toast.ok(`Đã đọc hóa đơn (chi phí ${res.cost_usd} USD) — kiểm tra lại trước khi lưu`);
      open('finance', { amount: j.amount, occurred_on: j.date ?? todayVN(), note: [j.merchant, item.body].filter(Boolean).join(' · ') });
    } catch (e) { toast.error(e); }
  };
  const hasImage = item.file_ids.length > 0;
  const tx = editable && (item.status === 'moi' || item.status === 'dang_xu_ly') && perms.can('finance', 'create') ? parseTxMessage(item.body ?? '') : null;
  return (
    <div className="card inbox-card">
      {tx && <TxConfirm tx={tx} item={item} onDone={onChanged} />}
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <span style={{ fontSize: '1.2rem' }}>{SOURCE_ICON[item.source]}</span>
        <div className="grow stack" style={{ gap: 4 }}>
          {item.body && <p className="pre" style={{ margin: 0 }}>{item.body}</p>}
          {item.url && <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="truncate">{item.url}</a>}
          <FileLinks ids={item.file_ids} />
          <span className="faint">{memberName(refs, item.created_by)} · {fmtDateTime(item.created_at)}{item.visibility === 'private' ? ' · 🔒' : ''}
            {item.suggested_kind && item.status === 'moi' && <> · gợi ý <Badge>{KIND_LABEL[item.suggested_kind]}</Badge></>}
            {item.due_hint && ` · ${fmtDate(item.due_hint)}`}
            {item.converted_table && <> · đã thành {TABLE_LABEL[item.converted_table] ?? item.converted_table}</>}</span>
        </div>
      </div>
      {editable && item.status !== 'xong' && (
        <div className="row wrap" style={{ marginTop: 8 }}>
          {perms.can('tasks', 'create') && <button className="btn small secondary" onClick={() => open('task')}>→ Việc</button>}
          {perms.can('calendar', 'create') && <button className="btn small secondary" onClick={() => open('event')}>→ Lịch</button>}
          {perms.canFinance && <button className="btn small secondary" onClick={() => open('finance')}>→ Khoản chi</button>}
          {perms.can('documents', 'create') && <button className="btn small secondary" onClick={() => open('document')}>→ Giấy tờ</button>}
          {perms.can('notebook', 'create') && <button className="btn small secondary" onClick={() => open('note')}>→ Ghi chú</button>}
          {hasImage && perms.canFinance && aiState.data?.can_use && aiState.data.allow_images && <button className="btn small" onClick={() => void readReceipt()}>✨ AI đọc hóa đơn</button>}
          <span className="spacer" />
          {item.status === 'moi' && <button className="btn ghost small" onClick={() => void setStatus('dang_xu_ly')}>Đang xử lý</button>}
          <button className="btn ghost small" onClick={() => void setStatus('xong')}>Xong</button>
          <button className="btn ghost small" onClick={() => void setStatus('luu_tru')}>Lưu trữ</button>
          <TrashButton table="inbox.items" id={item.id} onDone={onChanged} />
        </div>
      )}
      {editable && item.status === 'xong' && <div className="row" style={{ marginTop: 8 }}><button className="btn ghost small" onClick={() => void setStatus('moi')}>Mở lại</button></div>}
      {convert && <Convert to={convert.to} prefill={convert.prefill} item={item} refs={refs} onClose={() => setConvert(null)} onDone={() => { setConvert(null); onChanged(); }} />}
      {aiConfirm.dialog}
    </div>
  );
}

const CONVERT: Record<string, { schema: string; table: string; full: string; title: string; fields: Field[]; vis?: string }> = {
  task: { schema: 'tasks', table: 'tasks', full: 'tasks.tasks', title: 'Chuyển thành việc', fields: [{ key: 'title', label: 'Việc gì', required: true, max: 200, wide: true }, { key: 'assignee', label: 'Giao cho', type: 'member' }, { key: 'due_on', label: 'Hạn', type: 'date' }, { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 2000 }] },
  event: { schema: 'calendar', table: 'events', full: 'calendar.events', title: 'Chuyển thành lịch', fields: [{ key: 'title', label: 'Việc gì', required: true, max: 200, wide: true }, { key: 'starts_at', label: 'Bắt đầu', type: 'datetime', required: true }, { key: 'location', label: 'Ở đâu', max: 300 }, { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 4000 }] },
  document: { schema: 'documents', table: 'documents', full: 'documents.documents', title: 'Chuyển thành giấy tờ', vis: 'private', fields: [{ key: 'kind', label: 'Loại', type: 'select', required: true, options: [['cccd', 'CCCD'], ['ho_chieu', 'Hộ chiếu'], ['bao_hiem', 'Bảo hiểm'], ['hop_dong', 'Hợp đồng'], ['khac', 'Khác']] }, { key: 'title', label: 'Tên gọi', required: true, max: 200 }, { key: 'expires_on', label: 'Hết hạn', type: 'date' }, { key: 'person_id', label: 'Của ai', type: 'person' }] },
  note: { schema: 'notebook', table: 'notes', full: 'notebook.notes', title: 'Chuyển thành ghi chú', fields: [{ key: 'title', label: 'Tiêu đề', required: true, max: 200, wide: true }, { key: 'body', label: 'Nội dung', type: 'textarea', max: 50000 }] },
};

function Convert({ to, prefill, item, refs, onClose, onDone }: { to: string; prefill: Record<string, unknown>; item: Item; refs: ReturnType<typeof useRefs>['data']; onClose: () => void; onDone: () => void }) {
  const toast = useToast();
  const mark = async (table: string, id: string) => {
    try { await unwrap(inbox().from('items').update({ status: 'xong', converted_table: table, converted_id: id }).eq('id', item.id)); toast.ok('Đã chuyển và đánh dấu xong'); onDone(); }
    catch (e) { toast.error(e); }
  };
  if (to === 'finance') return <ExpenseForm prefill={prefill} fileId={item.file_ids[0] ?? null} onClose={onClose} onSaved={(id) => void mark('finance.transactions', id)} />;
  const c = CONVERT[to];
  return <RecordForm title={c.title} schema={c.schema} table={c.table} fields={c.fields} refs={refs} defaults={{ kind: 'khac', ...prefill }}
    fixed={to === 'document' && item.file_ids.length ? { file_ids: item.file_ids } : undefined} defaultVisibility={c.vis ?? (item.visibility === 'private' ? 'private' : 'family')}
    onClose={onClose} onSaved={(id) => void mark(c.full, id)} />;
}

function ExpenseForm({ prefill, fileId, onClose, onSaved }: { prefill: Record<string, unknown>; fileId: string | null; onClose: () => void; onSaved: (id: string) => void }) {
  const perms = usePerms();
  const refs = useLoad(async () => {
    const [accounts, cats] = await Promise.all([
      unwrap(finance().from('accounts').select('id, name').eq('archived', false).order('sort_order')) as Promise<{ id: string; name: string }[]>,
      unwrap(finance().from('categories').select('id, name, icon').eq('kind', 'expense').eq('archived', false).order('sort_order')) as Promise<{ id: string; name: string; icon: string }[]>,
    ]);
    return { accounts, cats };
  }, []);
  const [f, setF] = useState({ amount: prefill.amount ? String(prefill.amount) : '', occurred_on: String(prefill.occurred_on ?? todayVN()), note: String(prefill.note ?? '').slice(0, 500), account_id: '', category_id: '' });
  const { busy, run } = useAction();
  return (
    <Modal title="Chuyển thành khoản chi" onClose={onClose}>
      {refs.loading ? <Loading /> : (
        <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
          const amount = parseMoney(f.amount); if (!amount) throw new Error('Nhập số tiền');
          const r = await unwrap(finance().from('transactions').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, kind: 'expense', amount,
            occurred_on: f.occurred_on, account_id: f.account_id || null, category_id: f.category_id || null, note: f.note.trim() || null, receipt_file_id: fileId, source: 'manual' }).select('id').single()) as { id: string };
          onSaved(r.id);
        }); }}>
          <div className="form-grid">
            <label className="field">Số tiền<input className="money-input" required value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />{f.amount && <span className="money-preview">{parseMoney(f.amount) ? vnd(parseMoney(f.amount)!) : '?'}</span>}</label>
            <label className="field">Ngày<input type="date" required value={f.occurred_on} onChange={(e) => setF({ ...f, occurred_on: e.target.value })} /></label>
            <label className="field">Tài khoản<select value={f.account_id} onChange={(e) => setF({ ...f, account_id: e.target.value })}><option value="">—</option>{refs.data!.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            <label className="field">Danh mục<select value={f.category_id} onChange={(e) => setF({ ...f, category_id: e.target.value })}><option value="">—</option>{refs.data!.cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select></label>
          </div>
          <label className="field">Ghi chú<input maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
          {fileId && <p className="faint">📎 Ảnh trong inbox sẽ gắn làm chứng từ của khoản chi.</p>}
          <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Ghi khoản chi'}</button></div>
        </form>)}
    </Modal>
  );
}

export function useInboxCount() {
  const perms = usePerms();
  return useLoad(async () => (perms.can('inbox') ? ((await unwrap(inbox().rpc('counts', { p_family: perms.familyId })) as { status: string; n: number }[]).find((c) => c.status === 'moi')?.n ?? 0) : 0), [perms.familyId]);
}

/** Tin MoMo / ngân hàng được chia sẻ vào: đọc sẵn số tiền, thu hay chi, ngày, nơi — người dùng kiểm tra rồi bấm ✓ mới lưu. */
function TxConfirm({ tx, item, onDone }: { tx: ParsedTx; item: Item; onDone: () => void }) {
  const perms = usePerms();
  const act = useAction();
  const [kind, setKind] = useState(tx.kind);
  const [amount, setAmount] = useState(String(tx.amount));
  const [date, setDate] = useState(tx.date ?? todayVN());
  const [note, setNote] = useState(tx.note);
  const [cat, setCat] = useState('');
  const data = useLoad(async () => {
    const [cats, sug, dup] = await Promise.all([
      unwrap(finance().from('categories').select('id, name, icon, kind').eq('archived', false).order('sort_order')) as Promise<{ id: string; name: string; icon: string; kind: string }[]>,
      unwrap(finance().rpc('suggest_category', { p_family: perms.familyId, p_note: tx.counterparty ?? tx.note, p_kind: tx.kind })).catch(() => []) as Promise<{ category_id: string }[]>,
      // Có thể đã ghi rồi (ví dụ đã nhập sao kê): cùng số tiền, cùng ngày
      tx.date ? unwrap(finance().from('transactions').select('id, note').eq('amount', tx.amount).eq('occurred_on', tx.date).limit(1)).catch(() => []) as Promise<{ id: string; note: string | null }[]> : Promise.resolve([]),
    ]);
    return { cats, sug: sug[0]?.category_id ?? '', dup: dup[0] ?? null };
  }, [item.id]);
  useEffect(() => { if (data.data && !cat) setCat(data.data.sug); }, [data.data]);  // eslint-disable-line react-hooks/exhaustive-deps
  const value = parseMoney(amount);
  const save = () => act.run(async () => {
    if (!value || value <= 0) throw new Error('Số tiền chưa đúng');
    const r = await unwrap(finance().from('transactions').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId,
      kind, amount: value, occurred_on: date, note: note.trim() || null, category_id: cat || null }).select('id').single()) as { id: string };
    await unwrap(inbox().from('items').update({ status: 'xong', converted_table: 'finance.transactions', converted_id: r.id }).eq('id', item.id));
    onDone();
  }, kind === 'income' ? 'Đã ghi khoản thu' : 'Đã ghi khoản chi');
  const skip = () => act.run(async () => { await unwrap(inbox().from('items').update({ status: 'luu_tru' }).eq('id', item.id)); onDone(); }, 'Đã bỏ qua');
  const cats = (data.data?.cats ?? []).filter((c) => c.kind === kind);
  return (
    <div className="tx-confirm">
      <div className="tx-head">
        <span className={`tx-kind ${kind}`}>{kind === 'income' ? '+' : '−'}</span>
        <div className="grow">
          <b>{kind === 'income' ? 'Khoản thu' : 'Khoản chi'} {value ? vnd(value) : ''}</b>
          <span className="faint">Đọc từ tin {tx.source === 'Tin nhắn' ? 'bạn gửi vào' : tx.source}{tx.time ? ` · ${tx.time}` : ''} — kiểm tra rồi bấm ✓ để ghi</span>
        </div>
      </div>
      {data.data?.dup && <div className="alert warn" style={{ margin: '8px 0 0' }}>Có thể đã ghi rồi: một khoản {vnd(tx.amount)} cùng ngày{data.data.dup.note ? ` (“${data.data.dup.note.slice(0, 40)}”)` : ''}.</div>}
      <div className="tx-fields">
        <div className="seg" role="group" aria-label="Thu hay chi">
          <button type="button" className={kind === 'expense' ? 'on' : ''} onClick={() => { setKind('expense'); setCat(''); }}>Chi</button>
          <button type="button" className={kind === 'income' ? 'on' : ''} onClick={() => { setKind('income'); setCat(''); }}>Thu</button>
        </div>
        <label className="field">Số tiền<input inputMode="numeric" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Số tiền" /></label>
        <label className="field">Ngày<input type="date" value={date} onChange={(e) => setDate(e.target.value)} /></label>
        <label className="field">Danh mục<select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">— Chưa phân loại —</option>{cats.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select></label>
        <label className="field wide">Ghi chú<input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /></label>
      </div>
      <div className="row" style={{ justifyContent: 'flex-end', gap: 8 }}>
        <button className="btn ghost small" disabled={act.busy} onClick={() => void skip()}>Bỏ qua</button>
        <button className="btn small" disabled={act.busy || !value} onClick={() => void save()}>{act.busy ? <Spinner /> : '✓ Đúng, ghi vào'}</button>
      </div>
    </div>
  );
}
