// MODULE 01 — Danh sách hồ sơ + biểu mẫu thêm/sửa hồ sơ.
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { ageLabel, fold } from '../lib/format';
import { fileUrl } from '../lib/files';
import { Link, currentSearch, replaceUrl, useRouter } from '../lib/router';
import { people } from '../lib/supabase';
import type { Person, Visibility } from '../lib/types';
import { Avatar, Badge, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, VIS_LABEL } from '../ui/kit';

export const SIDE_LABEL: Record<string, string> = { nha_minh: 'Nhà mình', noi: 'Bên nội', ngoai: 'Bên ngoại', khac: 'Khác' };
export const GENDER_LABEL: Record<string, string> = { nam: 'Nam', nu: 'Nữ', khac: 'Khác' };

export function useAvatarUrl(fileId: string | null) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => { let a = true; if (fileId) fileUrl(fileId).then((u) => a && setUrl(u)); else setUrl(null); return () => { a = false; }; }, [fileId]);
  return url;
}

function PersonRow({ p }: { p: Person }) {
  const url = useAvatarUrl(p.avatar_file_id);
  return (
    <li>
      <Avatar name={p.full_name} url={url} />
      <div className="grow">
        <Link to={`/thanh-vien/${p.id}`} className="title">{p.nickname ? `${p.nickname} · ` : ''}{p.full_name}</Link>
        <div className="faint">
          {[p.relation_label, p.side ? SIDE_LABEL[p.side] : null, p.is_deceased ? 'Đã mất' : ageLabel(p.birth_date)].filter(Boolean).join(' · ')}
        </div>
      </div>
      {p.visibility !== 'family' && <Badge>{VIS_LABEL[p.visibility]}</Badge>}
      {p.is_protected && <Badge tone="green">Bảo vệ</Badge>}
    </li>
  );
}

