// Biểu mẫu & thao tác dùng chung cho các module Giai đoạn 4+: khai báo trường → có ngay form thêm/sửa đúng quyền.
import { useState, type FormEvent, type ReactNode } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fileUrl, uploadDocument } from '../lib/files';
import { parseMoney, vnd } from '../lib/money';
import { core, people, supabase } from '../lib/supabase';
import { ShareButton } from './ShareDialog';
import { Confirm, Modal, Spinner, useAction, useLoad, useToast, VisibilitySelect } from './kit';

export type FieldType = 'text' | 'textarea' | 'date' | 'datetime' | 'number' | 'money' | 'select' | 'person' | 'member' | 'check' | 'tags' | 'times' | 'files';
export interface Field {
  key: string; label: string; type?: FieldType; options?: [string, string][]; required?: boolean; max?: number;
  hint?: string; placeholder?: string; wide?: boolean; step?: string; min?: string;
}

export interface Refs { persons: { id: string; full_name: string; nickname: string | null }[]; members: { user_id: string; display_name: string }[] }
export function useRefs() {
  return useLoad(async () => {
    const [persons, members] = await Promise.all([
      unwrap(people().from('persons').select('id, full_name, nickname').order('sort_order')) as Promise<Refs['persons']>,
      unwrap(core().from('memberships').select('user_id, display_name').eq('status', 'active')) as Promise<Refs['members']>,
    ]);
    return { persons, members } as Refs;
  }, []);
}
export const personName = (refs: Refs | null | undefined, id: string | null | undefined) => {
  const p = refs?.persons.find((x) => x.id === id); return p ? p.nickname || p.full_name : '';
};
export const memberName = (refs: Refs | null | undefined, id: string | null | undefined) => refs?.members.find((m) => m.user_id === id)?.display_name ?? '';

