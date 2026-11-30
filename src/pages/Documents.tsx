// MODULE 11 — Giấy tờ và tài liệu: CCCD, hộ chiếu, khai sinh, sổ đỏ, bảo hiểm… ảnh gốc + nơi cất bản giấy + nhắc hết hạn.
// Số giấy tờ được mã hóa khi lưu; chỉ hiện 4 số cuối, bấm "Hiện số" mới giải mã và việc xem được ghi nhật ký.
import { useState } from 'react';
import { needsReauth, useReauth } from '../lib/reauth';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate } from '../lib/format';
import { documents } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, PageHead, useLoad, useToast } from '../ui/kit';
import { FileLinks, personName, RecordForm, TrashButton, useCanEdit, useRefs, type Field } from '../ui/crud';

export const DOC_KINDS: [string, string, string][] = [['cccd', 'Căn cước / CCCD', '🪪'], ['ho_chieu', 'Hộ chiếu', '🛂'], ['khai_sinh', 'Giấy khai sinh', '👶'],
  ['ket_hon', 'Đăng ký kết hôn', '💍'], ['ho_khau', 'Hộ khẩu / cư trú', '🏠'], ['bang_lai', 'Bằng lái xe', '🚗'], ['dang_ky_xe', 'Đăng ký xe', '🛵'],
  ['bao_hiem_y_te', 'Bảo hiểm y tế', '🏥'], ['bao_hiem', 'Bảo hiểm khác', '🛡️'], ['so_do', 'Sổ đỏ / sổ hồng', '📕'], ['hop_dong', 'Hợp đồng', '📝'],
  ['bang_cap', 'Bằng cấp', '🎓'], ['hoc_ba', 'Học bạ', '📘'], ['so_tiem', 'Sổ tiêm chủng', '💉'], ['khac', 'Khác', '📄']];
interface Doc { id: string; owner_id: string; visibility: string; person_id: string | null; kind: string; title: string; number_last4: string | null; issued_on: string | null;
  expires_on: string | null; issuer: string | null; storage_place: string | null; notes: string | null; file_ids: string[]; is_protected: boolean; days_to_expiry: number | null }

const FIELDS: Field[] = [
  { key: 'kind', label: 'Loại giấy tờ', type: 'select', required: true, options: DOC_KINDS.map(([k, l]) => [k, l]) }, { key: 'person_id', label: 'Của ai', type: 'person' },
  { key: 'title', label: 'Tên gọi', required: true, max: 200, placeholder: 'CCCD của mẹ' },
  { key: 'number', label: 'Số giấy tờ (mã hóa khi lưu)', max: 60, hint: 'Khi sửa: bỏ trống = giữ số cũ' },
  { key: 'issued_on', label: 'Ngày cấp', type: 'date' }, { key: 'expires_on', label: 'Ngày hết hạn', type: 'date', hint: 'Nhắc trước 60, 30, 7 ngày' },
  { key: 'issuer', label: 'Nơi cấp', max: 200 }, { key: 'storage_place', label: 'Bản giấy cất ở đâu', max: 200, placeholder: 'Tủ sắt phòng ngủ, ngăn 2' },
  { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 2000 }, { key: 'file_ids', label: 'Ảnh / bản scan (giữ bản gốc)', type: 'files' },
];

