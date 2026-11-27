// MODULE 04 — Album và kỷ niệm: ảnh & video giữ bản gốc, xem nhanh bằng bản thu nhỏ, gắn tên người, ngày này năm xưa.
import { currentSearch } from '../lib/router';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fileUrl, fileUrls } from '../lib/files';
import { fmtDate, fmtDateTime } from '../lib/format';
import { uploadMedia } from '../lib/media';
import { album, core, people } from '../lib/supabase';
import { Badge, Confirm, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, VIS_LABEL, useAction, useLoad, useToast } from '../ui/kit';

export interface AlbumItem {
  id: string; family_id: string; owner_id: string; visibility: string; album_id: string | null; media_type: 'photo' | 'video';
  file_id: string; preview_file_id: string | null; thumb_file_id: string | null; taken_at: string | null; caption: string | null;
  place: string | null; is_favorite: boolean; duration_seconds: number | null; created_at: string;
}
interface AlbumRow { album_id: string; title: string; event_date: string | null; visibility: string; owner_id: string; item_count: number;
  cover_thumb: string | null; first_at: string | null; last_at: string | null; is_protected: boolean }
interface PersonLite { id: string; full_name: string; nickname: string | null }

const PAGE = 120;

/** Lưới ảnh thu nhỏ (ký đường dẫn theo lô). */
export function useThumbs(ids: (string | null | undefined)[]) {
  const [urls, setUrls] = useState<Record<string, string>>({});
  const key = ids.filter(Boolean).join(',');
  useEffect(() => { let alive = true; fileUrls(ids).then((u) => alive && setUrls(u), () => {}); return () => { alive = false; }; }, [key]);  // eslint-disable-line react-hooks/exhaustive-deps
  return urls;
}

export function Tile({ item, url, onOpen }: { item: { id: string; media_type: string; caption: string | null; duration_seconds?: number | null; is_favorite?: boolean }; url?: string; onOpen: () => void }) {
  return (
    <button className="tile" onClick={onOpen} aria-label={item.caption || (item.media_type === 'video' ? 'Video' : 'Ảnh')}>
      {url ? <img src={url} alt="" loading="lazy" /> : <span className="tile-ph">{item.media_type === 'video' ? '🎬' : '🖼️'}</span>}
      {item.media_type === 'video' && <span className="tile-badge">▶ {item.duration_seconds ? fmtDuration(item.duration_seconds) : ''}</span>}
      {item.is_favorite && <span className="tile-fav">♥</span>}
    </button>
  );
}

export const fmtDuration = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

function monthKey(s: string | null) {
  if (!s) return 'Chưa rõ ngày';
  const d = new Date(new Date(s).toLocaleString('en-US', { timeZone: 'Asia/Ho_Chi_Minh' }));
  return `Tháng ${d.getMonth() + 1}/${d.getFullYear()}`;
}

