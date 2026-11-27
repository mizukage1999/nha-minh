// MODULE 06 — Sức khỏe gia đình: hồ sơ khám, thuốc đang dùng (nhắc giờ), tiêm chủng.
// Ứng dụng CHỈ ghi lại và nhắc. Không chẩn đoán, không kê đơn, không đổi liều — liều thuốc là chữ bạn chép từ đơn bác sĩ.
import { useState } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, todayVN } from '../lib/format';
import { health } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, PageHead, useLoad } from '../ui/kit';
import { FileLinks, personName, RecordForm, TrashButton, useCanEdit, useRefs, type Field } from '../ui/crud';

const KIND: [string, string][] = [['kham', 'Khám bệnh'], ['xet_nghiem', 'Xét nghiệm'], ['chan_doan_hinh_anh', 'Siêu âm / X-quang / chụp'], ['di_ung', 'Dị ứng'],
  ['benh_man_tinh', 'Bệnh mạn tính'], ['phau_thuat', 'Phẫu thuật'], ['nhap_vien', 'Nhập viện'], ['khac', 'Khác']];
const kindLabel = (k: string) => KIND.find(([x]) => x === k)?.[1] ?? k;

interface Rec { id: string; owner_id: string; visibility: string; person_id: string; kind: string; title: string; occurred_on: string; facility: string | null; doctor: string | null; notes: string | null; file_ids: string[] }
interface Med { id: string; owner_id: string; visibility: string; person_id: string; name: string; dosage_text: string; times: string[]; start_on: string; end_on: string | null; prescribed_by: string | null; notes: string | null; active: boolean }
interface Vac { id: string; owner_id: string; visibility: string; person_id: string; vaccine: string; dose_no: number | null; given_on: string | null; next_due_on: string | null; place: string | null; notes: string | null; file_ids: string[] }

const REC_FIELDS: Field[] = [
  { key: 'person_id', label: 'Của ai', type: 'person', required: true }, { key: 'kind', label: 'Loại', type: 'select', options: KIND, required: true },
  { key: 'title', label: 'Tiêu đề', required: true, max: 200, placeholder: 'Khám nhi định kỳ' }, { key: 'occurred_on', label: 'Ngày', type: 'date', required: true },
  { key: 'facility', label: 'Nơi khám', max: 200 }, { key: 'doctor', label: 'Bác sĩ', max: 120 },
  { key: 'notes', label: 'Ghi chú (được mã hóa khi lưu)', type: 'textarea', hint: 'Chép lời dặn của bác sĩ, kết quả… Ứng dụng không phân tích hay đánh giá.' },
  { key: 'file_ids', label: 'Ảnh / PDF kết quả, đơn thuốc', type: 'files' },
];
const MED_FIELDS: Field[] = [
  { key: 'person_id', label: 'Người dùng thuốc', type: 'person', required: true }, { key: 'name', label: 'Tên thuốc', required: true, max: 160 },
  { key: 'dosage_text', label: 'Liều dùng — chép đúng theo đơn', required: true, max: 300, wide: true, placeholder: '5 ml × 2 lần/ngày sau ăn' },
  { key: 'times', label: 'Giờ nhắc', type: 'times', placeholder: '08:00, 20:00', hint: 'Cách nhau dấu phẩy. Bỏ trống nếu không cần nhắc.' },
  { key: 'prescribed_by', label: 'Bác sĩ kê đơn', max: 160 }, { key: 'start_on', label: 'Từ ngày', type: 'date', required: true }, { key: 'end_on', label: 'Đến ngày', type: 'date' },
  { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 1000 }, { key: 'active', label: 'Đang dùng (bật nhắc)', type: 'check' },
];
const VAC_FIELDS: Field[] = [
  { key: 'person_id', label: 'Của ai', type: 'person', required: true }, { key: 'vaccine', label: 'Vắc-xin', required: true, max: 160, placeholder: '6 trong 1, Sởi, Cúm…' },
  { key: 'dose_no', label: 'Mũi thứ', type: 'number' }, { key: 'given_on', label: 'Ngày đã tiêm', type: 'date' }, { key: 'next_due_on', label: 'Hẹn mũi tiếp', type: 'date', hint: 'Nhắc trước 7 ngày và 1 ngày' },
  { key: 'place', label: 'Nơi tiêm', max: 200 }, { key: 'batch_no', label: 'Số lô', max: 60 }, { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 1000 },
  { key: 'file_ids', label: 'Ảnh sổ tiêm', type: 'files' },
];