export function PeoplePage() {
  const perms = usePerms();
  const { navigate } = useRouter();
  const [q, setQ] = useState('');
  const [side, setSide] = useState('');
  const [adding, setAdding] = useState(() => new URLSearchParams(currentSearch()).get('them') === '1');
  const list = useLoad(async () => (await unwrap(people().from('persons').select('*').order('sort_order').order('full_name'))) as Person[], []);
  const shown = useMemo(() => (list.data ?? []).filter((p) =>
    (!side || p.side === side) && (!q || fold(`${p.full_name} ${p.nickname ?? ''} ${p.relation_label ?? ''}`).includes(fold(q)))), [list.data, q, side]);

  return (
    <div>
      <PageHead title="Hồ sơ thành viên" sub="Mỗi người trong gia đình — cả ông bà hai bên nội ngoại.">
        {perms.canCreate && <button className="btn" onClick={() => setAdding(true)}>+ Thêm hồ sơ</button>}
      </PageHead>
      <div className="card">
        <div className="row" style={{ marginBottom: 8 }}>
          <input placeholder="Tìm theo tên, tên gọi, quan hệ…" value={q} onChange={(e) => setQ(e.target.value)} style={{ flex: 2, minWidth: 200 }} />
          <select value={side} onChange={(e) => setSide(e.target.value)} style={{ flex: 1, minWidth: 140 }} aria-label="Lọc theo bên">
            <option value="">Tất cả</option>
            {Object.entries(SIDE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </div>
        {list.loading ? <Loading /> : list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> :
          shown.length === 0 ? <Empty icon="👨‍👩‍👧">{(list.data ?? []).length === 0 ? 'Chưa có hồ sơ nào. Bắt đầu bằng hồ sơ của chính bạn.' : 'Không tìm thấy hồ sơ phù hợp.'}</Empty> :
            <ul className="list">{shown.map((p) => <PersonRow key={p.id} p={p} />)}</ul>}
      </div>
      {adding && <PersonForm onClose={() => { setAdding(false); replaceUrl('/thanh-vien'); }}
        onSaved={(id) => { setAdding(false); navigate(`/thanh-vien/${id}`); }} />}
    </div>
  );
}

type PersonInput = Pick<Person, 'full_name' | 'nickname' | 'birth_date' | 'birth_date_lunar' | 'gender' | 'hometown' |
  'relation_label' | 'side' | 'is_deceased' | 'death_date' | 'visibility' | 'user_id'>;

const blank: PersonInput = { full_name: '', nickname: null, birth_date: null, birth_date_lunar: false, gender: null, hometown: null,
  relation_label: null, side: 'nha_minh', is_deceased: false, death_date: null, visibility: 'family', user_id: null };

export function PersonForm({ person, onClose, onSaved }: { person?: Person; onClose: () => void; onSaved: (id: string) => void }) {
  const perms = usePerms();
  const [f, setF] = useState<PersonInput>(() => person
    ? (Object.fromEntries(Object.keys(blank).map((k) => [k, person[k as keyof PersonInput]])) as unknown as PersonInput)
    : blank);
  const [isMe, setIsMe] = useState(false);
  const { busy, run } = useAction();
  const set = <K extends keyof PersonInput>(k: K, v: PersonInput[K]) => setF((x) => ({ ...x, [k]: v }));
  const nul = (s: string) => (s.trim() === '' ? null : s.trim());

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void run(async () => {
      const row = { ...f, full_name: f.full_name.trim(), user_id: person ? f.user_id : isMe ? perms.userId : null,
        death_date: f.is_deceased ? f.death_date : null };
      if (person) {
        await unwrap(people().from('persons').update(row).eq('id', person.id));
        onSaved(person.id);
      } else {
        const created = await unwrap(people().from('persons').insert({ ...row, family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId })
          .select('id').single()) as { id: string };
        onSaved(created.id);
      }
    }, person ? 'Đã lưu hồ sơ' : 'Đã thêm hồ sơ');
  };

  return (
    <Modal title={person ? 'Sửa hồ sơ' : 'Thêm hồ sơ'} onClose={onClose}>
      <form onSubmit={submit}>
        <div className="form-grid">
          <label className="field">Họ và tên *<input required maxLength={120} value={f.full_name} onChange={(e) => set('full_name', e.target.value)} /></label>
          <label className="field">Tên thường gọi<input maxLength={60} value={f.nickname ?? ''} onChange={(e) => set('nickname', nul(e.target.value))} /></label>
          <label className="field">Quan hệ với gia đình<span className="hint">Bố, Mẹ, Con gái, Bà ngoại…</span>
            <input maxLength={60} value={f.relation_label ?? ''} onChange={(e) => set('relation_label', nul(e.target.value))} /></label>
          <label className="field">Thuộc bên
            <select value={f.side ?? ''} onChange={(e) => set('side', (e.target.value || null) as PersonInput['side'])}>
              {Object.entries(SIDE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className="field">Ngày sinh<input type="date" value={f.birth_date ?? ''} max={new Date().toISOString().slice(0, 10)}
            onChange={(e) => set('birth_date', e.target.value || null)} /></label>
          <label className="field">Giới tính<span className="hint">Không bắt buộc</span>
            <select value={f.gender ?? ''} onChange={(e) => set('gender', (e.target.value || null) as PersonInput['gender'])}>
              <option value="">Không khai báo</option>
              {Object.entries(GENDER_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
            </select></label>
          <label className="field">Quê quán<input maxLength={200} value={f.hometown ?? ''} onChange={(e) => set('hometown', nul(e.target.value))} /></label>
          <label className="field">Ai được xem hồ sơ này
            <select value={f.visibility} onChange={(e) => set('visibility', e.target.value as Visibility)}>
              <option value="family">Cả nhà</option><option value="admins">Chỉ quản trị viên</option><option value="private">Riêng tư (chỉ tôi)</option>
            </select></label>
        </div>
        <div className="stack" style={{ marginTop: 12 }}>
          {f.birth_date && <label className="check"><input type="checkbox" checked={f.birth_date_lunar} onChange={(e) => set('birth_date_lunar', e.target.checked)} />
            Gia đình mừng sinh nhật theo âm lịch</label>}
          <label className="check"><input type="checkbox" checked={f.is_deceased} onChange={(e) => set('is_deceased', e.target.checked)} /> Người đã mất</label>
          {f.is_deceased && <label className="field">Ngày mất (dương lịch)<input type="date" value={f.death_date ?? ''} onChange={(e) => set('death_date', e.target.value || null)} /></label>}
          {!person && <label className="check"><input type="checkbox" checked={isMe} onChange={(e) => setIsMe(e.target.checked)} /> Đây là hồ sơ của chính tôi</label>}
        </div>
        <div className="form-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button>
          <button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button>
        </div>
      </form>
    </Modal>
  );
}