export function AlbumPage() {
  const perms = usePerms();
  const [tab, setTab] = useState<'all' | 'albums' | 'fav'>('all');
  const [albumId, setAlbumId] = useState<string | null>(new URLSearchParams(currentSearch()).get('album'));
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<string | null>(new URLSearchParams(currentSearch()).get('anh'));
  const [upload, setUpload] = useState(false);
  const [newAlbum, setNewAlbum] = useState(false);
  const data = useLoad(async () => {
    let q = album().from('items').select('*').order('taken_at', { ascending: false, nullsFirst: false }).range(0, limit - 1);
    if (albumId) q = q.eq('album_id', albumId);
    if (tab === 'fav') q = q.eq('is_favorite', true);
    const [items, albums, onThisDay, persons] = await Promise.all([
      unwrap(q) as Promise<AlbumItem[]>,
      unwrap(album().rpc('album_summary', { p_family: perms.familyId })) as Promise<AlbumRow[]>,
      unwrap(album().rpc('on_this_day', { p_family: perms.familyId })) as Promise<{ item_id: string; years_ago: number; thumb_file_id: string | null; caption: string | null; media_type: string }[]>,
      unwrap(people().from('persons').select('id, full_name, nickname').order('sort_order')) as Promise<PersonLite[]>,
    ]);
    return { items, albums, onThisDay, persons };
  }, [albumId, tab, limit, perms.familyId]);
  const items = data.data?.items ?? [];
  const thumbs = useThumbs([...items.map((i) => i.thumb_file_id), ...(data.data?.albums ?? []).map((a) => a.cover_thumb), ...(data.data?.onThisDay ?? []).map((o) => o.thumb_file_id)]);
  const groups = useMemo(() => {
    const g: [string, AlbumItem[]][] = [];
    for (const it of items) { const k = monthKey(it.taken_at); if (g.length && g[g.length - 1][0] === k) g[g.length - 1][1].push(it); else g.push([k, [it]]); }
    return g;
  }, [items]);
  if (!perms.can('album')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem album.</Empty>;
  if (data.loading && !data.data) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { albums, onThisDay, persons } = data.data!;
  const current = albums.find((a) => a.album_id === albumId);
  const canAdd = perms.can('album', 'create');
  return (
    <div>
      <PageHead title={current ? current.title : 'Album & kỷ niệm'} sub={current ? `${current.item_count} ảnh/video${current.event_date ? ' · ' + fmtDate(current.event_date) : ''}` : 'Ảnh và video của cả nhà. Luôn giữ bản gốc — xem bằng bản thu nhỏ cho nhanh.'}>
        {current && <button className="btn secondary" onClick={() => setAlbumId(null)}>← Tất cả</button>}
        {canAdd && <button className="btn secondary" onClick={() => setNewAlbum(true)}>+ Album mới</button>}
        {canAdd && <button className="btn" onClick={() => setUpload(true)}>⬆ Thêm ảnh, video</button>}
      </PageHead>
      {!current && onThisDay.length > 0 && (
        <div className="card memory-card">
          <div className="card-head"><h2>📅 Ngày này năm xưa</h2></div>
          <div className="strip">{onThisDay.map((o) => (
            <button key={o.item_id} className="strip-item" onClick={() => setOpen(o.item_id)}>
              {thumbs[o.thumb_file_id ?? ''] ? <img src={thumbs[o.thumb_file_id!]} alt="" /> : <span className="tile-ph">{o.media_type === 'video' ? '🎬' : '🖼️'}</span>}
              <span>{o.years_ago} năm trước</span>
            </button>))}</div>
        </div>
      )}
      {!current && (
        <div className="tabs" role="tablist">
          {([['all', 'Tất cả'], ['albums', `Album (${albums.length})`], ['fav', 'Yêu thích']] as const).map(([k, l]) =>
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => { setTab(k); setLimit(PAGE); }}>{l}</button>)}
        </div>
      )}
      {tab === 'albums' && !current ? (
        albums.length === 0 ? <div className="card"><Empty icon="📚">Chưa có album. Tạo album cho từng dịp: thôi nôi, Tết, du lịch…</Empty></div> : (
          <div className="album-grid">{albums.map((a) => (
            <button key={a.album_id} className="album-card" onClick={() => { setAlbumId(a.album_id); setTab('all'); }}>
              <div className="album-cover">{a.cover_thumb && thumbs[a.cover_thumb] ? <img src={thumbs[a.cover_thumb]} alt="" /> : <span>📚</span>}</div>
              <b>{a.title}</b>
              <span className="faint">{a.item_count} mục{a.event_date ? ' · ' + fmtDate(a.event_date) : ''}{a.visibility !== 'family' ? ' · ' + VIS_LABEL[a.visibility] : ''}</span>
            </button>))}</div>)
      ) : items.length === 0 ? (
        <div className="card"><Empty icon="🖼️">{tab === 'fav' ? 'Chưa có ảnh yêu thích. Bấm ♡ khi xem ảnh.' : canAdd ? 'Chưa có ảnh nào. Bấm “Thêm ảnh, video”.' : 'Chưa có ảnh nào được chia sẻ cho bạn.'}</Empty></div>
      ) : (
        <>
          {groups.map(([k, list]) => (
            <section key={k}>
              <div className="list-date">{k}</div>
              <div className="photo-grid">{list.map((it) => <Tile key={it.id} item={it} url={thumbs[it.thumb_file_id ?? '']} onOpen={() => setOpen(it.id)} />)}</div>
            </section>
          ))}
          {items.length >= limit && <div className="center"><button className="btn secondary" onClick={() => setLimit(limit + PAGE)}>Xem thêm</button></div>}
        </>
      )}
      {current && perms.userId === current.owner_id && !current.is_protected && (
        <AlbumDelete id={current.album_id} title={current.title} onDone={() => { setAlbumId(null); data.reload(); }} />
      )}
      {upload && <UploadDialog albums={albums} defaultAlbum={albumId} onClose={() => setUpload(false)} onDone={() => { setUpload(false); data.reload(); }} />}
      {newAlbum && <AlbumForm onClose={() => setNewAlbum(false)} onSaved={(id) => { setNewAlbum(false); setAlbumId(id); setTab('all'); data.reload(); }} />}
      {open && <Viewer id={open} albums={albums} persons={persons} order={items.map((i) => i.id)} onNavigate={setOpen} onClose={() => setOpen(null)} onChanged={data.reload} />}
    </div>
  );
}

