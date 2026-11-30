// MODULE 05 — Hành trình của bé: cột mốc, nhật ký, cân nặng – chiều cao, ảnh có gắn tên bé.
// Chỉ ghi lại và vẽ biểu đồ; KHÔNG đánh giá, KHÔNG chẩn đoán sức khỏe.
import { currentSearch } from '../lib/router';
import { useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { ageLabel, fmtDate, todayVN } from '../lib/format';
import { album, baby, core, people } from '../lib/supabase';
import { Confirm, Empty, ErrorBox, Loading, Modal, PageHead, useAction, useLoad, useToast } from '../ui/kit';
import { useThumbs, VisibilityField } from './Album';

interface Kid { id: string; full_name: string; nickname: string | null; birth_date: string | null; gender: string | null }
interface TimelineRow { kind: 'milestone' | 'diary' | 'growth' | 'photo'; record_id: string; on_date: string; title: string | null; body: string | null; thumb_file_id: string | null; sub_kind: string | null }
interface Growth { id: string; measured_on: string; weight_kg: number | null; height_cm: number | null; head_cm: number | null; note: string | null; owner_id: string }

export const MILESTONE_KINDS: [string, string, string][] = [
  ['cuoi', 'Biết cười', '😊'], ['lay', 'Biết lẫy', '🔄'], ['ngoi', 'Biết ngồi', '🪑'], ['bo', 'Biết bò', '🐢'], ['dung', 'Đứng vững', '🧍'],
  ['di', 'Bước đi đầu tiên', '👣'], ['noi', 'Nói từ đầu tiên', '🗣️'], ['rang', 'Mọc răng', '🦷'], ['an_dam', 'Ăn dặm', '🥣'],
  ['di_hoc', 'Đi học', '🎒'], ['sinh_nhat', 'Sinh nhật', '🎂'], ['khac', 'Khác', '⭐'],
];
const MOODS: [string, string][] = [['vui', '😄 Vui'], ['binh_thuong', '🙂 Bình thường'], ['quay', '😣 Quấy'], ['met', '😴 Mệt'], ['om', '🤒 Ốm']];
const ICON: Record<string, string> = Object.fromEntries(MILESTONE_KINDS.map(([k, , i]) => [k, i]));

export function BabyPage() {
  const perms = usePerms();
  const kids = useLoad(async () => {
    const all = await unwrap(people().from('persons').select('id, full_name, nickname, birth_date, gender').eq('is_deceased', false).order('birth_date', { ascending: false })) as Kid[];
    const limit = `${Number(todayVN().slice(0, 4)) - 18}${todayVN().slice(4)}`;
    return { young: all.filter((k) => k.birth_date && k.birth_date >= limit), all };
  }, []);
  const [sel, setSel] = useState<string | null>(new URLSearchParams(currentSearch()).get('be'));
  const [showAll, setShowAll] = useState(false);
  if (!perms.can('baby')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem Hành trình của bé.</Empty>;
  if (kids.loading) return <Loading />;
  if (kids.error) return <ErrorBox error={kids.error} onRetry={kids.reload} />;
  const { young, all } = kids.data!;
  const list = showAll || young.length === 0 ? all : young;
  const kid = all.find((k) => k.id === sel) ?? list[0];
  if (!kid) return (<div><PageHead title="Hành trình của bé" /><div className="card"><Empty icon="👶">Chưa có hồ sơ. Thêm bé ở mục Hồ sơ thành viên (có ngày sinh) trước.</Empty></div></div>);
  return (
    <div>
      <PageHead title={`Hành trình của ${kid.nickname || kid.full_name}`} sub={kid.birth_date ? `${ageLabel(kid.birth_date)} · sinh ${fmtDate(kid.birth_date)}` : 'Chưa có ngày sinh'} />
      <div className="chips" style={{ marginBottom: 12 }}>
        {list.map((k) => <button key={k.id} className={`chip ${kid.id === k.id ? 'on' : ''}`} onClick={() => setSel(k.id)}>{k.nickname || k.full_name}</button>)}
        {young.length > 0 && all.length > young.length && <button className="chip" onClick={() => setShowAll(!showAll)}>{showAll ? 'Chỉ trẻ dưới 18 tuổi' : 'Mọi người'}</button>}
      </div>
      <KidView key={kid.id} kid={kid} />
    </div>
  );
}

function KidView({ kid }: { kid: Kid }) {
  const perms = usePerms();
  const [tab, setTab] = useState<'timeline' | 'milestones' | 'growth' | 'diary'>('timeline');
  const [form, setForm] = useState<'milestone' | 'growth' | 'diary' | null>(null);
  const tl = useLoad(() => unwrap(baby().rpc('timeline', { p_person: kid.id, p_limit: 300 })) as Promise<TimelineRow[]>, [kid.id]);
  const canAdd = perms.can('baby', 'create');
  const rows = tl.data ?? [];
  const thumbs = useThumbs(rows.map((r) => r.thumb_file_id));
  const shown = tab === 'timeline' ? rows : rows.filter((r) => r.kind === ({ milestones: 'milestone', growth: 'growth', diary: 'diary' } as const)[tab]);
  return (
    <>
      <div className="row" style={{ marginBottom: 8 }}>
        <div className="tabs" role="tablist" style={{ flex: 1 }}>
          {([['timeline', 'Dòng thời gian'], ['milestones', 'Cột mốc'], ['growth', 'Tăng trưởng'], ['diary', 'Nhật ký']] as const).map(([k, l]) =>
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
        </div>
      </div>
      {canAdd && (
        <div className="row" style={{ marginBottom: 12 }}>
          <button className="btn small" onClick={() => setForm('milestone')}>+ Cột mốc</button>
          <button className="btn small secondary" onClick={() => setForm('diary')}>+ Nhật ký</button>
          <button className="btn small secondary" onClick={() => setForm('growth')}>+ Cân, đo</button>
        </div>
      )}
      {tl.loading ? <Loading /> : tl.error ? <ErrorBox error={tl.error} onRetry={tl.reload} /> : tab === 'growth' ? <GrowthView kid={kid} onChanged={tl.reload} /> : shown.length === 0 ? (
        <div className="card"><Empty icon="🌱">Chưa có gì ở đây. Ghi lại những khoảnh khắc đầu đời: lần đầu cười, bước đi, gọi “mẹ”…</Empty></div>
      ) : (
        <div className="card"><ul className="timeline">{shown.map((r) => (
          <li key={r.kind + r.record_id} className={`tl-${r.kind}`}>
            <span className="tl-dot">{r.kind === 'milestone' ? ICON[r.sub_kind ?? ''] ?? '⭐' : r.kind === 'diary' ? '📝' : r.kind === 'growth' ? '📏' : '📷'}</span>
            <div className="tl-body">
              <div className="faint">{fmtDate(r.on_date)}{kid.birth_date ? ' · ' + ageLabel(kid.birth_date, r.on_date) : ''}</div>
              {r.title && <b>{r.title}</b>}{r.kind === 'diary' && r.sub_kind && <span className="faint"> {MOODS.find(([k]) => k === r.sub_kind)?.[1]}</span>}
              {r.body && <p className="pre">{r.body}</p>}
              {r.thumb_file_id && thumbs[r.thumb_file_id] && <a href={r.kind === 'photo' ? `/album?anh=${r.record_id}` : undefined}><img className="tl-img" src={thumbs[r.thumb_file_id]} alt="" /></a>}
              {(r.kind === 'milestone' || r.kind === 'diary') && <TrashLink table={r.kind === 'milestone' ? 'baby.milestones' : 'baby.diary'} id={r.record_id} onDone={tl.reload} />}
            </div>
          </li>))}</ul></div>
      )}
      {form === 'milestone' && <MilestoneForm kid={kid} onClose={() => setForm(null)} onSaved={() => { setForm(null); tl.reload(); }} />}
      {form === 'diary' && <DiaryForm kid={kid} onClose={() => setForm(null)} onSaved={() => { setForm(null); tl.reload(); }} />}
      {form === 'growth' && <GrowthForm kid={kid} onClose={() => setForm(null)} onSaved={() => { setForm(null); tl.reload(); }} />}
    </>
  );
}

function TrashLink({ table, id, onDone }: { table: string; id: string; onDone: () => void }) {
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  return <>
    <button className="link-btn" onClick={() => setAsk(true)}>Xóa</button>
    {ask && <Confirm title="Xóa mục này?" danger confirmText="Chuyển vào thùng rác" onClose={() => setAsk(false)}
      onConfirm={async () => { try { await unwrap(core().rpc('trash_rows', { p_table: table, p_ids: [id] })); toast.ok('Đã chuyển vào thùng rác'); onDone(); } catch (e) { toast.error(e); } setAsk(false); }}>
      Mục sẽ ở thùng rác 1 năm, khôi phục được.</Confirm>}
  </>;
}

function MilestoneForm({ kid, onClose, onSaved }: { kid: Kid; onClose: () => void; onSaved: () => void }) {
  const perms = usePerms();
  const [f, setF] = useState({ kind: 'cuoi', title: 'Biết cười', occurred_on: todayVN(), note: '', album_item_id: '', visibility: 'adults' });
  const photos = useLoad(async () => {
    const tagged = await unwrap(album().from('item_people').select('item_id').eq('person_id', kid.id)) as { item_id: string }[];
    if (!tagged.length) return [];
    return unwrap(album().from('items').select('id, thumb_file_id, taken_at, caption, media_type').in('id', tagged.map((t) => t.item_id)).order('taken_at', { ascending: false }).limit(24)) as Promise<{ id: string; thumb_file_id: string | null; caption: string | null }[]>;
  }, [kid.id]);
  const thumbs = useThumbs((photos.data ?? []).map((p) => p.thumb_file_id));
  const { busy, run } = useAction();
  return (
    <Modal title="Cột mốc mới" onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        await unwrap(baby().from('milestones').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, person_id: kid.id,
          kind: f.kind, title: f.title.trim(), occurred_on: f.occurred_on, note: f.note.trim() || null, album_item_id: f.album_item_id || null, visibility: f.visibility }));
        onSaved();
      }); }}>
        <div className="chips">{MILESTONE_KINDS.map(([k, l, i]) => <button type="button" key={k} className={`chip ${f.kind === k ? 'on' : ''}`}
          onClick={() => setF({ ...f, kind: k, title: k === 'khac' ? '' : l })}>{i} {l}</button>)}</div>
        <div className="form-grid">
          <label className="field">Tiêu đề<input required maxLength={160} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <label className="field">Ngày<input type="date" required value={f.occurred_on} max={todayVN()} onChange={(e) => setF({ ...f, occurred_on: e.target.value })} /></label>
        </div>
        <label className="field">Kể lại<textarea rows={3} maxLength={4000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        {(photos.data ?? []).length > 0 && (
          <div className="field"><span>Gắn một ảnh (ảnh có gắn tên {kid.nickname || kid.full_name})</span>
            <div className="strip">{photos.data!.map((p) => (
              <button type="button" key={p.id} className={`strip-item ${f.album_item_id === p.id ? 'on' : ''}`} onClick={() => setF({ ...f, album_item_id: f.album_item_id === p.id ? '' : p.id })}>
                {thumbs[p.thumb_file_id ?? ''] ? <img src={thumbs[p.thumb_file_id!]} alt={p.caption ?? ''} /> : <span className="tile-ph">🖼️</span>}
              </button>))}</div>
          </div>
        )}
        <VisibilityField value={f.visibility} onChange={(v) => setF({ ...f, visibility: v })} />
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Lưu</button></div>
      </form>
    </Modal>
  );
}

