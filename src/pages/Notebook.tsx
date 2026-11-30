// MODULE 15 — Thực đơn và sổ tay: thực đơn tuần, công thức nấu ăn (đưa nguyên liệu vào danh sách mua sắm), ghi chú gia đình.
import { useMemo, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, todayVN } from '../lib/format';
import { notebook, shopping } from '../lib/supabase';
import { Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, useToast } from '../ui/kit';
import { RecordForm, TrashButton, useCanEdit, type Field } from '../ui/crud';
import { addDays } from './Health';

interface Recipe { id: string; owner_id: string; visibility: string; title: string; ingredients: string | null; steps: string | null; servings: number | null; minutes: number | null; tags: string[]; for_baby: boolean; source: string | null }
interface Meal { id: string; owner_id: string; visibility: string; plan_date: string; meal: string; recipe_id: string | null; title: string | null; note: string | null }
interface Note { id: string; owner_id: string; visibility: string; title: string; body: string | null; pinned: boolean; color: string; tags: string[]; updated_at: string }
const MEALS: [string, string][] = [['sang', 'Sáng'], ['trua', 'Trưa'], ['toi', 'Tối'], ['phu', 'Bữa phụ']];
const RECIPE_FIELDS: Field[] = [
  { key: 'title', label: 'Tên món', required: true, max: 160, placeholder: 'Canh chua cá lóc' }, { key: 'servings', label: 'Khẩu phần (người)', type: 'number' },
  { key: 'minutes', label: 'Thời gian (phút)', type: 'number' }, { key: 'tags', label: 'Nhãn', type: 'tags', placeholder: 'canh, miền Nam' },
  { key: 'for_baby', label: 'Món cho bé (ăn dặm)', type: 'check' },
  { key: 'ingredients', label: 'Nguyên liệu — mỗi dòng một thứ', type: 'textarea', max: 5000, placeholder: 'Cá lóc 500g\nThơm 1/4 quả\nCà chua 2 quả' },
  { key: 'steps', label: 'Cách làm', type: 'textarea', max: 20000 }, { key: 'source', label: 'Nguồn', max: 300, wide: true, placeholder: 'Mẹ chồng dạy / đường link' },
];
const NOTE_FIELDS: Field[] = [
  { key: 'title', label: 'Tiêu đề', required: true, max: 200, wide: true }, { key: 'body', label: 'Nội dung', type: 'textarea', max: 50000 },
  { key: 'color', label: 'Màu', type: 'select', required: true, options: [['kem', 'Kem'], ['vang', 'Vàng'], ['xanh', 'Xanh lá'], ['hong', 'Hồng'], ['nau', 'Nâu']] },
  { key: 'tags', label: 'Nhãn', type: 'tags' }, { key: 'pinned', label: 'Ghim lên đầu', type: 'check' },
];
const monday = (d: string) => { const x = new Date(d + 'T00:00:00Z'); return addDays(d, -((x.getUTCDay() + 6) % 7)); };

export function NotebookPage() {
  const perms = usePerms();
  const [tab, setTab] = useState<'menu' | 'recipes' | 'notes'>('menu');
  if (!perms.can('notebook')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem sổ tay.</Empty>;
  return (
    <div>
      <PageHead title="Thực đơn & sổ tay" sub="Hôm nay ăn gì, công thức của nhà mình, những điều cần ghi lại." />
      <div className="tabs" role="tablist">
        {([['menu', 'Thực đơn tuần'], ['recipes', 'Công thức'], ['notes', 'Ghi chú']] as const).map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {tab === 'menu' ? <MenuWeek /> : tab === 'recipes' ? <Recipes /> : <Notes />}
    </div>
  );
}

function MenuWeek() {
  const perms = usePerms();
  const toast = useToast();
  const [start, setStart] = useState(monday(todayVN()));
  const [cell, setCell] = useState<{ date: string; meal: string } | null>(null);
  const [toShop, setToShop] = useState(false);
  const days = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(start, i)), [start]);
  const data = useLoad(async () => {
    const [meals, recipes] = await Promise.all([
      unwrap(notebook().from('meal_plans').select('*').gte('plan_date', days[0]).lte('plan_date', days[6])) as Promise<Meal[]>,
      unwrap(notebook().from('recipes').select('id, title, ingredients, for_baby').order('title')) as Promise<Recipe[]>,
    ]);
    return { meals, recipes };
  }, [start]);
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { meals, recipes } = data.data!;
  const name = (m: Meal) => m.title || recipes.find((r) => r.id === m.recipe_id)?.title || '';
  const canAdd = perms.can('notebook', 'create');
  const weekRecipes = [...new Set(meals.map((m) => m.recipe_id).filter((x): x is string => !!x))];
  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="btn ghost small" onClick={() => setStart(addDays(start, -7))}>‹ Tuần trước</button>
        <b>{fmtDate(days[0])} – {fmtDate(days[6])}</b>
        <button className="btn ghost small" onClick={() => setStart(addDays(start, 7))}>Tuần sau ›</button>
        <span className="spacer" />
        {weekRecipes.length > 0 && perms.canShopping && <button className="btn secondary small" onClick={() => setToShop(true)}>🛒 Nguyên liệu cả tuần → Mua sắm</button>}
      </div>
      <div className="card table-wrap"><table className="table menu-table">
        <thead><tr><th />{days.map((d) => <th key={d} className={d === todayVN() ? 'today' : ''}>{new Date(d + 'T00:00:00Z').toLocaleDateString('vi-VN', { weekday: 'short', timeZone: 'UTC' })}<br /><span className="faint">{d.slice(8)}/{d.slice(5, 7)}</span></th>)}</tr></thead>
        <tbody>{MEALS.map(([mk, ml]) => (
          <tr key={mk}><th>{ml}</th>{days.map((d) => {
            const list = meals.filter((m) => m.plan_date === d && m.meal === mk);
            return <td key={d}>
              {list.map((m) => <div key={m.id} className="meal">{name(m)} <TrashButton table="notebook.meal_plans" id={m.id} label="×" what="Món này" onDone={data.reload} /></div>)}
              {canAdd && <button className="link-btn" onClick={() => setCell({ date: d, meal: mk })}>+ thêm</button>}
            </td>;
          })}</tr>))}</tbody>
      </table></div>
      {cell && <MealForm cell={cell} recipes={recipes} onClose={() => setCell(null)} onSaved={() => { setCell(null); data.reload(); }} />}
      {toShop && <ToShopping recipeIds={weekRecipes} onClose={() => setToShop(false)} onDone={(n) => { setToShop(false); toast.ok(`Đã thêm ${n} nguyên liệu vào danh sách mua sắm`); }} />}
    </>
  );
}

