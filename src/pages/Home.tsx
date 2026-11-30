// MODULE 08 — Nhà cửa và tài sản: đồ dùng trong nhà, hóa đơn mua + phiếu bảo hành, lịch bảo dưỡng, lịch sử sửa chữa.
import { useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, todayVN } from '../lib/format';
import { parseMoney, vnd } from '../lib/money';
import { finance, home } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad } from '../ui/kit';
import { FileLinks, RecordForm, TrashButton, useCanEdit, type Field } from '../ui/crud';
import { addDays } from './Health';

const CAT: [string, string, string][] = [['dien_tu', 'Điện tử', '📺'], ['dien_lanh', 'Điện lạnh', '❄️'], ['noi_that', 'Nội thất', '🛋️'], ['bep', 'Đồ bếp', '🍳'],
  ['xe', 'Xe cộ', '🛵'], ['nha', 'Nhà, điện nước', '🏠'], ['dung_cu', 'Dụng cụ', '🧰'], ['khac', 'Khác', '📦']];
interface Item { id: string; owner_id: string; visibility: string; name: string; category: string; brand: string | null; model: string | null; serial_no: string | null;
  location: string | null; purchased_on: string | null; price: number | null; shop: string | null; warranty_until: string | null; file_ids: string[]; notes: string | null }
interface Maint { id: string; owner_id: string; visibility: string; item_id: string | null; title: string; every_months: number | null; next_due_on: string | null; last_done_on: string | null; notes: string | null }
interface Log { id: string; item_id: string | null; done_on: string; title: string; cost: number | null; vendor: string | null; notes: string | null }

const ITEM_FIELDS: Field[] = [
  { key: 'name', label: 'Tên đồ dùng', required: true, max: 160, placeholder: 'Máy lạnh phòng ngủ' }, { key: 'category', label: 'Loại', type: 'select', required: true, options: CAT.map(([k, l]) => [k, l]) },
  { key: 'brand', label: 'Hãng', max: 80 }, { key: 'model', label: 'Model', max: 80 }, { key: 'serial_no', label: 'Số serial', max: 80 }, { key: 'location', label: 'Để ở đâu', max: 120 },
  { key: 'purchased_on', label: 'Ngày mua', type: 'date' }, { key: 'price', label: 'Giá mua', type: 'money' }, { key: 'shop', label: 'Mua ở đâu', max: 160 },
  { key: 'warranty_until', label: 'Bảo hành đến', type: 'date', hint: 'Nhắc trước 30 ngày' }, { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 2000 },
  { key: 'file_ids', label: 'Hóa đơn, phiếu bảo hành, sách hướng dẫn', type: 'files' },
];
const MAINT_FIELDS: Field[] = [
  { key: 'title', label: 'Việc bảo dưỡng', required: true, max: 160, placeholder: 'Vệ sinh máy lạnh' }, { key: 'every_months', label: 'Lặp lại mỗi (tháng)', type: 'number' },
  { key: 'next_due_on', label: 'Lần tới', type: 'date', hint: 'Nhắc trước 3 ngày' }, { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 1000 },
];

