// MODULE 13 — Công việc gia đình: việc nhà, việc của con, giao việc, lặp lại, điểm thưởng.
import { useState } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, todayVN } from '../lib/format';
import { tasks } from '../lib/supabase';
import { Badge, Empty, ErrorBox, Loading, PageHead, useLoad, useToast } from '../ui/kit';
import { memberName, RecordForm, TrashButton, useCanEdit, useRefs, type Field } from '../ui/crud';

interface Task { id: string; owner_id: string; visibility: string; title: string; notes: string | null; category: string; assignee: string | null; due_on: string | null;
  priority: number; status: 'todo' | 'doing' | 'done'; recurrence: string; points: number; done_at: string | null; done_by: string | null }
const CAT: [string, string, string][] = [['viec_nha', 'Việc nhà', '🧹'], ['hoc', 'Học tập', '📚'], ['mua_sam', 'Mua sắm', '🛒'], ['giay_to', 'Giấy tờ', '📄'], ['suc_khoe', 'Sức khỏe', '🩺'], ['khac', 'Khác', '📌']];
const FIELDS: Field[] = [
  { key: 'title', label: 'Việc gì', required: true, max: 200, wide: true, placeholder: 'Rửa chén, đổ rác, làm bài tập…' },
  { key: 'category', label: 'Loại', type: 'select', required: true, options: CAT.map(([k, l]) => [k, l]) }, { key: 'assignee', label: 'Giao cho', type: 'member' },
  { key: 'due_on', label: 'Hạn', type: 'date' }, { key: 'priority', label: 'Mức độ', type: 'select', required: true, options: [['1', 'Gấp'], ['2', 'Bình thường'], ['3', 'Khi rảnh']] },
  { key: 'recurrence', label: 'Lặp lại', type: 'select', required: true, options: [['none', 'Không'], ['daily', 'Hằng ngày'], ['weekly', 'Hằng tuần'], ['monthly', 'Hằng tháng']] },
  { key: 'points', label: 'Điểm thưởng', type: 'number', hint: 'Cho các bạn nhỏ: làm xong được cộng điểm' }, { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 2000 },
];