function AlbumDelete({ id, title, onDone }: { id: string; title: string; onDone: () => void }) {
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  return (
    <div className="center" style={{ marginTop: 24 }}>
      <button className="btn ghost danger-text" onClick={() => setAsk(true)}>Xóa album này</button>
      {ask && <Confirm title="Xóa album?" danger confirmText="Chuyển vào thùng rác" onClose={() => setAsk(false)}
        onConfirm={async () => { try { await unwrap(core().rpc('trash_rows', { p_table: 'album.albums', p_ids: [id] })); toast.ok('Đã chuyển vào thùng rác, khôi phục được trong 90 ngày'); onDone(); } catch (e) { toast.error(e); } }}>
        Album “{title}” và các ảnh trong album sẽ vào thùng rác. Khôi phục album thì ảnh trở lại cùng lúc.
      </Confirm>}
    </div>
  );
}

function AlbumForm({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const perms = usePerms();
  const [f, setF] = useState({ title: '', event_date: '', place: '', description: '', visibility: 'family' });
  const { busy, run } = useAction();
  return (
    <Modal title="Album mới" onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const r = await unwrap(album().from('albums').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId,
          title: f.title.trim(), event_date: f.event_date || null, place: f.place.trim() || null, description: f.description.trim() || null, visibility: f.visibility }).select('id').single()) as { id: string };
        onSaved(r.id);
      }); }}>
        <label className="field">Tên album<input required autoFocus maxLength={120} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder="Thôi nôi Bin" /></label>
        <div className="form-grid">
          <label className="field">Ngày<input type="date" value={f.event_date} onChange={(e) => setF({ ...f, event_date: e.target.value })} /></label>
          <label className="field">Nơi<input maxLength={200} value={f.place} onChange={(e) => setF({ ...f, place: e.target.value })} /></label>
        </div>
        <label className="field">Ghi chú<textarea maxLength={2000} rows={3} value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></label>
        <VisibilityField value={f.visibility} onChange={(v) => setF({ ...f, visibility: v })} />
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Tạo album</button></div>
      </form>
    </Modal>
  );
}

export function VisibilityField({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="field">Ai được xem
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        <option value="family">Cả nhà (người có quyền)</option><option value="admins">Chỉ quản trị viên</option><option value="private">Chỉ mình tôi</option>
      </select>
    </label>
  );
}