function MealForm({ cell, recipes, onClose, onSaved }: { cell: { date: string; meal: string }; recipes: Recipe[]; onClose: () => void; onSaved: () => void }) {
  const perms = usePerms();
  const [recipe, setRecipe] = useState(''); const [title, setTitle] = useState('');
  const { busy, run } = useAction();
  return (
    <Modal title={`${MEALS.find(([k]) => k === cell.meal)?.[1]} · ${fmtDate(cell.date)}`} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        if (!recipe && !title.trim()) throw new Error('Chọn công thức hoặc gõ tên món.');
        await unwrap(notebook().from('meal_plans').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, plan_date: cell.date, meal: cell.meal, recipe_id: recipe || null, title: title.trim() || null }));
        onSaved();
      }); }}>
        {recipes.length > 0 && <label className="field">Chọn từ công thức<select value={recipe} onChange={(e) => setRecipe(e.target.value)}><option value="">—</option>{recipes.map((r) => <option key={r.id} value={r.id}>{r.title}{r.for_baby ? ' (cho bé)' : ''}</option>)}</select></label>}
        <label className="field">Hoặc gõ tên món<input maxLength={160} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Cơm tấm, phở…" /></label>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Thêm</button></div>
      </form>
    </Modal>
  );
}

function ToShopping({ recipeIds, onClose, onDone }: { recipeIds: string[]; onClose: () => void; onDone: (n: number) => void }) {
  const lists = useLoad(() => unwrap(shopping().from('lists').select('id, name').eq('status', 'open')) as Promise<{ id: string; name: string }[]>, []);
  const [list, setList] = useState('');
  const { busy, run } = useAction();
  return (
    <Modal title="Đưa nguyên liệu vào danh sách mua sắm" onClose={onClose}>
      {lists.loading ? <Loading /> : (lists.data ?? []).length === 0 ? <Empty icon="🛒">Chưa có danh sách mua sắm đang mở. Tạo một danh sách ở mục Mua sắm trước.</Empty> : (
        <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
          const n = await unwrap(notebook().rpc('add_to_shopping', { p_list: list, p_recipes: recipeIds })) as number; onDone(n);
        }); }}>
          <label className="field">Danh sách<select required value={list} onChange={(e) => setList(e.target.value)}><option value="">Chọn…</option>{lists.data!.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}</select></label>
          <p className="faint">Mỗi dòng nguyên liệu của {recipeIds.length} món sẽ thành một món cần mua (sửa lại số lượng ở trang Mua sắm).</p>
          <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Thêm vào danh sách'}</button></div>
        </form>)}
    </Modal>
  );
}