export function HealthPage() {
  const perms = usePerms();
  const refs = useRefs();
  const canEdit = useCanEdit('health');
  const [tab, setTab] = useState<'records' | 'meds' | 'vaccines'>('records');
  const [who, setWho] = useState('');
  const [form, setForm] = useState<{ kind: 'records' | 'meds' | 'vaccines'; row: Record<string, unknown> | null } | null>(null);
  const data = useLoad(async () => {
    const [records, meds, vaccines] = await Promise.all([
      unwrap(health().from('records_v').select('*').order('occurred_on', { ascending: false })) as Promise<Rec[]>,
      unwrap(health().from('medications').select('*').order('active', { ascending: false }).order('start_on', { ascending: false })) as Promise<Med[]>,
      unwrap(health().from('vaccinations').select('*').order('next_due_on', { ascending: true, nullsFirst: false })) as Promise<Vac[]>,
    ]);
    return { records, meds, vaccines };
  }, []);
  if (!perms.can('health')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem Sức khỏe gia đình.</Empty>;
  if (data.loading || refs.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const r = refs.data;
  const f = <T extends { person_id: string }>(l: T[]) => (who ? l.filter((x) => x.person_id === who) : l);
  const { records, meds, vaccines } = data.data!;
  const today = todayVN();
  const people = [...new Set([...records, ...meds, ...vaccines].map((x) => x.person_id))];
  return (
    <div>
      <PageHead title="Sức khỏe gia đình" sub="Ghi lại lần khám, thuốc đang dùng, lịch tiêm — và nhắc đúng giờ. Mặc định chỉ mình bạn xem.">
        {perms.can('health', 'create') && <button className="btn" onClick={() => setForm({ kind: tab, row: null })}>+ {tab === 'records' ? 'Lần khám' : tab === 'meds' ? 'Thuốc' : 'Mũi tiêm'}</button>}
      </PageHead>
      <div className="alert info" style={{ marginBottom: 12 }}>Ứng dụng không chẩn đoán, không kê đơn, không thay đổi liều thuốc. Mọi quyết định về sức khỏe hãy hỏi bác sĩ hoặc dược sĩ.</div>
      {people.length > 1 && <div className="chips" style={{ marginBottom: 10 }}>
        <button className={`chip ${who === '' ? 'on' : ''}`} onClick={() => setWho('')}>Mọi người</button>
        {people.map((p) => <button key={p} className={`chip ${who === p ? 'on' : ''}`} onClick={() => setWho(p)}>{personName(r, p)}</button>)}
      </div>}
      <div className="tabs" role="tablist">
        {([['records', `Khám & xét nghiệm (${f(records).length})`], ['meds', `Thuốc (${f(meds).filter((m) => m.active).length} đang dùng)`], ['vaccines', `Tiêm chủng (${f(vaccines).length})`]] as const).map(([k, l]) =>
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'records' && (f(records).length === 0 ? <div className="card"><Empty icon="🩺">Chưa có lần khám nào.</Empty></div> : (
        <div className="card"><ul className="list">{f(records).map((x) => (
          <li key={x.id} className="stack" style={{ gap: 4 }}>
            <div className="row"><b>{x.title}</b><Badge>{kindLabel(x.kind)}</Badge>{x.visibility === 'private' && <span className="faint">🔒</span>}<span className="spacer" />
              {canEdit(x) && <><button className="btn ghost small" onClick={() => setForm({ kind: 'records', row: x as unknown as Record<string, unknown> })}>Sửa</button><TrashButton table="health.records" id={x.id} onDone={data.reload} /></>}</div>
            <span className="faint">{fmtDate(x.occurred_on)} · {personName(r, x.person_id)}{x.facility ? ' · ' + x.facility : ''}{x.doctor ? ' · BS ' + x.doctor : ''}</span>
            {x.notes && <p className="pre">{x.notes}</p>}<FileLinks ids={x.file_ids} />
          </li>))}</ul></div>))}
      {tab === 'meds' && (f(meds).length === 0 ? <div className="card"><Empty icon="💊">Chưa có thuốc nào. Thêm thuốc theo đơn để được nhắc giờ uống.</Empty></div> : (
        <div className="card"><ul className="list">{f(meds).map((m) => {
          const ended = m.end_on && m.end_on < today;
          return (
            <li key={m.id} className="stack" style={{ gap: 4, opacity: m.active && !ended ? 1 : 0.6 }}>
              <div className="row"><b>💊 {m.name}</b>{m.active && !ended ? <Badge tone="green">Đang dùng</Badge> : <Badge>Đã ngừng</Badge>}<span className="spacer" />
                {canEdit(m) && <><button className="btn ghost small" onClick={() => setForm({ kind: 'meds', row: m as unknown as Record<string, unknown> })}>Sửa</button><TrashButton table="health.medications" id={m.id} onDone={data.reload} /></>}</div>
              <span>{m.dosage_text}</span>
              <span className="faint">{personName(r, m.person_id)} · {m.times.length ? 'nhắc lúc ' + m.times.join(', ') : 'không nhắc'} · từ {fmtDate(m.start_on)}{m.end_on ? ' đến ' + fmtDate(m.end_on) : ''}{m.prescribed_by ? ' · BS ' + m.prescribed_by : ''}</span>
            </li>);
        })}</ul></div>))}
      {tab === 'vaccines' && (f(vaccines).length === 0 ? <div className="card"><Empty icon="💉">Chưa có mũi tiêm nào.</Empty></div> : (
        <div className="card table-wrap"><table className="table">
          <thead><tr><th>Người</th><th>Vắc-xin</th><th>Mũi</th><th>Đã tiêm</th><th>Hẹn mũi tiếp</th><th>Nơi tiêm</th><th /></tr></thead>
          <tbody>{f(vaccines).map((v) => (
            <tr key={v.id}><td>{personName(r, v.person_id)}</td><td>{v.vaccine}</td><td>{v.dose_no ?? ''}</td><td>{fmtDate(v.given_on)}</td>
              <td>{v.next_due_on ? <>{fmtDate(v.next_due_on)} {v.next_due_on < today ? <Badge tone="red">Quá hẹn</Badge> : v.next_due_on <= addDays(today, 7) ? <Badge tone="amber">Sắp tới</Badge> : null}</> : ''}</td>
              <td>{v.place}</td><td className="row">{canEdit(v) && <><button className="btn ghost small" onClick={() => setForm({ kind: 'vaccines', row: v as unknown as Record<string, unknown> })}>Sửa</button><TrashButton table="health.vaccinations" id={v.id} onDone={data.reload} /></>}<FileLinks ids={v.file_ids} /></td></tr>))}</tbody>
        </table></div>))}
      {form && <RecordForm title={form.row ? 'Sửa' : form.kind === 'records' ? 'Thêm lần khám' : form.kind === 'meds' ? 'Thêm thuốc' : 'Thêm mũi tiêm'} schema="health"
        table={form.kind === 'records' ? 'records' : form.kind === 'meds' ? 'medications' : 'vaccinations'}
        fields={form.kind === 'records' ? REC_FIELDS : form.kind === 'meds' ? MED_FIELDS : VAC_FIELDS} refs={r} defaultVisibility="private"
        initial={form.row} transform={form.kind === 'records' ? (row) => ({ ...row, notes: row.notes ?? '' }) : undefined} defaults={{ person_id: who || undefined, occurred_on: todayVN(), start_on: todayVN(), active: true }}
        onClose={() => setForm(null)} onSaved={() => { setForm(null); data.reload(); }} />}
    </div>
  );
}

export const addDays = (d: string, n: number) => new Date(new Date(d + 'T00:00:00Z').getTime() + n * 864e5).toISOString().slice(0, 10);
