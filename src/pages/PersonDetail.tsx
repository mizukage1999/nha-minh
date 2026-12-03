// MODULE 01 — Chi tiết một hồ sơ: thông tin, thông tin cá nhân (riêng tư), quan hệ, ngày kỷ niệm, lịch sử.
import { useRef, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { ACCEPT_IMAGES, originalUrl, uploadAvatar } from '../lib/files';
import { ageParts, fmtDate, fmtDateTime, todayVN } from '../lib/format';
import { Link, useRouter } from '../lib/router';
import { core, people } from '../lib/supabase';
import type { CustomField, Person, PersonDetails, PersonEvent, Relationship, VersionRow, Visibility } from '../lib/types';
import { ShareButton } from '../ui/ShareDialog';
import { Avatar, Badge, Confirm, Empty, ErrorBox, Loading, Modal, Spinner, useAction, useLoad, useToast, VIS_LABEL , VisibilitySelect } from '../ui/kit';
import { GENDER_LABEL, PersonForm, SIDE_LABEL, useAvatarUrl } from './People';

const KIND_LABEL: Record<string, string> = { birthday: 'Sinh nhật', death_anniversary: 'Ngày giỗ', wedding: 'Ngày cưới', anniversary: 'Kỷ niệm', other: 'Khác' };
const REL_LABEL: Record<string, string> = { parent: 'là cha/mẹ của', spouse: 'là vợ/chồng của', sibling: 'là anh/chị/em của', other: 'có quan hệ với' };

export function PersonDetailPage({ id }: { id: string }) {
  const perms = usePerms();
  const { navigate } = useRouter();
  const toast = useToast();
  const [tab, setTab] = useState<'info' | 'rel' | 'events' | 'history'>('info');
  const [editing, setEditing] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const upload = useAction();
  const person = useLoad(async () => (await unwrap(people().from('persons').select('*').eq('id', id).maybeSingle())) as Person | null, [id]);
  const p = person.data;
  const avatar = useAvatarUrl(p?.avatar_file_id ?? null);

  if (person.loading) return <Loading />;
  if (person.error) return <ErrorBox error={person.error} onRetry={person.reload} />;
  if (!p) return <Empty icon="🔒">Không tìm thấy hồ sơ, hoặc bạn không có quyền xem. <Link to="/thanh-vien">Quay lại</Link></Empty>;

  const canEdit = p.owner_id === perms.userId || p.user_id === perms.userId || perms.isAdmin && p.visibility !== 'private'
    || (p.visibility === 'family' && perms.canCreate);
  const canManage = p.owner_id === perms.userId || perms.isAdmin;
  const age = p.birth_date ? ageParts(p.birth_date, p.is_deceased && p.death_date ? p.death_date : todayVN()) : null;

  return (
    <div>
      <div className="card">
        <div className="row" style={{ alignItems: 'flex-start' }}>
          <button className="btn ghost" style={{ padding: 0, borderRadius: '50%' }} disabled={!canEdit || upload.busy}
            onClick={() => fileInput.current?.click()} aria-label="Đổi ảnh đại diện" title={canEdit ? 'Đổi ảnh đại diện' : ''}>
            <Avatar name={p.full_name} url={avatar} size="lg" />
          </button>
          <input ref={fileInput} type="file" accept={ACCEPT_IMAGES} hidden onChange={(e) => {
            const file = e.target.files?.[0]; e.target.value = '';
            if (file) void upload.run(async () => {
              const fid = await uploadAvatar(perms.familyId, file, p.visibility);
              await unwrap(people().from('persons').update({ avatar_file_id: fid }).eq('id', p.id));
              person.reload();
            }, 'Đã cập nhật ảnh đại diện (bản gốc được giữ nguyên)');
          }} />
          <div className="grow">
            <h1 style={{ marginBottom: 2 }}>{p.full_name}</h1>
            <div className="muted">{[p.nickname && `“${p.nickname}”`, p.relation_label, p.side && SIDE_LABEL[p.side]].filter(Boolean).join(' · ')}</div>
            <div className="row" style={{ marginTop: 8 }}>
              {age && !p.is_deceased && <Badge>{age.years} tuổi · {age.totalMonths} tháng · {age.totalDays.toLocaleString('vi-VN')} ngày</Badge>}
              {p.is_deceased && <Badge>Đã mất{p.death_date ? ` ${fmtDate(p.death_date)}` : ''}{age ? ` · hưởng thọ ${age.years}` : ''}</Badge>}
              <Badge>{VIS_LABEL[p.visibility]}</Badge>
              {!p.is_deceased && <Link to={`/the-thong-tin?nguoi=${p.id}`} className="btn small">🪪 Thẻ thông tin</Link>}
              {p.is_protected && <Badge tone="green">Được bảo vệ</Badge>}
              {upload.busy && <Spinner />}
            </div>
          </div>
          <div className="row">
            {canEdit && <button className="btn secondary small" onClick={() => setEditing(true)}>Sửa</button>}
            {p.avatar_file_id && <button className="btn ghost small" onClick={async () => {
              const u = await originalUrl(p.avatar_file_id!); if (u) window.open(u, '_blank'); else toast.error('Không tải được ảnh gốc');
            }}>Tải ảnh gốc</button>}
            {canManage && <button className="btn ghost small" onClick={() => upload.run(async () => {
              await unwrap(people().rpc('set_protected', { p_person: p.id, p_on: !p.is_protected })); person.reload();
            }, p.is_protected ? 'Đã bỏ bảo vệ' : 'Đã bật bảo vệ lâu dài')}>{p.is_protected ? 'Bỏ bảo vệ' : 'Bảo vệ lâu dài'}</button>}
            {canManage && !p.is_protected && <button className="btn ghost small" onClick={() => setConfirmDelete(true)}>Xóa</button>}
          </div>
        </div>
      </div>

      <div className="tabs" style={{ marginTop: 14 }} role="tablist">
        {([['info', 'Thông tin'], ['rel', 'Quan hệ'], ['events', 'Ngày kỷ niệm'], ['history', 'Lịch sử chỉnh sửa']] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>
        ))}
      </div>
      {tab === 'info' && <InfoTab p={p} canEdit={canEdit} />}
      {tab === 'rel' && <RelationsTab p={p} canEdit={perms.canCreate} />}
      {tab === 'events' && <EventsTab p={p} canEdit={canEdit} />}
      {tab === 'history' && <HistoryTab p={p} canEdit={canEdit} onRestored={person.reload} />}

      {editing && <PersonForm person={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); person.reload(); }} />}
      {confirmDelete && (
        <Confirm title="Chuyển hồ sơ vào thùng rác?" danger confirmText="Chuyển vào thùng rác" onClose={() => setConfirmDelete(false)}
          onConfirm={async () => {
            try { await unwrap(people().rpc('trash', { p_table: 'persons', p_ids: [p.id] })); toast.ok('Đã chuyển vào thùng rác. Có thể khôi phục trong 90 ngày.'); navigate('/thanh-vien'); }
            catch (e) { toast.error(e); }
          }}>
          Hồ sơ <b>{p.full_name}</b> cùng các quan hệ, ngày kỷ niệm và thông tin cá nhân sẽ vào thùng rác. Bạn có thể khôi phục lại toàn bộ trong thời hạn lưu giữ.
        </Confirm>
      )}
    </div>
  );
}