function DiaryForm({ kid, onClose, onSaved }: { kid: Kid; onClose: () => void; onSaved: () => void }) {
  const perms = usePerms();
  const [f, setF] = useState({ entry_date: todayVN(), body: '', mood: '', visibility: 'adults' });
  const { busy, run } = useAction();
  return (
    <Modal title={`Nhật ký của ${kid.nickname || kid.full_name}`} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        await unwrap(baby().from('diary').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, person_id: kid.id,
          entry_date: f.entry_date, body: f.body.trim(), mood: f.mood || null, visibility: f.visibility }));
        onSaved();
      }); }}>
        <label className="field">Ngày<input type="date" required value={f.entry_date} max={todayVN()} onChange={(e) => setF({ ...f, entry_date: e.target.value })} /></label>
        <div className="chips">{MOODS.map(([k, l]) => <button type="button" key={k} className={`chip ${f.mood === k ? 'on' : ''}`} onClick={() => setF({ ...f, mood: f.mood === k ? '' : k })}>{l}</button>)}</div>
        <label className="field">Hôm nay thế nào?<textarea required autoFocus rows={6} maxLength={10000} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value })} /></label>
        <VisibilityField value={f.visibility} onChange={(v) => setF({ ...f, visibility: v })} />
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Lưu</button></div>
      </form>
    </Modal>
  );
}