export function HomePage() {
  const perms = usePerms();
  const canEdit = useCanEdit('home');
  const [cat, setCat] = useState('');
  const [form, setForm] = useState<Record<string, unknown> | null | undefined>(undefined);
  const [open, setOpen] = useState<string | null>(null);
  const data = useLoad(async () => {
    const [items, maint] = await Promise.all([
      unwrap(home().from('items').select('*').order('name')) as Promise<Item[]>,
      unwrap(home().from('maintenance').select('*').order('next_due_on', { nullsFirst: false })) as Promise<Maint[]>,
    ]);
    return { items, maint };
  }, []);
  if (!perms.can('home')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem Nhà cửa & tài sản.</Empty>;
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { items, maint } = data.data!;
  const t = todayVN();
  const due = maint.filter((m) => m.next_due_on && m.next_due_on <= addDays(t, 14));
  const shown = cat ? items.filter((i) => i.category === cat) : items;
  const cur = items.find((i) => i.id === open);
  return (
    <div>
      <PageHead title="Nhà cửa & tài sản" sub="Đồ dùng trong nhà, giấy bảo hành, lịch bảo dưỡng và chi phí sửa chữa.">
        {perms.can('home', 'create') && <button className="btn" onClick={() => setForm(null)}>+ Đồ dùng</button>}
      </PageHead>
      {due.length > 0 && <div className="card"><div className="card-head"><h2>🔧 Sắp tới hạn bảo dưỡng</h2></div>
        <ul className="list">{due.map((m) => <li key={m.id} className="row"><b>{m.title}</b><span className="faint">{items.find((i) => i.id === m.item_id)?.name}</span><span className="spacer" />
          {m.next_due_on! < t ? <Badge tone="red">Quá hạn {fmtDate(m.next_due_on)}</Badge> : <Badge tone="amber">{fmtDate(m.next_due_on)}</Badge>}
          {m.item_id && <button className="btn small secondary" onClick={() => setOpen(m.item_id)}>Mở</button>}</li>)}</ul></div>}
      <div className="chips" style={{ margin: '12px 0' }}>
        <button className={`chip ${cat === '' ? 'on' : ''}`} onClick={() => setCat('')}>Tất cả ({items.length})</button>
        {CAT.filter(([k]) => items.some((i) => i.category === k)).map(([k, l, ic]) => <button key={k} className={`chip ${cat === k ? 'on' : ''}`} onClick={() => setCat(k)}>{ic} {l}</button>)}
      </div>
      {shown.length === 0 ? <div className="card"><Empty icon="🏠">Chưa có đồ dùng nào. Thêm máy lạnh, tủ lạnh, xe… để không lạc mất giấy bảo hành.</Empty></div> : (
        <div className="grid grid-3">{shown.map((i) => (
          <button key={i.id} className="card item-card" onClick={() => setOpen(i.id)}>
            <div className="row"><span style={{ fontSize: '1.6rem' }}>{CAT.find(([k]) => k === i.category)?.[2]}</span><div className="stack" style={{ gap: 2, textAlign: 'left' }}>
              <b>{i.name}</b><span className="faint">{[i.brand, i.model].filter(Boolean).join(' ')}{i.location ? ' · ' + i.location : ''}</span></div></div>
            <div className="row" style={{ marginTop: 6 }}>{warrantyBadge(i.warranty_until, t)}{i.price ? <span className="faint">{vnd(i.price)}</span> : null}</div>
          </button>))}</div>)}
      {form !== undefined && <RecordForm title={form ? 'Sửa đồ dùng' : 'Đồ dùng mới'} schema="home" table="items" defaultVisibility="adults" fields={ITEM_FIELDS} initial={form}
        defaults={{ category: 'dien_tu' }} onClose={() => setForm(undefined)} onSaved={(id) => { setForm(undefined); data.reload(); setOpen(id); }} />}
      {cur && <ItemDetail item={cur} maint={maint.filter((m) => m.item_id === cur.id)} editable={canEdit(cur)} onEdit={() => { setOpen(null); setForm(cur as unknown as Record<string, unknown>); }}
        onClose={() => setOpen(null)} onChanged={data.reload} />}
    </div>
  );
}

function warrantyBadge(w: string | null, t: string) {
  if (!w) return <Badge>Không rõ bảo hành</Badge>;
  if (w < t) return <Badge>Hết bảo hành {fmtDate(w)}</Badge>;
  if (w <= addDays(t, 30)) return <Badge tone="amber">Bảo hành còn tới {fmtDate(w)}</Badge>;
  return <Badge tone="green">Bảo hành đến {fmtDate(w)}</Badge>;
}

function ItemDetail({ item, maint, editable, onEdit, onClose, onChanged }: { item: Item; maint: Maint[]; editable: boolean; onEdit: () => void; onClose: () => void; onChanged: () => void }) {
  const perms = usePerms();
  const [mForm, setMForm] = useState<Record<string, unknown> | null | undefined>(undefined);
  const [done, setDone] = useState<Maint | null>(null);
  const logs = useLoad(() => unwrap(home().from('service_log').select('*').eq('item_id', item.id).order('done_on', { ascending: false })) as Promise<Log[]>, [item.id]);
  const t = todayVN();
  return (
    <Modal title={item.name} onClose={onClose}>
      <div className="stack">
        <dl className="kv">
          {item.brand && <><dt>Hãng / model</dt><dd>{item.brand} {item.model}</dd></>}
          {item.serial_no && <><dt>Số serial</dt><dd>{item.serial_no}</dd></>}
          {item.purchased_on && <><dt>Mua ngày</dt><dd>{fmtDate(item.purchased_on)}{item.shop ? ' tại ' + item.shop : ''}{item.price ? ' · ' + vnd(item.price) : ''}</dd></>}
          <dt>Bảo hành</dt><dd>{warrantyBadge(item.warranty_until, t)}</dd>
          {item.notes && <><dt>Ghi chú</dt><dd className="pre">{item.notes}</dd></>}
          {item.file_ids.length > 0 && <><dt>Giấy tờ</dt><dd><FileLinks ids={item.file_ids} /></dd></>}
        </dl>
        <div className="card-head"><h3>Bảo dưỡng định kỳ</h3>{editable && <button className="btn small secondary" onClick={() => setMForm(null)}>+ Thêm</button>}</div>
        {maint.length === 0 ? <p className="faint">Chưa đặt lịch bảo dưỡng.</p> : <ul className="list">{maint.map((m) => (
          <li key={m.id} className="row"><div className="grow"><b>{m.title}</b><div className="faint">{m.every_months ? `Mỗi ${m.every_months} tháng · ` : ''}{m.next_due_on ? 'lần tới ' + fmtDate(m.next_due_on) : 'chưa đặt ngày'}{m.last_done_on ? ' · lần trước ' + fmtDate(m.last_done_on) : ''}</div></div>
            {editable && <><button className="btn small" onClick={() => setDone(m)}>Đã làm</button><button className="btn ghost small" onClick={() => setMForm(m as unknown as Record<string, unknown>)}>Sửa</button></>}</li>))}</ul>}
        <h3>Lịch sử sửa chữa, bảo dưỡng</h3>
        {logs.loading ? <Loading /> : (logs.data ?? []).length === 0 ? <p className="faint">Chưa có.</p> : <ul className="list">{logs.data!.map((l) => (
          <li key={l.id} className="row"><span className="faint" style={{ minWidth: 84 }}>{fmtDate(l.done_on)}</span><span className="grow">{l.title}{l.vendor ? ' · ' + l.vendor : ''}</span>{l.cost ? <b>{vnd(l.cost)}</b> : null}</li>))}</ul>}
        {editable && <div className="form-actions"><TrashButton table="home.items" id={item.id} what="Đồ dùng này cùng lịch bảo dưỡng và lịch sử" onDone={() => { onClose(); onChanged(); }} /><button className="btn secondary" onClick={onEdit}>Sửa thông tin</button></div>}
      </div>
      {mForm !== undefined && <RecordForm title={mForm ? 'Sửa lịch bảo dưỡng' : 'Lịch bảo dưỡng'} schema="home" table="maintenance" defaultVisibility="adults" fields={MAINT_FIELDS} initial={mForm}
        fixed={{ item_id: item.id, visibility: item.visibility }} withVisibility={false} onClose={() => setMForm(undefined)} onSaved={() => { setMForm(undefined); onChanged(); }} />}
      {done && <ServiceForm m={done} canFinance={perms.canFinance} onClose={() => setDone(null)} onSaved={() => { setDone(null); onChanged(); logs.reload(); }} />}
    </Modal>
  );
}

function ServiceForm({ m, canFinance, onClose, onSaved }: { m: Maint; canFinance: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ done_on: todayVN(), cost: '', vendor: '', account: '', note: '' });
  const accounts = useLoad(async () => (canFinance ? unwrap(finance().from('accounts').select('id, name').eq('archived', false).order('sort_order')) as Promise<{ id: string; name: string }[]> : []), [canFinance]);
  const { busy, run } = useAction();
  return (
    <Modal title={`Đã làm: ${m.title}`} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const cost = f.cost.trim() ? parseMoney(f.cost) : null;
        if (f.cost.trim() && cost === null) throw new Error('Không đọc được chi phí');
        await unwrap(home().rpc('record_service', { p_maintenance: m.id, p_done_on: f.done_on, p_cost: cost, p_vendor: f.vendor.trim() || null, p_account: f.account || null, p_note: f.note.trim() || null }));
        onSaved();
      }); }}>
        <div className="form-grid">
          <label className="field">Ngày làm<input type="date" required max={todayVN()} value={f.done_on} onChange={(e) => setF({ ...f, done_on: e.target.value })} /></label>
          <label className="field">Chi phí<input value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} placeholder="250k" />{f.cost && <span className="money-preview">{parseMoney(f.cost) != null ? vnd(parseMoney(f.cost)!) : '?'}</span>}</label>
          <label className="field">Thợ / cửa hàng<input maxLength={160} value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} /></label>
          {canFinance && <label className="field">Ghi khoản chi vào Tài chính<select value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })}>
            <option value="">— Không ghi —</option>{(accounts.data ?? []).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
        </div>
        <label className="field">Ghi chú<input maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        <p className="faint">{m.every_months ? `Lần tới sẽ tự dời sang ${m.every_months} tháng sau.` : 'Việc này không lặp lại.'}</p>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}