// ---------- Thông tin ----------
function InfoTab({ p, canEdit }: { p: Person; canEdit: boolean }) {
  const perms = usePerms();
  const [editing, setEditing] = useState(false);
  const details = useLoad(async () => (await unwrap(people().from('person_details').select('*').eq('id', p.id).maybeSingle())) as PersonDetails | null, [p.id]);
  const fields = useLoad(async () => (await unwrap(people().from('custom_fields').select('*').eq('archived', false).order('sort_order'))) as CustomField[], []);
  const lunar = useLoad(async () => p.birth_date
    ? ((await unwrap(people().rpc('solar_to_lunar', { p_date: p.birth_date }))) as { lunar_day: number; lunar_month: number; lunar_year: number }[] | { lunar_day: number; lunar_month: number; lunar_year: number })
    : null, [p.birth_date]);
  const l = Array.isArray(lunar.data) ? lunar.data[0] : lunar.data;
  const d = details.data;

  return (
    <div className="grid grid-2">
      <section className="card">
        <h2>Thông tin chung</h2>
        <dl className="kv">
          <dt>Ngày sinh</dt><dd>{p.birth_date ? `${fmtDate(p.birth_date)}${l ? ` (âm lịch ${l.lunar_day}/${l.lunar_month}/${l.lunar_year})` : ''}` : '—'}</dd>
          <dt>Giới tính</dt><dd>{p.gender ? GENDER_LABEL[p.gender] : '—'}</dd>
          <dt>Quê quán</dt><dd>{p.hometown ?? '—'}</dd>
          <dt>Cập nhật</dt><dd>{fmtDateTime(p.updated_at)} · phiên bản {p.version}</dd>
        </dl>
        {(perms.isAdmin || p.user_id === perms.userId) && <AccountLink p={p} />}
      </section>
      <section className="card">
        <div className="card-head"><h2>Thông tin cá nhân</h2>
          <span className="row" style={{ gap: 4 }}>
            {d && (p.owner_id === perms.userId || p.user_id === perms.userId) && <ShareButton table="people.person_details" id={p.id} />}
            {canEdit && <button className="btn secondary small" onClick={() => setEditing(true)}>{d ? 'Sửa' : 'Thêm'}</button>}</span></div>
        {details.loading ? <Loading /> : details.error ? <ErrorBox error={details.error} /> : !d ? (
          <p className="faint">Chưa có thông tin, hoặc thông tin đang ở chế độ riêng tư.</p>
        ) : (
          <>
            <p className="faint">Ai được xem: <b>{VIS_LABEL[d.visibility]}</b></p>
            <dl className="kv">
              <dt>Giờ sinh</dt><dd>{d.birth_time?.slice(0, 5) ?? '—'}</dd>
              <dt>Nơi sinh</dt><dd>{d.birth_place ?? '—'}</dd>
              <dt>Điện thoại</dt><dd>{d.phone ? <a href={`tel:${d.phone}`}>{d.phone}</a> : '—'}</dd>
              <dt>Email</dt><dd>{d.email ?? '—'}</dd>
              <dt>Địa chỉ</dt><dd>{d.address ?? '—'}</dd>
              <dt>Nghề nghiệp</dt><dd>{d.occupation ?? '—'}</dd>
              <dt>Nơi làm việc</dt><dd>{d.workplace ?? '—'}</dd>
              <dt>Sở thích</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{d.hobbies ?? '—'}</dd>
              <dt>Ghi chú riêng</dt><dd style={{ whiteSpace: 'pre-wrap' }}>{d.notes ?? '—'}</dd>
              {(fields.data ?? []).map((f) => <FieldValue key={f.id} f={f} v={d.custom?.[f.field_key]} />)}
            </dl>
          </>
        )}
      </section>
      {editing && <DetailsForm p={p} d={d} fields={fields.data ?? []} familyId={perms.familyId}
        onClose={() => setEditing(false)} onSaved={() => { setEditing(false); details.reload(); }} />}
    </div>
  );
}