const toLocalInput = (iso: string | null | undefined) => {
  if (!iso) return '';
  const d = new Date(iso); const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

/** Form thêm / sửa một dòng. Khi thêm, tự điền family_id, owner_id, created_by. Trả về id. */
export function RecordForm({ title, schema, table, fields, initial, defaults, fixed, withVisibility = true, defaultVisibility = 'family', refs, onClose, onSaved, transform, footer }: {
  title: string; schema: string; table: string; fields: Field[]; initial?: Record<string, unknown> | null;
  /** Giá trị điền sẵn vào form (không gửi lên nếu không có trường tương ứng). */ defaults?: Record<string, unknown>;
  /** Giá trị ẩn luôn gửi kèm khi thêm mới (vd item_id). */ fixed?: Record<string, unknown>;
  withVisibility?: boolean; defaultVisibility?: string; refs?: Refs | null; onClose: () => void; onSaved: (id: string) => void;
  transform?: (row: Record<string, unknown>) => Record<string, unknown>; footer?: ReactNode;
}) {
  const perms = usePerms();
  const start: Record<string, unknown> = { ...(defaults ?? {}), ...(initial ?? {}) };
  const [v, setV] = useState<Record<string, unknown>>(() => {
    const o: Record<string, unknown> = { visibility: start.visibility ?? defaultVisibility };
    for (const f of fields) {
      const x = start[f.key];
      o[f.key] = f.type === 'datetime' ? toLocalInput(x as string) : f.type === 'money' ? (x != null ? String(x) : '')
        : f.type === 'tags' || f.type === 'times' ? ((x as string[] | undefined) ?? []).join(', ') : f.type === 'check' ? !!x
        : f.type === 'files' ? (x ?? []) : (x ?? '');
    }
    return o;
  });
  const [uploading, setUploading] = useState(false);
  const { busy, run } = useAction();
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const row: Record<string, unknown> = {};
    for (const f of fields) {
      const x = v[f.key];
      row[f.key] = f.type === 'datetime' ? (x ? new Date(x as string).toISOString() : null)
        : f.type === 'money' ? (String(x).trim() ? parseMoney(String(x)) : null)
        : f.type === 'number' ? (String(x).trim() ? Number(String(x).replace(',', '.')) : null)
        : f.type === 'tags' ? String(x).split(',').map((s) => s.trim()).filter(Boolean)
        : f.type === 'times' ? String(x).split(/[,\s]+/).map((s) => s.trim()).filter(Boolean).map((s) => (/^\d{1,2}$/.test(s) ? `${s.padStart(2, '0')}:00` : s.replace(/^(\d):/, '0$1:')))
        : f.type === 'check' || f.type === 'files' ? x
        : typeof x === 'string' ? (x.trim() || null) : x;
      if (f.type === 'money' && String(x).trim() && row[f.key] === null) throw new Error(`${f.label}: không đọc được số tiền`);
    }
    if (withVisibility) row.visibility = v.visibility;
    const final = transform ? transform(row) : row;
    const q = supabase.schema(schema).from(table);
    if (initial?.id) {
      await unwrap(q.update(final).eq('id', initial.id as string));
      onSaved(initial.id as string);
    } else {
      const r = await unwrap(q.insert({ ...(fixed ?? {}), ...final, family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId }).select('id').single()) as { id: string };
      onSaved(r.id);
    }
  }); };
  const input = (f: Field) => {
    const val = v[f.key];
    switch (f.type) {
      case 'textarea': return <textarea rows={4} maxLength={f.max} required={f.required} value={val as string} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />;
      case 'date': return <input type="date" required={f.required} min={f.min} value={val as string} onChange={(e) => set(f.key, e.target.value)} />;
      case 'datetime': return <input type="datetime-local" required={f.required} value={val as string} onChange={(e) => set(f.key, e.target.value)} />;
      case 'number': return <input inputMode="decimal" required={f.required} value={val as string} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />;
      case 'money': return <><input inputMode="text" required={f.required} value={val as string} placeholder={f.placeholder ?? 'vd: 8tr9, 250k'} onChange={(e) => set(f.key, e.target.value)} />
        {String(val).trim() && <span className="money-preview">{parseMoney(String(val)) != null ? vnd(parseMoney(String(val))!) : 'Chưa đọc được'}</span>}</>;
      case 'select': return <select required={f.required} value={val as string} onChange={(e) => set(f.key, e.target.value)}>{!f.required && <option value="">—</option>}{f.options!.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
      case 'person': return <select required={f.required} value={val as string} onChange={(e) => set(f.key, e.target.value)}><option value="">{f.required ? 'Chọn người' : '—'}</option>{refs?.persons.map((p) => <option key={p.id} value={p.id}>{p.nickname || p.full_name}</option>)}</select>;
      case 'member': return <select value={val as string} onChange={(e) => set(f.key, e.target.value)}><option value="">— Chưa giao —</option>{refs?.members.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select>;
      case 'check': return <input type="checkbox" checked={!!val} onChange={(e) => set(f.key, e.target.checked)} />;
      case 'files': return <FilesInput ids={val as string[]} visibility={v.visibility as string} onChange={(ids) => set(f.key, ids)} onBusy={setUploading} />;
      default: return <input maxLength={f.max} required={f.required} value={val as string} placeholder={f.placeholder} onChange={(e) => set(f.key, e.target.value)} />;
    }
  };
  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="form-grid">
          {fields.map((f) => f.type === 'check'
            ? <label key={f.key} className="check" style={{ gridColumn: '1 / -1' }}>{input(f)} {f.label}</label>
            : <label key={f.key} className="field" style={f.wide || f.type === 'textarea' || f.type === 'files' ? { gridColumn: '1 / -1' } : undefined}>{f.label}{input(f)}{f.hint && <span className="hint">{f.hint}</span>}</label>)}
        </div>
        {withVisibility && (
          <VisibilitySelect value={v.visibility as string} onChange={(x) => set('visibility', x)} />
        )}
        {footer}
        {typeof initial?.id === 'string' && (initial.owner_id === perms.userId) && <div className="row"><ShareButton table={`${schema}.${table}`} id={initial.id} /></div>}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy || uploading}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

function FilesInput({ ids, visibility, onChange, onBusy }: { ids: string[]; visibility: string; onChange: (ids: string[]) => void; onBusy: (b: boolean) => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  return (
    <div className="stack" style={{ gap: 6 }}>
      {ids.length > 0 && <div className="chips">{ids.map((id, i) => <span key={id} className="chip">📎 Tệp {i + 1} <button type="button" className="link-btn" onClick={() => onChange(ids.filter((x) => x !== id))}>bỏ</button></span>)}</div>}
      {perms.canCreate && <label className="btn secondary small" style={{ alignSelf: 'flex-start' }}>{busy ? <Spinner /> : '📎 Thêm ảnh / PDF'}
        <input type="file" hidden multiple accept="image/*,application/pdf" onChange={async (e) => {
          const files = [...(e.target.files ?? [])]; if (!files.length) return;
          setBusy(true); onBusy(true);
          try { const out: string[] = []; for (const f of files) out.push(await uploadDocument(perms.familyId, f, visibility)); onChange([...ids, ...out]); }
          catch (err) { toast.error(err); } finally { setBusy(false); onBusy(false); e.target.value = ''; }
        }} /></label>}
    </div>
  );
}

/** Danh sách tệp đính kèm: bấm để mở (bản gốc). */
export function FileLinks({ ids }: { ids: string[] | null | undefined }) {
  const toast = useToast();
  if (!ids?.length) return null;
  return <span className="chips" style={{ display: 'inline-flex' }}>{ids.map((id, i) => <button key={id} type="button" className="chip" onClick={async () => {
    const u = await fileUrl(id); if (u) window.open(u, '_blank', 'noopener'); else toast.error(new Error('Không mở được tệp'));
  }}>📎 {i + 1}</button>)}</span>;
}

/** Nút chuyển vào thùng rác (có xác nhận). */
export function TrashButton({ table, id, label = 'Xóa', what = 'Mục này', onDone }: { table: string; id: string; label?: string; what?: string; onDone: () => void }) {
  const toast = useToast();
  const [ask, setAsk] = useState(false);
  return <>
    <button type="button" className="btn ghost small danger-text" onClick={() => setAsk(true)}>{label}</button>
    {ask && <Confirm title="Chuyển vào thùng rác?" danger confirmText="Chuyển vào thùng rác" onClose={() => setAsk(false)}
      onConfirm={async () => { try { await unwrap(core().rpc('trash_rows', { p_table: table, p_ids: [id] })); toast.ok('Đã chuyển vào thùng rác'); setAsk(false); onDone(); } catch (e) { toast.error(e); } }}>
      {what} sẽ vào thùng rác và khôi phục được trong thời hạn lưu.</Confirm>}
  </>;
}

/** Ai sửa được dòng này (giống core.row_editable) — chỉ để ẩn/hiện nút. */
export function useCanEdit(module: string) {
  const perms = usePerms();
  return (row: { owner_id: string; visibility: string }) => row.owner_id === perms.userId
    || ((row.visibility === 'family' || (row.visibility === 'adults' && perms.isAdult)) && perms.can(module, 'edit')) || (row.visibility === 'admins' && perms.isAdmin);
}