function GrowthForm({ kid, onClose, onSaved }: { kid: Kid; onClose: () => void; onSaved: () => void }) {
  const perms = usePerms();
  const [f, setF] = useState({ measured_on: todayVN(), weight_kg: '', height_cm: '', head_cm: '', note: '' });
  const { busy, run } = useAction();
  const num = (s: string) => (s.trim() ? Number(s.replace(',', '.')) : null);
  return (
    <Modal title="Cân, đo" onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        if (num(f.weight_kg) === null && num(f.height_cm) === null && num(f.head_cm) === null) throw new Error('Nhập ít nhất một số đo.');
        await unwrap(baby().from('growth').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, person_id: kid.id,
          measured_on: f.measured_on, weight_kg: num(f.weight_kg), height_cm: num(f.height_cm), head_cm: num(f.head_cm), note: f.note.trim() || null }));
        onSaved();
      }); }}>
        <label className="field">Ngày đo<input type="date" required value={f.measured_on} max={todayVN()} onChange={(e) => setF({ ...f, measured_on: e.target.value })} /></label>
        <div className="form-grid">
          <label className="field">Cân nặng (kg)<input inputMode="decimal" value={f.weight_kg} onChange={(e) => setF({ ...f, weight_kg: e.target.value })} placeholder="9,4" /></label>
          <label className="field">Chiều cao (cm)<input inputMode="decimal" value={f.height_cm} onChange={(e) => setF({ ...f, height_cm: e.target.value })} placeholder="74,5" /></label>
          <label className="field">Vòng đầu (cm)<input inputMode="decimal" value={f.head_cm} onChange={(e) => setF({ ...f, head_cm: e.target.value })} /></label>
        </div>
        <label className="field">Ghi chú<input maxLength={500} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Đo ở trạm y tế" /></label>
        <p className="faint">Biểu đồ chỉ để gia đình theo dõi. Mọi đánh giá về phát triển của bé hãy hỏi bác sĩ nhi.</p>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Lưu</button></div>
      </form>
    </Modal>
  );
}