function UploadDialog({ albums, defaultAlbum, onClose, onDone }: { albums: AlbumRow[]; defaultAlbum: string | null; onClose: () => void; onDone: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [files, setFiles] = useState<File[]>([]);
  const [albumId, setAlbumId] = useState(defaultAlbum ?? '');
  const [vis, setVis] = useState('family');
  const [progress, setProgress] = useState<{ done: number; failed: string[] } | null>(null);
  const start = async () => {
    const failed: string[] = [];
    setProgress({ done: 0, failed });
    for (let i = 0; i < files.length; i++) {
      try {
        const m = await uploadMedia(perms.familyId, files[i], vis);
        await unwrap(album().from('items').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, visibility: vis,
          album_id: albumId || null, ...m }));
      } catch (e) { failed.push(`${files[i].name}: ${e instanceof Error ? e.message : String((e as { message?: string }).message ?? e)}`); }
      setProgress({ done: i + 1, failed: [...failed] });
    }
    if (failed.length === 0) { toast.ok(`Đã thêm ${files.length} ảnh/video`); onDone(); }
  };
  const total = files.reduce((s, f) => s + f.size, 0);
  return (
    <Modal title="Thêm ảnh, video" onClose={progress && progress.done < files.length ? () => {} : onClose}>
      <div className="stack">
        {!progress ? (
          <>
            <label className="field">Chọn ảnh / video (chọn nhiều được)
              <input type="file" multiple accept="image/*,video/mp4,video/quicktime,video/webm" onChange={(e) => setFiles([...(e.target.files ?? [])])} />
              <span className="hint">Giữ nguyên bản gốc. Mỗi tệp tối đa 50 MB (giới hạn gói miễn phí) — video dài nên cắt ngắn hoặc giảm độ phân giải trước.</span>
            </label>
            {files.length > 0 && <p className="faint">{files.length} tệp · {(total / 1048576).toFixed(1)} MB{files.some((f) => f.size > 50 * 1048576) ? ' · ⚠ có tệp lớn hơn 50 MB sẽ bị bỏ qua' : ''}</p>}
            <label className="field">Đưa vào album
              <select value={albumId} onChange={(e) => setAlbumId(e.target.value)}>
                <option value="">— Không thuộc album nào —</option>{albums.map((a) => <option key={a.album_id} value={a.album_id}>{a.title}</option>)}
              </select>
            </label>
            <VisibilityField value={vis} onChange={setVis} />
            <div className="form-actions"><button className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={!files.length} onClick={() => void start()}>Tải lên {files.length || ''}</button></div>
          </>
        ) : (
          <>
            <div className="bar"><div style={{ width: `${(progress.done / files.length) * 100}%` }} /></div>
            <p>{progress.done < files.length ? <><Spinner /> Đang tải {progress.done + 1}/{files.length}… đừng đóng trang.</> : `Xong ${files.length - progress.failed.length}/${files.length}.`}</p>
            {progress.failed.length > 0 && <div className="alert error"><b>Không tải được:</b><ul>{progress.failed.map((f) => <li key={f}>{f}</li>)}</ul></div>}
            {progress.done === files.length && <div className="form-actions"><button className="btn" onClick={onDone}>Đóng</button></div>}
          </>
        )}
      </div>
    </Modal>
  );
}