export function TasksPage() {
  const perms = usePerms();
  const toast = useToast();
  const refs = useRefs();
  const canEdit = useCanEdit('tasks');
  const [mine, setMine] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const [form, setForm] = useState<Record<string, unknown> | null | undefined>(undefined);
  const data = useLoad(async () => {
    const [list, board] = await Promise.all([
      unwrap(tasks().from('tasks').select('*').order('status').order('due_on', { nullsFirst: false }).order('priority')) as Promise<Task[]>,
      unwrap(tasks().rpc('points_board', { p_family: perms.familyId })) as Promise<{ user_id: string; display_name: string; done_count: number; points: number }[]>,
    ]);
    return { list, board };
  }, [perms.familyId]);
  if (!perms.can('tasks')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem công việc.</Empty>;
  if (data.loading || refs.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const t = todayVN();
  const all = data.data!.list.filter((x) => !mine || x.assignee === perms.userId || (!x.assignee && x.owner_id === perms.userId));
  const cols: [Task['status'], string][] = [['todo', 'Cần làm'], ['doing', 'Đang làm'], ['done', 'Xong gần đây']];
  const setStatus = async (x: Task, status: Task['status']) => {
    try { await unwrap(tasks().from('tasks').update({ status }).eq('id', x.id)); if (status === 'done') toast.ok(x.points ? `Giỏi quá! +${x.points} điểm` : 'Đã xong'); data.reload(); }
    catch (e) { toast.error(e); }
  };
  return (
    <div>
      <PageHead title="Công việc gia đình" sub="Việc nhà, việc học của con, việc cần nhớ — giao cho ai, hạn khi nào, làm xong được cộng điểm.">
        {perms.can('tasks', 'create') && <button className="btn" onClick={() => setForm(null)}>+ Việc mới</button>}
      </PageHead>
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="seg"><button className={!mine ? 'on' : ''} onClick={() => setMine(false)}>Cả nhà</button><button className={mine ? 'on' : ''} onClick={() => setMine(true)}>Việc của tôi</button></div>
        <label className="check"><input type="checkbox" checked={showDone} onChange={(e) => setShowDone(e.target.checked)} /> Hiện việc đã xong</label>
      </div>
      <div className="task-cols">
        {cols.filter(([s]) => s !== 'done' || showDone).map(([s, label]) => {
          const items = all.filter((x) => x.status === s).slice(0, s === 'done' ? 30 : 200);
          return (
            <section key={s} className="card task-col"><div className="card-head"><h2>{label}</h2><span className="faint">{items.length}</span></div>
              {items.length === 0 ? <p className="faint">{s === 'todo' ? 'Không còn việc nào 🎉' : 'Trống'}</p> : <ul className="list">{items.map((x) => (
                <li key={x.id} className="task">
                  <input type="checkbox" aria-label={`Xong: ${x.title}`} checked={x.status === 'done'} onChange={(e) => void setStatus(x, e.target.checked ? 'done' : 'todo')} />
                  <div className="grow">
                    <div className={x.status === 'done' ? 'strike' : ''}>{CAT.find(([k]) => k === x.category)?.[2]} <b>{x.title}</b> {x.priority === 1 && x.status !== 'done' && <Badge tone="red">Gấp</Badge>}</div>
                    <div className="faint">
                      {x.assignee ? '👤 ' + memberName(refs.data, x.assignee) : 'Chưa giao'}
                      {x.due_on && <> · {x.due_on < t && x.status !== 'done' ? <span style={{ color: 'var(--red)' }}>quá hạn {fmtDate(x.due_on)}</span> : x.due_on === t ? 'hôm nay' : fmtDate(x.due_on)}</>}
                      {x.recurrence !== 'none' && ' · 🔁'}{x.points > 0 && ` · ⭐ ${x.points}`}
                      {x.status === 'done' && x.done_by && ` · ${memberName(refs.data, x.done_by)} làm xong`}
                    </div>
                  </div>
                  {x.status === 'todo' && <button className="btn ghost small" onClick={() => void setStatus(x, 'doing')}>Bắt đầu</button>}
                  {canEdit(x) && <button className="btn ghost small" onClick={() => setForm({ ...x, priority: String(x.priority) } as unknown as Record<string, unknown>)}>Sửa</button>}
                </li>))}</ul>}
            </section>
          );
        })}
      </div>
      {data.data!.board.length > 0 && <div className="card"><div className="card-head"><h2>⭐ Bảng điểm tháng này</h2></div>
        <ul className="list">{data.data!.board.map((b, i) => <li key={b.user_id} className="row"><span>{['🥇', '🥈', '🥉'][i] ?? '•'}</span><b className="grow">{b.display_name}</b><span className="faint">{b.done_count} việc</span><b>{b.points} điểm</b></li>)}</ul></div>}
      {form !== undefined && <RecordForm title={form ? 'Sửa việc' : 'Việc mới'} schema="tasks" table="tasks" fields={FIELDS} refs={refs.data} initial={form}
        defaults={{ category: 'viec_nha', priority: '2', recurrence: 'none', points: 0 }} transform={(r) => ({ ...r, priority: Number(r.priority ?? 2), points: Number(r.points ?? 0) })}
        footer={form?.id && canEdit(form as { owner_id: string; visibility: string }) && perms.can('tasks', 'delete') ? <TrashButton table="tasks.tasks" id={form.id as string} label="Xóa việc" onDone={() => { setForm(undefined); data.reload(); }} /> : undefined}
        onClose={() => setForm(undefined)} onSaved={() => { setForm(undefined); data.reload(); }} />}
    </div>
  );
}