function Recipes() {
  const perms = usePerms();
  const canEdit = useCanEdit('notebook');
  const [q, setQ] = useState('');
  const [form, setForm] = useState<Record<string, unknown> | null | undefined>(undefined);
  const [open, setOpen] = useState<Recipe | null>(null);
  const [toShop, setToShop] = useState<string[] | null>(null);
  const toast = useToast();
  const data = useLoad(() => unwrap(notebook().from('recipes').select('*').order('title')) as Promise<Recipe[]>, []);
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const list = data.data!.filter((r) => !q || (r.title + ' ' + r.tags.join(' ') + ' ' + (r.ingredients ?? '')).toLowerCase().includes(q.toLowerCase()));
  return (
    <>
      <div className="row" style={{ marginBottom: 10 }}><input className="grow" placeholder="Tìm món, nguyên liệu…" value={q} onChange={(e) => setQ(e.target.value)} />
        {perms.can('notebook', 'create') && <button className="btn" onClick={() => setForm(null)}>+ Công thức</button>}</div>
      {list.length === 0 ? <div className="card"><Empty icon="🍲">Chưa có công thức. Ghi lại món ruột của nhà mình.</Empty></div> : (
        <div className="grid grid-3">{list.map((r) => (
          <button key={r.id} className="card item-card" onClick={() => setOpen(r)}><b>{r.for_baby ? '🍼 ' : '🍲 '}{r.title}</b>
            <span className="faint">{[r.minutes && `${r.minutes} phút`, r.servings && `${r.servings} người`, ...r.tags].filter(Boolean).join(' · ')}</span></button>))}</div>)}
      {open && <Modal title={open.title} onClose={() => setOpen(null)}>
        <div className="stack">
          <span className="faint">{[open.minutes && `${open.minutes} phút`, open.servings && `${open.servings} người`, open.source].filter(Boolean).join(' · ')}</span>
          {open.ingredients && <><h3>Nguyên liệu</h3><ul>{open.ingredients.split('\n').filter((l) => l.trim()).map((l, i) => <li key={i}>{l}</li>)}</ul></>}
          {open.steps && <><h3>Cách làm</h3><p className="pre">{open.steps}</p></>}
          <div className="form-actions">
            {canEdit(open) && <TrashButton table="notebook.recipes" id={open.id} onDone={() => { setOpen(null); data.reload(); }} />}
            {open.ingredients && perms.canShopping && <button className="btn secondary" onClick={() => setToShop([open.id])}>🛒 Nguyên liệu → Mua sắm</button>}
            {canEdit(open) && <button className="btn secondary" onClick={() => { setForm(open as unknown as Record<string, unknown>); setOpen(null); }}>Sửa</button>}
          </div>
        </div>
      </Modal>}
      {toShop && <ToShopping recipeIds={toShop} onClose={() => setToShop(null)} onDone={(n) => { setToShop(null); toast.ok(`Đã thêm ${n} nguyên liệu`); }} />}
      {form !== undefined && <RecordForm title={form ? 'Sửa công thức' : 'Công thức mới'} schema="notebook" table="recipes" fields={RECIPE_FIELDS} initial={form}
        onClose={() => setForm(undefined)} onSaved={() => { setForm(undefined); data.reload(); }} />}
    </>
  );
}

function Notes() {
  const perms = usePerms();
  const canEdit = useCanEdit('notebook');
  const [form, setForm] = useState<Record<string, unknown> | null | undefined>(undefined);
  const data = useLoad(() => unwrap(notebook().from('notes').select('*').order('pinned', { ascending: false }).order('updated_at', { ascending: false })) as Promise<Note[]>, []);
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  return (
    <>
      {perms.can('notebook', 'create') && <div className="row" style={{ marginBottom: 10 }}><span className="spacer" /><button className="btn" onClick={() => setForm(null)}>+ Ghi chú</button></div>}
      {data.data!.length === 0 ? <div className="card"><Empty icon="🗒️">Chưa có ghi chú. Mật khẩu wifi cho khách, số điện thoại thợ điện, lịch đổ rác…</Empty></div> : (
        <div className="notes-grid">{data.data!.map((n) => (
          <div key={n.id} className={`note note-${n.color}`}>
            <div className="row"><b className="grow">{n.pinned ? '📌 ' : ''}{n.title}</b>{canEdit(n) && <button className="btn ghost small" onClick={() => setForm(n as unknown as Record<string, unknown>)}>Sửa</button>}</div>
            {n.body && <p className="pre">{n.body}</p>}
            <span className="faint">{n.tags.map((t) => '#' + t).join(' ')} · {fmtDate(n.updated_at)}</span>
          </div>))}</div>)}
      {form !== undefined && <RecordForm title={form ? 'Sửa ghi chú' : 'Ghi chú mới'} schema="notebook" table="notes" defaultVisibility="private" fields={NOTE_FIELDS} initial={form} defaults={{ color: 'kem' }}
        footer={form?.id && canEdit(form as { owner_id: string; visibility: string }) ? <TrashButton table="notebook.notes" id={form.id as string} onDone={() => { setForm(undefined); data.reload(); }} /> : undefined}
        onClose={() => setForm(undefined)} onSaved={() => { setForm(undefined); data.reload(); }} />}
    </>
  );
}
