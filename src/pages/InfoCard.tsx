// Thẻ thông tin nhanh: gom trên MỘT màn hình mọi thứ hay phải khai khi đi tiêm, đi khám, làm giấy tờ
// (họ tên, ngày sinh, số định danh, BHYT, dị ứng, lịch tiêm, thuốc đang dùng, cha mẹ + số điện thoại, ảnh giấy tờ).
// Không sao chép dữ liệu: đọc trực tiếp từ các module, theo đúng quyền của người xem.
import { useEffect, useState } from 'react';
import { usePerms } from '../lib/auth';
import { needsReauth, useReauth } from '../lib/reauth';
import { unwrap } from '../lib/errors';
import { ageLabel, fmtDate, todayVN } from '../lib/format';
import { currentSearch, replaceUrl, useRouter } from '../lib/router';
import { documents, health, people } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, Spinner, useLoad, useToast } from '../ui/kit';
import { FileLinks, RecordForm, type Field } from '../ui/crud';
import { DOC_KINDS } from './Documents';

interface Person { id: string; full_name: string; nickname: string | null; birth_date: string | null; gender: string | null; hometown: string | null; relation_label: string | null; is_deceased: boolean }
interface Detail { id: string; phone: string | null; address: string | null; birth_place: string | null }
interface Doc { id: string; kind: string; title: string; number_last4: string | null; issued_on: string | null; expires_on: string | null; issuer: string | null; storage_place: string | null; file_ids: string[]; days_to_expiry: number | null }
interface Rec { id: string; kind: string; title: string; occurred_on: string; notes: string | null }
interface Med { id: string; name: string; dosage_text: string; active: boolean; end_on: string | null }
interface Vac { id: string; vaccine: string; dose_no: number | null; given_on: string | null; next_due_on: string | null; place: string | null }

type Mode = 'tiem' | 'kham' | 'giay_to' | 'tat_ca';
const MODES: [Mode, string][] = [['tiem', '💉 Đi tiêm'], ['kham', '🩺 Đi khám'], ['giay_to', '📄 Làm giấy tờ'], ['tat_ca', 'Tất cả']];
// Giấy tờ hay được hỏi theo từng việc
const DOCS_FOR: Record<Mode, string[] | null> = {
  tiem: ['khai_sinh', 'cccd', 'bao_hiem_y_te', 'so_tiem'],
  kham: ['cccd', 'bao_hiem_y_te', 'khai_sinh', 'bao_hiem'],
  giay_to: ['cccd', 'khai_sinh', 'ho_chieu', 'ho_khau', 'ket_hon', 'bao_hiem_y_te'],
  tat_ca: null,
};
const GENDER: Record<string, string> = { nam: 'Nam', nu: 'Nữ', khac: 'Khác' };
const VAC_FIELDS: Field[] = [
  { key: 'vaccine', label: 'Vắc-xin', required: true, max: 160 }, { key: 'dose_no', label: 'Mũi thứ', type: 'number' },
  { key: 'given_on', label: 'Ngày tiêm', type: 'date' }, { key: 'next_due_on', label: 'Hẹn mũi tiếp', type: 'date', hint: 'Nhắc trước 7 ngày và 1 ngày' },
  { key: 'place', label: 'Nơi tiêm', max: 200 }, { key: 'batch_no', label: 'Số lô', max: 60 }, { key: 'file_ids', label: 'Ảnh sổ tiêm / phiếu tiêm', type: 'files' },
];

async function copy(text: string, toast: ReturnType<typeof useToast>, what = 'Đã chép') {
  try { await navigator.clipboard.writeText(text); toast.ok(what); } catch { toast.error(new Error('Trình duyệt không cho chép — hãy bấm giữ để chọn chữ.')); }
}

function Line({ label, value, onCopy }: { label: string; value: string | null | undefined; onCopy?: (v: string) => void }) {
  if (!value) return null;
  return (
    <div className="info-line">
      <span className="info-label">{label}</span>
      <span className="info-value">{value}</span>
      {onCopy && <button type="button" className="link-btn" aria-label={`Chép ${label}`} onClick={() => onCopy(value)}>chép</button>}
    </div>
  );
}