function GrowthView({ kid, onChanged }: { kid: Kid; onChanged: () => void }) {
  const g = useLoad(() => unwrap(baby().from('growth').select('*').eq('person_id', kid.id).order('measured_on')) as Promise<Growth[]>, [kid.id]);
  if (g.loading) return <Loading />;
  if (g.error) return <ErrorBox error={g.error} onRetry={g.reload} />;
  const rows = g.data!;
  if (!rows.length) return <div className="card"><Empty icon="📏">Chưa có số đo. Bấm “+ Cân, đo”.</Empty></div>;
  return (
    <div className="stack">
      <div className="grid grid-2">
        <div className="card"><h3>Cân nặng (kg)</h3><LineChart points={rows.filter((r) => r.weight_kg != null).map((r) => [r.measured_on, Number(r.weight_kg)])} unit="kg" /></div>
        <div className="card"><h3>Chiều cao (cm)</h3><LineChart points={rows.filter((r) => r.height_cm != null).map((r) => [r.measured_on, Number(r.height_cm)])} unit="cm" /></div>
      </div>
      <div className="card table-wrap"><table className="table">
        <thead><tr><th>Ngày</th><th>Tuổi</th><th>Cân nặng</th><th>Chiều cao</th><th>Vòng đầu</th><th>Ghi chú</th><th /></tr></thead>
        <tbody>{[...rows].reverse().map((r) => (
          <tr key={r.id}><td>{fmtDate(r.measured_on)}</td><td>{kid.birth_date ? ageLabel(kid.birth_date, r.measured_on) : ''}</td>
            <td>{r.weight_kg != null ? `${Number(r.weight_kg).toLocaleString('vi-VN')} kg` : ''}</td><td>{r.height_cm != null ? `${Number(r.height_cm).toLocaleString('vi-VN')} cm` : ''}</td>
            <td>{r.head_cm != null ? `${Number(r.head_cm).toLocaleString('vi-VN')} cm` : ''}</td><td>{r.note}</td>
            <td><TrashLink table="baby.growth" id={r.id} onDone={() => { g.reload(); onChanged(); }} /></td></tr>))}</tbody>
      </table></div>
      <p className="faint">Chỉ là số liệu gia đình tự ghi. Ứng dụng không so sánh chuẩn hay đánh giá — hãy hỏi bác sĩ nhi khi cần.</p>
    </div>
  );
}