function Viewer({ id, albums, persons, order, onNavigate, onClose, onChanged }: { id: string; albums: AlbumRow[]; persons: PersonLite[]; order: string[];
  onNavigate: (id: string) => void; onClose: () => void; onChanged: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [src, setSrc] = useState<string | null>(null);
  const [del, setDel] = useState(false);
  const it = useLoad(async () => {
    const [item, tags] = await Promise.all([
      unwrap(album().from('items').select('*').eq('id', id).single()) as Promise<AlbumItem>,
      unwrap(album().from('item_people').select('person_id').eq('item_id', id)) as Promise<{ person_id: string }[]>,
    ]);
    return { item, tags: tags.map((t) => t.person_id) };
  }, [id]);
  const item = it.data?.item;
  useEffect(() => {
    setSrc(null);
    if (!item) return;
    const target = item.media_type === 'video' ? item.file_id : item.preview_file_id ?? item.file_id;
    void fileUrl(target).then(setSrc);
  }, [item]);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { const i = order.indexOf(id); if (e.key === 'ArrowRight' && i >= 0 && i < order.length - 1) onNavigate(order[i + 1]); if (e.key === 'ArrowLeft' && i > 0) onNavigate(order[i - 1]); };
    window.addEventListener('keydown', k); return () => window.removeEventListener('keydown', k);
  }, [id, order, onNavigate]);
  const editable = !!item && (item.owner_id === perms.userId || (item.visibility === 'family' && perms.can('album', 'edit')) || (item.visibility === 'admins' && perms.isAdmin));
  const save = async (patch: Partial<AlbumItem>) => { try { await unwrap(album().from('items').update(patch).eq('id', id)); it.reload(); onChanged(); } catch (e) { toast.error(e); } };
  const idx = order.indexOf(id);
  return (
    <Modal title={item ? (item.caption || (item.media_type === 'video' ? 'Video' : 'Ảnh')) : 'Đang tải'} onClose={onClose}>
      {it.loading && !item ? <Loading /> : it.error ? <ErrorBox error={it.error} /> : item && (
        <div className="stack">
          <div className="viewer">
            {idx > 0 && <button className="viewer-nav left" aria-label="Ảnh trước" onClick={() => onNavigate(order[idx - 1])}>‹</button>}
            {!src ? <Spinner /> : item.media_type === 'video' ? <video src={src} controls playsInline preload="metadata" /> : <img src={src} alt={item.caption ?? ''} />}
            {idx >= 0 && idx < order.length - 1 && <button className="viewer-nav right" aria-label="Ảnh sau" onClick={() => onNavigate(order[idx + 1])}>›</button>}
          </div>
          <div className="row">
            <span className="faint">{item.taken_at ? fmtDateTime(item.taken_at) : 'Chưa rõ ngày chụp'}{item.place ? ' · ' + item.place : ''}</span>
            {item.visibility !== 'family' && <Badge>{VIS_LABEL[item.visibility]}</Badge>}
            <span className="spacer" />
            {editable && <button className="btn ghost small" onClick={() => void save({ is_favorite: !item.is_favorite })}>{item.is_favorite ? '♥ Bỏ thích' : '♡ Yêu thích'}</button>}
            {perms.can('album', 'download') || item.owner_id === perms.userId ? (
              <button className="btn secondary small" onClick={async () => { const u = await fileUrl(item.file_id, true); if (u) location.href = u; else toast.error(new Error('Không lấy được bản gốc')); }}>⬇ Tải bản gốc</button>
            ) : null}
          </div>
          {editable ? <ItemEditor key={item.id} item={item} albums={albums} persons={persons} tags={it.data!.tags} onSave={save}
            onTags={async (ids) => { try { await unwrap(album().rpc('set_people', { p_item: id, p_people: ids })); it.reload(); } catch (e) { toast.error(e); } }} />
            : <>{item.caption && <p>{item.caption}</p>}{it.data!.tags.length > 0 && <p className="faint">Trong ảnh: {it.data!.tags.map((t) => persons.find((p) => p.id === t)?.nickname || persons.find((p) => p.id === t)?.full_name).filter(Boolean).join(', ')}</p>}</>}
          {editable && <div className="form-actions"><button className="btn ghost danger-text" onClick={() => setDel(true)}>Xóa</button></div>}
          {del && <Confirm title="Xóa ảnh/video?" danger confirmText="Chuyển vào thùng rác" onClose={() => setDel(false)}
            onConfirm={async () => { try { await unwrap(core().rpc('trash_rows', { p_table: 'album.items', p_ids: [id] })); toast.ok('Đã chuyển vào thùng rác'); onChanged(); onClose(); } catch (e) { toast.error(e); } }}>
            Mục này vào thùng rác 90 ngày, khôi phục được. Bản gốc vẫn được giữ trong thời gian đó.
          </Confirm>}
        </div>
      )}
    </Modal>
  );
}

function ItemEditor({ item, albums, persons, tags, onSave, onTags }: { item: AlbumItem; albums: AlbumRow[]; persons: PersonLite[]; tags: string[];
  onSave: (p: Partial<AlbumItem>) => Promise<void>; onTags: (ids: string[]) => Promise<void> }) {
  const [caption, setCaption] = useState(item.caption ?? '');
  const [place, setPlace] = useState(item.place ?? '');
  const dirty = caption !== (item.caption ?? '') || place !== (item.place ?? '');
  return (
    <div className="stack">
      <div className="form-grid">
        <label className="field">Chú thích<input maxLength={1000} value={caption} onChange={(e) => setCaption(e.target.value)} placeholder="Bin bốc được cây bút" /></label>
        <label className="field">Nơi chụp<input maxLength={200} value={place} onChange={(e) => setPlace(e.target.value)} /></label>
      </div>
      <div className="row">
        <label className="field" style={{ flex: 1 }}>Album
          <select value={item.album_id ?? ''} onChange={(e) => void onSave({ album_id: e.target.value || null })}>
            <option value="">— Không thuộc album —</option>{albums.map((a) => <option key={a.album_id} value={a.album_id}>{a.title}</option>)}
          </select>
        </label>
        {dirty && <button className="btn small" onClick={() => void onSave({ caption: caption.trim() || null, place: place.trim() || null })}>Lưu</button>}
      </div>
      {persons.length > 0 && (
        <div className="field"><span>Ai có trong ảnh</span>
          <div className="chips">{persons.map((p) => {
            const on = tags.includes(p.id);
            return <button key={p.id} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on}
              onClick={() => void onTags(on ? tags.filter((t) => t !== p.id) : [...tags, p.id])}>{p.nickname || p.full_name}</button>;
          })}</div>
        </div>
      )}
    </div>
  );
}