export function DocumentsPage() {
  const perms = usePerms();
  const toast = useToast();
  const refs = useRefs();
  const canEdit = useCanEdit('documents');
  const [form, setForm] = useState<Record<string, unknown> | null | undefined>(undefined);
  const [shown, setShown] = useState<Record<string, string>>({});
  const reauth = useReauth();
  const [fresh, setFresh] = useState(() => reauth.isFresh());
  const data = useLoad(() => unwrap(documents().from('documents_v').select('*').order('kind').order('title')) as Promise<Doc[]>, []);
  if (!perms.can('documents')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem giấy tờ.</Empty>;
  if (data.loading || refs.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const docs = data.data!;
  const soon = docs.filter((d) => d.days_to_expiry !== null && d.days_to_expiry <= 60);
  const groups = new Map<string, Doc[]>();
  for (const d of docs) { const k = d.person_id ?? ''; groups.set(k, [...(groups.get(k) ?? []), d]); }
  const reveal = async (id: string) => {
    if (shown[id]) { setShown(({ [id]: _, ...rest }) => rest); return; }
    const run = async () => { const n = await unwrap(documents().rpc('reveal_number', { p_id: id })) as string; setShown((s) => ({ ...s, [id]: n })); setTimeout(() => setShown(({ [id]: _, ...rest }) => rest), 30_000); };
    try { await run(); }
    catch (e) {
      if (!needsReauth(e)) { toast.error(e); return; }
      if (!(await reauth.ensure('Xem số giấy tờ đầy đủ cần xác thực lại.'))) return;
      setFresh(true);
      try { await run(); } catch (e2) { toast.error(e2); }
    }
  };
  const toggleProtect = async (d: Doc) => { try { await unwrap(documents().from('documents').update({ is_protected: !d.is_protected }).eq('id', d.id)); data.reload(); } catch (e) { toast.error(e); } };
  return (
    <div>
      <PageHead title="Giấy tờ & tài liệu" sub="Ảnh gốc giấy tờ, nơi cất bản giấy, nhắc trước khi hết hạn. Số giấy tờ được mã hóa; mặc định chỉ mình bạn xem.">
        {perms.can('documents', 'create') && <button className="btn" onClick={() => setForm(null)}>+ Giấy tờ</button>}
      </PageHead>
      {!fresh && docs.some((d) => d.is_protected && d.file_ids.length > 0) && (
        <div className="private-gate" style={{ marginBottom: 12 }}>
          <span className="pg-ico">🛡</span>
          <div className="grow"><b>Ảnh giấy tờ được bảo vệ đang khóa</b><span className="faint">Xác thực lại để mở ảnh / bản scan trong 10 phút. Lần mở được ghi vào nhật ký.</span></div>
          <button className="btn small" onClick={async () => { if (await reauth.ensure('Mở ảnh giấy tờ được bảo vệ cần xác thực lại.')) { setFresh(true); data.reload(); } }}>Mở khóa</button>
        </div>)}
      {soon.length > 0 && <div className="alert warn" style={{ marginBottom: 12 }}>⏰ Sắp hết hạn: {soon.map((d) => `${d.title} (${d.days_to_expiry! < 0 ? 'đã hết hạn' : d.days_to_expiry === 0 ? 'hôm nay' : `còn ${d.days_to_expiry} ngày`})`).join(' · ')}</div>}
      {docs.length === 0 ? <div className="card"><Empty icon="🪪">Chưa có giấy tờ nào. Chụp CCCD, khai sinh, bảo hiểm… để khi cần là có ngay.</Empty></div> :
        [...groups.entries()].map(([pid, list]) => (
          <section key={pid}><div className="list-date">{pid ? personName(refs.data, pid) : 'Chung cả nhà'}</div>
            <div className="card"><ul className="list">{list.map((d) => (
              <li key={d.id} className="stack" style={{ gap: 4 }}>
                <div className="row"><span style={{ fontSize: '1.3rem' }}>{DOC_KINDS.find(([k]) => k === d.kind)?.[2]}</span><b>{d.title}</b>
                  {d.visibility === 'private' && <span className="faint" title="Chỉ mình tôi">🔒</span>}
                  {d.visibility === 'adults' && <Badge>Người lớn</Badge>}{d.visibility === 'family' && <Badge>Cả nhà</Badge>}
                  {d.owner_id !== perms.userId && <Badge tone="amber">Được chia sẻ</Badge>}
                  {d.days_to_expiry !== null && (d.days_to_expiry < 0 ? <Badge tone="red">Đã hết hạn</Badge> : d.days_to_expiry <= 60 ? <Badge tone="amber">Còn {d.days_to_expiry} ngày</Badge> : null)}
                  <span className="spacer" />
                  {canEdit(d) && <><button className="btn ghost small" onClick={() => setForm(d as unknown as Record<string, unknown>)}>Sửa</button>
                    <button className="btn ghost small" onClick={() => void toggleProtect(d)} title="Giấy tờ được bảo vệ không xóa được">{d.is_protected ? '🛡 Đang bảo vệ' : 'Bảo vệ'}</button>
                    {!d.is_protected && <TrashButton table="documents.documents" id={d.id} onDone={data.reload} />}</>}
                </div>
                <span className="faint">
                  {d.number_last4 && <>Số: <span className="mono">{shown[d.id] ?? `•••• ${d.number_last4}`}</span> <button className="link-btn" onClick={() => void reveal(d.id)}>{shown[d.id] ? 'Ẩn' : 'Hiện số'}</button> · </>}
                  {d.issued_on ? `cấp ${fmtDate(d.issued_on)}` : ''}{d.issuer ? ' tại ' + d.issuer : ''}{d.expires_on ? ` · hết hạn ${fmtDate(d.expires_on)}` : ''}
                </span>
                {d.storage_place && <span className="faint">📍 Bản giấy: {d.storage_place}</span>}
                {d.notes && <p className="pre">{d.notes}</p>}
                {d.is_protected && !fresh && d.file_ids.length > 0 ? <span className="faint">🔒 {d.file_ids.length} tệp — mở khóa để xem</span> : <FileLinks ids={d.file_ids} />}
              </li>))}</ul></div>
          </section>))}
      {form !== undefined && <RecordForm title={form ? 'Sửa giấy tờ' : 'Giấy tờ mới'} schema="documents" table="documents" fields={FIELDS} refs={refs.data}
        initial={form ? { ...form, number: '' } : null} defaultVisibility="private" defaults={{ kind: 'cccd' }}
        transform={(row) => { const r = { ...row }; if (!r.number) delete r.number; return r; }}
        onClose={() => setForm(undefined)} onSaved={() => { setForm(undefined); data.reload(); }} />}
    </div>
  );
}