export function LineChart({ points, unit }: { points: [string, number][]; unit: string }) {
  if (points.length === 0) return <p className="faint">Chưa có số liệu.</p>;
  const W = 520, H = 200, pl = 40, pb = 26, pt = 14;
  const xs = points.map(([d]) => new Date(d).getTime()), ys = points.map(([, v]) => v);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
  const pad = (y1 - y0) * 0.15 || 1;
  const X = (t: number) => pl + (x1 === x0 ? (W - pl - 10) / 2 : ((t - x0) / (x1 - x0)) * (W - pl - 10));
  const Y = (v: number) => pt + (1 - (v - (y0 - pad)) / ((y1 + pad) - (y0 - pad))) * (H - pt - pb);
  const d = points.map(([dd, v], i) => `${i ? 'L' : 'M'}${X(new Date(dd).getTime()).toFixed(1)},${Y(v).toFixed(1)}`).join(' ');
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="chart" role="img" aria-label={`Biểu đồ ${unit}`}>
      {[y0 - pad, (y0 + y1) / 2, y1 + pad].map((v) => <g key={v}><line x1={pl} x2={W - 6} y1={Y(v)} y2={Y(v)} stroke="var(--line)" />
        <text x={pl - 6} y={Y(v) + 4} fontSize="11" textAnchor="end" fill="var(--ink-3)">{v.toLocaleString('vi-VN', { maximumFractionDigits: 1 })}</text></g>)}
      <path d={d} fill="none" stroke="var(--brown)" strokeWidth="2.5" />
      {points.map(([dd, v]) => <circle key={dd} cx={X(new Date(dd).getTime())} cy={Y(v)} r="4" fill="var(--brown)"><title>{fmtDate(dd)}: {v.toLocaleString('vi-VN')} {unit}</title></circle>)}
      <text x={pl} y={H - 6} fontSize="11" fill="var(--ink-3)">{fmtDate(points[0][0])}</text>
      <text x={W - 6} y={H - 6} fontSize="11" textAnchor="end" fill="var(--ink-3)">{fmtDate(points[points.length - 1][0])}</text>
    </svg>
  );
}