function FieldValue({ f, v }: { f: CustomField; v: unknown }) {
  return <><dt>{f.label}</dt><dd>{v === undefined || v === null || v === '' ? '—' : f.field_type === 'date' ? fmtDate(String(v)) : String(v)}</dd></>;
}

function DetailsForm({ p, d, fields, familyId, onClose, onSaved }: { p: Person; d: PersonDetails | null; fields: CustomField[]; familyId: string; onClose: () => void; onSaved: () => void }) {
  const init = { visibility: 'private' as Visibility, birth_time: '', birth_place: '', phone: '', email: '', address: '', occupation: '', workplace: '', hobbies: '', notes: '' };
  const [f, setF] = useState(() => d ? Object.fromEntries(Object.entries({ ...init, ...d }).map(([k, v]) => [k, v ?? ''])) as typeof init : init);
  const [custom, setCustom] = useState<Record<string, string | number | null>>(d?.custom ?? {});
  const { busy, run } = useAction();
  const set = (k: keyof typeof init, v: string) => setF((x) => ({ ...x, [k]: v }));
  const nul = (s: string) => (s.trim() === '' ? null : s.trim());
  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const cleanCustom = Object.fromEntries(Object.entries(custom).filter(([, v]) => v !== '' && v !== null));
      const row = { visibility: f.visibility, birth_time: nul(f.birth_time), birth_place: nul(f.birth_place), phone: nul(f.phone),
        email: nul(f.email), address: nul(f.address), occupation: nul(f.occupation), workplace: nul(f.workplace),
        hobbies: nul(f.hobbies), notes: nul(f.notes), custom: cleanCustom };
      if (d) await unwrap(people().from('person_details').update(row).eq('id', p.id));
      else await unwrap(people().from('person_details').insert({ ...row, id: p.id, family_id: familyId }));
      onSaved();
    }, 'Đã lưu thông tin cá nhân');
  };
  const text = (k: keyof typeof init, label: string, type = 'text', max = 200) => (
    <label className="field">{label}<input type={type} maxLength={max} value={f[k]} onChange={(e) => set(k, e.target.value)} /></label>);
  return (
    <Modal title={`Thông tin cá nhân · ${p.full_name}`} onClose={onClose}>
      <form onSubmit={submit}>
        <div style={{ marginBottom: 12 }}><VisibilitySelect label="Ai được xem phần này" value={f.visibility} onChange={(x) => set('visibility', x)}
          hint="Trẻ em chỉ xem được thông tin chi tiết của chính mình. Muốn cho riêng một người xem, dùng nút Chia sẻ riêng." /></div>
        <div className="form-grid">
          {text('birth_time', 'Giờ sinh', 'time')}{text('birth_place', 'Nơi sinh')}
          {text('phone', 'Số điện thoại', 'tel', 20)}{text('email', 'Email', 'email')}
          {text('occupation', 'Nghề nghiệp', 'text', 120)}{text('workplace', 'Nơi làm việc')}
        </div>
        <div className="stack" style={{ marginTop: 12 }}>
          {text('address', 'Địa chỉ', 'text', 300)}
          <label className="field">Sở thích<textarea maxLength={1000} value={f.hobbies} onChange={(e) => set('hobbies', e.target.value)} /></label>
          <label className="field">Ghi chú riêng<textarea maxLength={10000} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></label>
          {fields.map((cf) => (
            <label className="field" key={cf.id}>{cf.label}
              {cf.field_type === 'select' ? (
                <select value={String(custom[cf.field_key] ?? '')} onChange={(e) => setCustom((c) => ({ ...c, [cf.field_key]: e.target.value || null }))}>
                  <option value="">—</option>{cf.options.map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : cf.field_type === 'long_text' ? (
                <textarea value={String(custom[cf.field_key] ?? '')} onChange={(e) => setCustom((c) => ({ ...c, [cf.field_key]: e.target.value }))} />
              ) : (
                <input type={cf.field_type === 'number' ? 'number' : cf.field_type === 'date' ? 'date' : 'text'} value={String(custom[cf.field_key] ?? '')}
                  onChange={(e) => setCustom((c) => ({ ...c, [cf.field_key]: cf.field_type === 'number' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value }))} />
              )}
            </label>
          ))}
        </div>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button>
          <button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- Quan hệ ----------
function RelationsTab({ p, canEdit }: { p: Person; canEdit: boolean }) {
  const perms = usePerms();
  const [adding, setAdding] = useState(false);
  const data = useLoad(async () => {
    const [rels, persons] = await Promise.all([
      unwrap(people().from('relationships').select('*').or(`person_a.eq.${p.id},person_b.eq.${p.id}`)) as Promise<Relationship[]>,
      unwrap(people().from('persons').select('id, full_name, nickname').order('full_name')) as Promise<Pick<Person, 'id' | 'full_name' | 'nickname'>[]>,
    ]);
    return { rels, persons, name: Object.fromEntries(persons.map((x) => [x.id, x.nickname ?? x.full_name])) as Record<string, string> };
  }, [p.id]);
  const act = useAction();
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { rels, persons, name } = data.data!;
  return (
    <section className="card">
      <div className="card-head"><h2>Quan hệ gia đình</h2>{canEdit && <button className="btn small" onClick={() => setAdding(true)}>+ Thêm quan hệ</button>}</div>
      {rels.length === 0 ? <Empty icon="🔗">Chưa có quan hệ nào. Quan hệ dùng để dựng cây gia đình ở Giai đoạn 3.</Empty> : (
        <ul className="list">{rels.map((r) => (
          <li key={r.id}>
            <div className="grow">
              <Link to={`/thanh-vien/${r.person_a}`}>{name[r.person_a]}</Link> {REL_LABEL[r.kind]} <Link to={`/thanh-vien/${r.person_b}`}>{name[r.person_b]}</Link>
              {r.label && <span className="faint"> · {r.label}</span>}
            </div>
            {canEdit && <button className="btn ghost small" disabled={act.busy} onClick={() => act.run(async () => {
              await unwrap(people().rpc('trash', { p_table: 'relationships', p_ids: [r.id] })); data.reload();
            }, 'Đã chuyển quan hệ vào thùng rác')}>Xóa</button>}
          </li>
        ))}</ul>
      )}
      {adding && <RelationForm p={p} persons={persons.filter((x) => x.id !== p.id)} familyId={perms.familyId} userId={perms.userId}
        onClose={() => setAdding(false)} onSaved={() => { setAdding(false); data.reload(); }} />}
    </section>
  );
}

function RelationForm({ p, persons, familyId, userId, onClose, onSaved }: {
  p: Person; persons: Pick<Person, 'id' | 'full_name' | 'nickname'>[]; familyId: string; userId: string; onClose: () => void; onSaved: () => void }) {
  const [other, setOther] = useState(persons[0]?.id ?? '');
  const [kind, setKind] = useState<'parent_of' | 'child_of' | 'spouse' | 'sibling' | 'other'>('parent_of');
  const [label, setLabel] = useState('');
  const { busy, run } = useAction();
  return (
    <Modal title="Thêm quan hệ" onClose={onClose}>
      {persons.length === 0 ? <p>Cần có ít nhất 2 hồ sơ để tạo quan hệ.</p> : (
        <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(async () => {
          const [a, b, k] = kind === 'parent_of' ? [p.id, other, 'parent'] : kind === 'child_of' ? [other, p.id, 'parent'] : [p.id, other, kind];
          await unwrap(people().from('relationships').insert({ family_id: familyId, person_a: a, person_b: b, kind: k, label: label.trim() || null, created_by: userId }));
          onSaved();
        }, 'Đã thêm quan hệ'); }}>
          <label className="field">{p.nickname ?? p.full_name}
            <select value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option value="parent_of">là cha/mẹ của</option><option value="child_of">là con của</option>
              <option value="spouse">là vợ/chồng của</option><option value="sibling">là anh/chị/em của</option><option value="other">có quan hệ khác với</option>
            </select></label>
          <label className="field">Người kia
            <select value={other} onChange={(e) => setOther(e.target.value)}>
              {persons.map((x) => <option key={x.id} value={x.id}>{x.nickname ? `${x.nickname} (${x.full_name})` : x.full_name}</option>)}
            </select></label>
          <label className="field">Ghi chú quan hệ<span className="hint">Ví dụ: con dâu, cháu nội, cha nuôi</span>
            <input maxLength={60} value={label} onChange={(e) => setLabel(e.target.value)} /></label>
          <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button>
            <button className="btn" disabled={busy || !other}>{busy ? <Spinner /> : 'Lưu'}</button></div>
        </form>
      )}
    </Modal>
  );
}

// ---------- Ngày kỷ niệm ----------
function EventsTab({ p, canEdit }: { p: Person; canEdit: boolean }) {
  const perms = usePerms();
  const [form, setForm] = useState<PersonEvent | 'new' | null>(null);
  const list = useLoad(async () => (await unwrap(people().from('person_events').select('*').eq('person_id', p.id).order('kind'))) as PersonEvent[], [p.id]);
  const act = useAction();
  return (
    <section className="card">
      <div className="card-head"><h2>Ngày kỷ niệm</h2>{canEdit && <button className="btn small" onClick={() => setForm('new')}>+ Thêm ngày</button>}</div>
      <p className="faint">Sinh nhật được tạo tự động từ ngày sinh. Ngày giỗ thường tính theo âm lịch. Hệ thống nhắc trên trang Thông báo trước số ngày bạn chọn.</p>
      {list.loading ? <Loading /> : list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : (list.data ?? []).length === 0 ? (
        <Empty icon="📅">Chưa có ngày kỷ niệm nào.</Empty>
      ) : (
        <ul className="list">{list.data!.map((e) => (
          <li key={e.id}>
            <div className="grow">
              <div className="title">{e.title}</div>
              <div className="faint">{KIND_LABEL[e.kind]} · {e.is_lunar ? `${e.lunar_day}/${e.lunar_month} âm lịch` : fmtDate(e.solar_date).slice(0, 5) + ' hằng năm'}
                {e.origin_year ? ` · từ năm ${e.origin_year}` : ''} · nhắc trước {e.remind_days_before} ngày</div>
            </div>
            {e.auto_generated ? <Badge>Tự động</Badge> : canEdit && (
              <>
                <button className="btn ghost small" onClick={() => setForm(e)}>Sửa</button>
                <button className="btn ghost small" disabled={act.busy} onClick={() => act.run(async () => {
                  await unwrap(people().rpc('trash', { p_table: 'person_events', p_ids: [e.id] })); list.reload();
                }, 'Đã chuyển vào thùng rác')}>Xóa</button>
              </>
            )}
          </li>
        ))}</ul>
      )}
      {form && <EventForm p={p} ev={form === 'new' ? null : form} familyId={perms.familyId} userId={perms.userId}
        onClose={() => setForm(null)} onSaved={() => { setForm(null); list.reload(); }} />}
    </section>
  );
}

function EventForm({ p, ev, familyId, userId, onClose, onSaved }: { p: Person; ev: PersonEvent | null; familyId: string; userId: string; onClose: () => void; onSaved: () => void }) {
  const [kind, setKind] = useState<PersonEvent['kind']>(ev?.kind ?? (p.is_deceased ? 'death_anniversary' : 'anniversary'));
  const [title, setTitle] = useState(ev?.title ?? (p.is_deceased ? `Giỗ ${p.relation_label ?? p.full_name}` : ''));
  const [isLunar, setIsLunar] = useState(ev?.is_lunar ?? p.is_deceased);
  const [solar, setSolar] = useState(ev?.solar_date ?? '');
  const [ld, setLd] = useState(ev?.lunar_day ?? 1);
  const [lm, setLm] = useState(ev?.lunar_month ?? 1);
  const [year, setYear] = useState<string>(ev?.origin_year ? String(ev.origin_year) : '');
  const [remind, setRemind] = useState(ev?.remind_days_before ?? 3);
  const [note, setNote] = useState(ev?.note ?? '');
  const { busy, run } = useAction();
  return (
    <Modal title={ev ? 'Sửa ngày kỷ niệm' : 'Thêm ngày kỷ niệm'} onClose={onClose}>
      <form className="stack" onSubmit={(e) => { e.preventDefault(); void run(async () => {
        const row = { kind, title: title.trim(), is_lunar: isLunar, solar_date: isLunar ? null : solar || null,
          lunar_day: isLunar ? ld : null, lunar_month: isLunar ? lm : null, origin_year: year ? Number(year) : null,
          remind_days_before: remind, note: note.trim() || null };
        if (ev) await unwrap(people().from('person_events').update(row).eq('id', ev.id));
        else await unwrap(people().from('person_events').insert({ ...row, family_id: familyId, person_id: p.id, created_by: userId }));
        onSaved();
      }, 'Đã lưu'); }}>
        <div className="form-grid">
          <label className="field">Loại<select value={kind} onChange={(e) => setKind(e.target.value as PersonEvent['kind'])}>
            {Object.entries(KIND_LABEL).filter(([k]) => k !== 'birthday').map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
          <label className="field">Tên gọi<input required maxLength={120} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={isLunar} onChange={(e) => setIsLunar(e.target.checked)} /> Tính theo âm lịch</label>
        {isLunar ? (
          <div className="form-grid">
            <label className="field">Ngày (âm)<select value={ld} onChange={(e) => setLd(Number(e.target.value))}>
              {Array.from({ length: 30 }, (_, i) => <option key={i} value={i + 1}>{i + 1}</option>)}</select></label>
            <label className="field">Tháng (âm)<select value={lm} onChange={(e) => setLm(Number(e.target.value))}>
              {Array.from({ length: 12 }, (_, i) => <option key={i} value={i + 1}>Tháng {i + 1}{i === 0 ? ' (Giêng)' : i === 11 ? ' (Chạp)' : ''}</option>)}</select></label>
          </div>
        ) : (
          <label className="field">Ngày (dương lịch)<input type="date" required value={solar} onChange={(e) => setSolar(e.target.value)} /></label>
        )}
        <div className="form-grid">
          <label className="field">Năm bắt đầu<span className="hint">Để tính “lần thứ mấy”</span>
            <input type="number" min={1850} max={2200} value={year} onChange={(e) => setYear(e.target.value)} /></label>
          <label className="field">Nhắc trước (ngày)<input type="number" min={0} max={60} value={remind} onChange={(e) => setRemind(Number(e.target.value))} /></label>
        </div>
        {isLunar && ld === 30 && <p className="faint">Tháng âm nào chỉ có 29 ngày, hệ thống tự lấy ngày 29.</p>}
        <label className="field">Ghi chú<textarea maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} /></label>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button>
          <button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

// ---------- Lịch sử ----------
const FIELD_LABEL: Record<string, string> = {
  full_name: 'Họ tên', nickname: 'Tên gọi', birth_date: 'Ngày sinh', gender: 'Giới tính', hometown: 'Quê quán', relation_label: 'Quan hệ',
  side: 'Bên', visibility: 'Ai được xem', is_deceased: 'Đã mất', death_date: 'Ngày mất', avatar_file_id: 'Ảnh đại diện',
  birth_date_lunar: 'Sinh nhật âm lịch', is_protected: 'Bảo vệ',
};

function HistoryTab({ p, canEdit, onRestored }: { p: Person; canEdit: boolean; onRestored: () => void }) {
  const list = useLoad(async () => (await unwrap(core().from('record_versions').select('*').eq('record_id', p.id)
    .order('changed_at', { ascending: false }).limit(50))) as VersionRow[], [p.id, p.version]);
  const [restoring, setRestoring] = useState<VersionRow | null>(null);
  const toast = useToast();
  if (list.loading) return <Loading />;
  if (list.error) return <ErrorBox error={list.error} onRetry={list.reload} />;
  const rows = list.data ?? [];
  const current = p as unknown as Record<string, unknown>;
  return (
    <section className="card">
      <h2>Lịch sử chỉnh sửa</h2>
      <p className="faint">Lưu các phiên bản cũ trong 30 ngày. Thông tin cá nhân chỉ người có quyền xem mới thấy lịch sử.</p>
      {rows.length === 0 ? <Empty icon="🕘">Chưa có chỉnh sửa nào.</Empty> : (
        <ul className="list">{rows.map((v, i) => {
          const next = i === 0 ? current : rows[i - 1].snapshot;
          const changed = Object.keys(FIELD_LABEL).filter((k) => JSON.stringify(v.snapshot[k]) !== JSON.stringify(next[k]));
          return (
            <li key={v.id}>
              <div className="grow">
                <div className="title">{v.record_table === 'people.person_details' ? 'Thông tin cá nhân' : 'Hồ sơ'} · phiên bản {v.version}</div>
                <div className="faint">{fmtDateTime(v.changed_at)}{changed.length ? ` · đổi: ${changed.map((k) => FIELD_LABEL[k]).join(', ')}` : ''}</div>
              </div>
              {canEdit && <button className="btn ghost small" onClick={() => setRestoring(v)}>Khôi phục</button>}
            </li>
          );
        })}</ul>
      )}
      {restoring && (
        <Confirm title={`Khôi phục phiên bản ${restoring.version}?`} onClose={() => setRestoring(null)} confirmText="Khôi phục"
          onConfirm={async () => {
            try { await unwrap(core().rpc('restore_version', { p_version_id: restoring.id })); toast.ok('Đã khôi phục'); setRestoring(null); onRestored(); list.reload(); }
            catch (e) { toast.error(e); }
          }}>
          Nội dung hiện tại sẽ được lưu thành một phiên bản mới trước khi khôi phục, nên bạn luôn có thể quay lại.
        </Confirm>
      )}
    </section>
  );
}

/** Liên kết tài khoản đăng nhập với hồ sơ (quản trị viên, đăng nhập 2 lớp). Database chặn mọi đường khác (people.guard_user_link). */
function AccountLink({ p }: { p: Person }) {
  const perms = usePerms();
  const act = useAction();
  const [pick, setPick] = useState('');
  const [linked, setLinked] = useState<string | null>(p.user_id);
  const accounts = useLoad(async () => {
    const members = await unwrap(core().from('memberships').select('user_id, display_name, role_key')) as { user_id: string; display_name: string; role_key: string }[];
    const free = perms.isAdmin ? await unwrap(people().rpc('unlinked_accounts', { p_family: perms.familyId })) as { user_id: string; display_name: string; role_key: string }[] : [];
    return { members, free };
  }, [p.id, linked]);
  const name = (u: string | null) => accounts.data?.members.find((m) => m.user_id === u)?.display_name ?? 'một tài khoản';
  const save = (to: string | null) => act.run(async () => {
    await unwrap(people().from('persons').update({ user_id: to }).eq('id', p.id));
    setLinked(to); setPick('');
  }, to ? 'Đã liên kết tài khoản' : 'Đã gỡ liên kết');
  return (
    <div className="account-link">
      <h3>Tài khoản đăng nhập</h3>
      {linked ? (
        <div className="row"><span className="grow">Liên kết với <b>{linked === perms.userId ? 'bạn' : name(linked)}</b> — người này xem và sửa được hồ sơ của chính mình.</span>
          <button className="btn small secondary" disabled={act.busy} onClick={() => void save(null)}>Gỡ liên kết</button></div>
      ) : perms.isAdmin ? (
        <div className="row">
          <select value={pick} onChange={(e) => setPick(e.target.value)} aria-label="Chọn tài khoản để liên kết">
            <option value="">— Chọn tài khoản chưa có hồ sơ —</option>
            {accounts.data?.free.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name} · {m.role_key === 'child' ? 'Con' : m.role_key === 'adult' ? 'Người lớn' : m.role_key}</option>)}
          </select>
          <button className="btn small" disabled={!pick || act.busy} onClick={() => void save(pick)}>Liên kết</button>
        </div>
      ) : null}
      <p className="faint" style={{ fontSize: '.8rem', margin: '6px 0 0' }}>Ví dụ: tài khoản của con liên kết với hồ sơ của con — con xem được thông tin của chính mình, không xem được của người khác.</p>
    </div>
  );
}