export function InfoCardPage() {
  const perms = usePerms();
  const toast = useToast();
  const { navigate } = useRouter();
  const q = new URLSearchParams(currentSearch());
  const [mode, setMode] = useState<Mode>((q.get('che-do') as Mode) || 'tiem');
  const [big, setBig] = useState(false);
  const [revealed, setRevealed] = useState<Record<string, string>>({});
  const [revealing, setRevealing] = useState(false);
  const [addVac, setAddVac] = useState(false);
  const persons = useLoad(() => unwrap(people().from('persons').select('id, full_name, nickname, birth_date, gender, hometown, relation_label, is_deceased').eq('is_deceased', false).order('sort_order')) as Promise<Person[]>, []);
  const [sel, setSel] = useState<string | null>(q.get('nguoi'));
  const pid = sel ?? persons.data?.[0]?.id ?? null;
  const reauth = useReauth();
  useEffect(() => { if (pid) replaceUrl(`/the-thong-tin?nguoi=${pid}&che-do=${mode}`); setRevealed({}); }, [pid, mode]);
  const canDocs = perms.can('documents'), canHealth = perms.can('health');
  const data = useLoad(async () => {
    if (!pid) return null;
    const parentIds = (await unwrap(people().from('relationships').select('person_a').eq('person_b', pid).eq('kind', 'parent')) as { person_a: string }[]).map((r) => r.person_a);
    const ids = [pid, ...parentIds];
    const [details, parents, docs, recs, meds, vacs] = await Promise.all([
      unwrap(people().from('person_details').select('id, phone, address, birth_place').in('id', ids)) as Promise<Detail[]>,
      parentIds.length ? unwrap(people().from('persons').select('id, full_name, nickname, birth_date, gender, hometown, relation_label, is_deceased').in('id', parentIds)) as Promise<Person[]> : Promise.resolve([]),
      canDocs ? unwrap(documents().from('documents_v').select('id, kind, title, number_last4, issued_on, expires_on, issuer, storage_place, file_ids, days_to_expiry').eq('person_id', pid)) as Promise<Doc[]> : Promise.resolve([]),
      canHealth ? unwrap(health().from('records_v').select('id, kind, title, occurred_on, notes').eq('person_id', pid).in('kind', ['di_ung', 'benh_man_tinh']).order('occurred_on', { ascending: false })) as Promise<Rec[]> : Promise.resolve([]),
      canHealth ? unwrap(health().from('medications').select('id, name, dosage_text, active, end_on').eq('person_id', pid).eq('active', true)) as Promise<Med[]> : Promise.resolve([]),
      canHealth ? unwrap(health().from('vaccinations').select('id, vaccine, dose_no, given_on, next_due_on, place').eq('person_id', pid).order('given_on', { ascending: false, nullsFirst: true })) as Promise<Vac[]> : Promise.resolve([]),
    ]);
    return { details, parents, docs, recs, meds, vacs };
  }, [pid, canDocs, canHealth]);

  if (persons.loading) return <Loading />;
  if (persons.error) return <ErrorBox error={persons.error} onRetry={persons.reload} />;
  if (!persons.data!.length) return <Empty icon="🪪">Chưa có hồ sơ thành viên. Thêm ở mục Hồ sơ thành viên trước.</Empty>;
  const p = persons.data!.find((x) => x.id === pid)!;
  const d = data.data;
  const det = d?.details.find((x) => x.id === pid);
  const want = DOCS_FOR[mode];
  const docs = (d?.docs ?? []).filter((x) => !want || want.includes(x.kind)).sort((a, b) => (want ? want.indexOf(a.kind) - want.indexOf(b.kind) : 0));
  const allergies = (d?.recs ?? []).filter((r) => r.kind === 'di_ung');
  const chronic = (d?.recs ?? []).filter((r) => r.kind === 'benh_man_tinh');
  const today = todayVN();
  const meds = (d?.meds ?? []).filter((m) => !m.end_on || m.end_on >= today);
  const vacsGiven = (d?.vacs ?? []).filter((v) => v.given_on);
  const nextVac = (d?.vacs ?? []).filter((v) => v.next_due_on && v.next_due_on >= today).sort((a, b) => a.next_due_on!.localeCompare(b.next_due_on!))[0];
  const nextDose = nextVac?.dose_no ? (nextVac.given_on ? nextVac.dose_no + 1 : nextVac.dose_no) : null;
  const showHealth = mode !== 'giay_to';
  const docNo = (x: Doc) => revealed[x.id] ?? (x.number_last4 ? `•••• ${x.number_last4}` : null);
  const c = (v: string) => void copy(v, toast);

  const revealAll = async () => {
    // Database yêu cầu đã xác thực lại trong 10 phút; hỏi trước một lần cho cả thẻ.
    if (!(await reauth.ensure('Hiện số giấy tờ đầy đủ cần xác thực lại.'))) return;
    setRevealing(true);
    try {
      const out: Record<string, string> = {};
      for (const x of docs.filter((y) => y.number_last4)) out[x.id] = await unwrap(documents().rpc('reveal_number', { p_id: x.id })) as string;
      setRevealed(out);
      setTimeout(() => setRevealed({}), 60_000);
    } catch (e) { toast.error(needsReauth(e) ? new Error('Phiên xác thực đã hết hạn — bấm lại để xác thực.') : e); } finally { setRevealing(false); }
  };
  const asText = () => [
    `Họ tên: ${p.full_name}`, p.birth_date && `Ngày sinh: ${fmtDate(p.birth_date)} (${ageLabel(p.birth_date)})`, p.gender && `Giới tính: ${GENDER[p.gender]}`,
    det?.address && `Địa chỉ: ${det.address}`, det?.phone && `SĐT: ${det.phone}`,
    ...docs.map((x) => `${DOC_KINDS.find(([k]) => k === x.kind)?.[1] ?? x.title}: ${revealed[x.id] ?? (x.number_last4 ? '…' + x.number_last4 : '')}${x.expires_on ? ` (hạn ${fmtDate(x.expires_on)})` : ''}`),
    showHealth && `Dị ứng: ${allergies.length ? allergies.map((a) => a.title).join(', ') : 'chưa ghi nhận'}`,
    showHealth && meds.length > 0 && `Thuốc đang dùng: ${meds.map((m) => `${m.name} (${m.dosage_text})`).join('; ')}`,
    ...(d?.parents ?? []).map((pp) => `${pp.relation_label ?? 'Người thân'}: ${pp.full_name}${d?.details.find((x) => x.id === pp.id)?.phone ? ' – ' + d!.details.find((x) => x.id === pp.id)!.phone : ''}`),
  ].filter(Boolean).join('\n');

  return (
    <div className={big ? 'info-big' : ''}>
      <div className="row wrap" style={{ marginBottom: 10 }}>
        <h1 style={{ margin: 0 }} className="grow">Thẻ thông tin</h1>
        <button className="btn ghost small" onClick={() => setBig(!big)}>{big ? 'Chữ thường' : '🔍 Chữ to (đưa nhân viên xem)'}</button>
      </div>
      <div className="chips" style={{ marginBottom: 8 }}>{persons.data!.map((x) => (
        <button key={x.id} className={`chip ${x.id === pid ? 'on' : ''}`} onClick={() => setSel(x.id)}>{x.nickname || x.full_name}</button>))}</div>
      <div className="seg" style={{ marginBottom: 12 }}>{MODES.map(([k, l]) => <button key={k} className={mode === k ? 'on' : ''} aria-pressed={mode === k} onClick={() => setMode(k)}>{l}</button>)}</div>

      {data.loading ? <Loading /> : data.error ? <ErrorBox error={data.error} onRetry={data.reload} /> : (
        <div className="stack">
          <section className="card info-card">
            <h2>{p.full_name}</h2>
            <Line label="Ngày sinh" value={p.birth_date ? `${fmtDate(p.birth_date)} · ${ageLabel(p.birth_date)}` : null} onCopy={() => c(fmtDate(p.birth_date))} />
            <Line label="Giới tính" value={p.gender ? GENDER[p.gender] : null} />
            <Line label="Nơi sinh" value={det?.birth_place} onCopy={c} />
            <Line label="Quê quán" value={p.hometown} onCopy={c} />
            <Line label="Địa chỉ" value={det?.address} onCopy={c} />
            <Line label="Điện thoại" value={det?.phone} onCopy={c} />
            <div className="row" style={{ marginTop: 8 }}>
              <button className="btn secondary small" onClick={() => void copy(asText(), toast, 'Đã chép toàn bộ thẻ — dán vào Zalo / form khai báo')}>📋 Chép tất cả</button>
              <button className="btn ghost small" onClick={() => navigate(`/thanh-vien/${p.id}`)}>Sửa hồ sơ</button>
            </div>
          </section>

          {canDocs && (
            <section className="card info-card">
              <div className="card-head"><h2>🪪 Giấy tờ</h2>
                {docs.some((x) => x.number_last4) && <button className="btn small" disabled={revealing} onClick={() => void (Object.keys(revealed).length ? setRevealed({}) : revealAll())}>
                  {revealing ? <Spinner /> : Object.keys(revealed).length ? 'Ẩn số' : 'Hiện số đầy đủ'}</button>}</div>
              {docs.length === 0 ? <p className="faint">Chưa có giấy tờ {mode === 'tat_ca' ? '' : 'cần cho việc này '}của {p.nickname || p.full_name}. <button className="link-btn" onClick={() => navigate('/giay-to')}>Thêm ở mục Giấy tờ</button></p> :
                docs.map((x) => (
                  <div key={x.id} className="info-doc">
                    <div className="row"><b>{DOC_KINDS.find(([k]) => k === x.kind)?.[2]} {x.title}</b>
                      {x.days_to_expiry !== null && x.days_to_expiry < 0 && <Badge tone="red">Đã hết hạn</Badge>}
                      {x.days_to_expiry !== null && x.days_to_expiry >= 0 && x.days_to_expiry <= 60 && <Badge tone="amber">Còn {x.days_to_expiry} ngày</Badge>}</div>
                    <Line label="Số" value={docNo(x)} onCopy={revealed[x.id] ? c : undefined} />
                    <Line label="Cấp" value={[x.issued_on && fmtDate(x.issued_on), x.issuer].filter(Boolean).join(' · ') || null} />
                    <Line label="Hết hạn" value={x.expires_on ? fmtDate(x.expires_on) : null} />
                    <Line label="Bản giấy" value={x.storage_place} />
                    {x.file_ids.length > 0 && <div className="row"><span className="info-label">Ảnh</span><FileLinks ids={x.file_ids} /></div>}
                  </div>))}
              {Object.keys(revealed).length > 0 && <p className="faint">Số đầy đủ tự ẩn sau 60 giây. Mỗi lần xem được ghi vào nhật ký.</p>}
            </section>
          )}

          {canHealth && showHealth && (
            <section className="card info-card">
              <h2>🩺 Sức khỏe cần khai</h2>
              <div className="info-line"><span className="info-label">Dị ứng</span><span className="info-value">{allergies.length ? allergies.map((a) => <Badge key={a.id} tone="red">{a.title}</Badge>) : <span className="faint">Chưa ghi nhận</span>}</span></div>
              {mode !== 'tiem' && <div className="info-line"><span className="info-label">Bệnh nền</span><span className="info-value">{chronic.length ? chronic.map((a) => a.title).join(', ') : <span className="faint">Chưa ghi nhận</span>}</span></div>}
              <div className="info-line"><span className="info-label">Thuốc đang dùng</span><span className="info-value">{meds.length ? meds.map((m) => `${m.name} — ${m.dosage_text}`).join('; ') : <span className="faint">Không có</span>}</span></div>
            </section>
          )}

          {canHealth && (mode === 'tiem' || mode === 'tat_ca') && (
            <section className="card info-card">
              <div className="card-head"><h2>💉 Tiêm chủng</h2>{perms.can('health', 'create') && <button className="btn small" onClick={() => setAddVac(true)}>+ Ghi mũi vừa tiêm</button>}</div>
              {nextVac && <p><Badge tone="amber">Hẹn mũi tiếp</Badge> {nextVac.vaccine}{nextDose ? ` mũi ${nextDose}` : ''} · {fmtDate(nextVac.next_due_on)}</p>}
              {vacsGiven.length === 0 ? <p className="faint">Chưa ghi mũi tiêm nào.</p> : (
                <table className="table"><thead><tr><th>Ngày</th><th>Vắc-xin</th><th>Mũi</th><th>Nơi tiêm</th></tr></thead>
                  <tbody>{vacsGiven.map((v) => <tr key={v.id}><td>{fmtDate(v.given_on)}</td><td>{v.vaccine}</td><td>{v.dose_no ?? ''}</td><td>{v.place}</td></tr>)}</tbody></table>)}
            </section>
          )}

          {(d?.parents ?? []).length > 0 && (
            <section className="card info-card">
              <h2>👨‍👩‍👧 Cha mẹ / người giám hộ</h2>
              {d!.parents.map((pp) => { const pd = d!.details.find((x) => x.id === pp.id); return (
                <div key={pp.id} className="info-doc">
                  <b>{pp.relation_label ?? 'Người thân'}: {pp.full_name}</b>
                  <Line label="Năm sinh" value={pp.birth_date ? pp.birth_date.slice(0, 4) : null} onCopy={c} />
                  <Line label="Điện thoại" value={pd?.phone} onCopy={c} />
                  <Line label="Địa chỉ" value={pd?.address} onCopy={c} />
                </div>); })}
            </section>
          )}
          {!canDocs && !canHealth && <p className="faint">Bạn chưa có quyền xem Giấy tờ và Sức khỏe nên thẻ chỉ có thông tin cơ bản.</p>}
        </div>
      )}
      {addVac && <RecordForm title={`Mũi tiêm của ${p.nickname || p.full_name}`} schema="health" table="vaccinations" fields={VAC_FIELDS} defaultVisibility="private"
        defaults={{ given_on: today, vaccine: nextVac?.vaccine ?? '', dose_no: nextDose ?? '' }} fixed={{ person_id: p.id }}
        onClose={() => setAddVac(false)} onSaved={() => { setAddVac(false); toast.ok('Đã ghi mũi tiêm'); data.reload(); }} />}
    </div>
  );
}
