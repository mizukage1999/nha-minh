// MODULE 14 — Danh sách mua sắm: ai đề xuất, ai mua, giá dự kiến / thực tế, tự ghi khoản chi, lịch sử giá.
import { useMemo, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, fmtDateTime } from '../lib/format';
import { parseMoney, vnd } from '../lib/money';
import { core, finance, shopping } from '../lib/supabase';
import type { Account, PriceHistory, ShoppingItem, ShoppingList } from '../lib/types';
import { Badge, Confirm, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, useToast } from '../ui/kit';
import { MoneyInput } from './FinanceTabs';

export function ShoppingPage() {
  const perms = usePerms();
  const toast = useToast();
  const [listId, setListId] = useState<string | null>(null);
  const [newList, setNewList] = useState(false);
  const [showDone, setShowDone] = useState(false);
  const lists = useLoad(async () => {
    const [ls, members] = await Promise.all([
      unwrap(shopping().from('lists').select('*').order('status').order('created_at', { ascending: false })) as Promise<ShoppingList[]>,
      unwrap(core().from('memberships').select('user_id, display_name').eq('status', 'active')) as Promise<{ user_id: string; display_name: string }[]>,
    ]);
    return { ls, members: Object.fromEntries(members.map((m) => [m.user_id, m.display_name])) as Record<string, string>, memberList: members };
  }, []);
  if (!perms.canShopping) return <Empty icon="🔒">Bạn không có quyền xem danh sách mua sắm.</Empty>;
  if (lists.loading) return <Loading />;
  if (lists.error) return <ErrorBox error={lists.error} onRetry={lists.reload} />;
  const { ls, members, memberList } = lists.data!;
  const open = ls.filter((l) => l.status === 'open');
  const current = ls.find((l) => l.id === listId) ?? open[0] ?? null;
  return (
    <div>
      <PageHead title="Danh sách mua sắm" sub="Cả nhà cùng thêm đồ cần mua; người đi chợ tích đã mua, giá thực tế tự ghi vào Tài chính.">
        <button className="btn" onClick={() => setNewList(true)}>+ Danh sách mới</button>
      </PageHead>
      {ls.length === 0 ? <div className="card"><Empty icon="🛒">Chưa có danh sách nào. Tạo “Đi chợ tuần này”, “Đồ cho bé”…</Empty></div> : (
        <>
          <div className="chips" style={{ marginBottom: 12 }}>
            {(showDone ? ls : open).map((l) => <button key={l.id} className={`chip ${current?.id === l.id ? 'on' : ''} ${l.status === 'done' ? 'off' : ''}`} onClick={() => setListId(l.id)}>{l.name}</button>)}
            {ls.some((l) => l.status === 'done') && <button className="chip" onClick={() => setShowDone(!showDone)}>{showDone ? 'Ẩn danh sách đã xong' : 'Xem danh sách đã xong'}</button>}
          </div>
          {current ? <ListView key={current.id} list={current} members={members} memberList={memberList} onChanged={lists.reload}
            onDelete={async () => { try { await unwrap(core().rpc('trash_rows', { p_table: 'shopping.lists', p_ids: [current.id] })); toast.ok('Đã chuyển vào thùng rác'); setListId(null); lists.reload(); } catch (e) { toast.error(e); } }} />
            : <div className="card"><Empty icon="✅">Mọi danh sách đã xong.</Empty></div>}
        </>
      )}
      {newList && <NewListForm onClose={() => setNewList(false)} onSaved={(id) => { setNewList(false); setListId(id); lists.reload(); }} />}
    </div>
  );
}

function NewListForm({ onClose, onSaved }: { onClose: () => void; onSaved: (id: string) => void }) {
  const perms = usePerms();
  const [name, setName] = useState('');
  const [priv, setPriv] = useState(false);
  const { busy, run } = useAction();
  return (
    <Modal title="Danh sách mới" onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const r = await unwrap(shopping().from('lists').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, name: name.trim(),
          visibility: priv ? 'private' : 'family' }).select('id').single()) as { id: string };
        onSaved(r.id);
      }); }}>
        <label className="field">Tên danh sách<input autoFocus required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} placeholder="Đi chợ cuối tuần" /></label>
        <label className="check"><input type="checkbox" checked={priv} onChange={(e) => setPriv(e.target.checked)} /> Riêng tư (chỉ mình tôi)</label>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>Tạo</button></div>
      </form>
    </Modal>
  );
}

function ListView({ list, members, memberList, onChanged, onDelete }: { list: ShoppingList; members: Record<string, string>;
  memberList: { user_id: string; display_name: string }[]; onChanged: () => void; onDelete: () => void }) {
  const perms = usePerms();
  const [quick, setQuick] = useState('');
  const [editing, setEditing] = useState<ShoppingItem | null>(null);
  const [checkout, setCheckout] = useState(false);
  const [history, setHistory] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const act = useAction();
  const items = useLoad(async () => (await unwrap(shopping().from('items').select('*').eq('list_id', list.id).order('bought').order('sort_order').order('created_at'))) as ShoppingItem[], [list.id]);
  const rows = items.data ?? [];
  const todo = rows.filter((i) => !i.bought), bought = rows.filter((i) => i.bought);
  const expected = todo.reduce((s, i) => s + (i.expected_price ?? 0), 0);
  const spent = bought.reduce((s, i) => s + (i.actual_price ?? 0), 0);
  const chosen = useMemo(() => todo.filter((i) => selected.has(i.id)), [todo, selected]);

  // Thêm nhanh: "Sữa Meiji 2 hộp 450k" → tên, số lượng, đơn vị, giá dự kiến
  const addQuick = (e: FormEvent) => {
    e.preventDefault();
    const text = quick.trim(); if (!text) return;
    const m = text.match(/^(.*?)(?:\s+(\d+(?:[.,]\d+)?)\s*([^\d\s]+)?)?(?:\s+(\d[\d.,]*\s*(?:k|tr|triệu|nghìn)?\d*))?$/i);
    const priceTxt = m?.[4] ?? '';
    const price = priceTxt ? parseMoney(priceTxt) : null;
    void act.run(async () => {
      await unwrap(shopping().from('items').insert({ family_id: perms.familyId, list_id: list.id, name: (m?.[1] || text).trim(),
        quantity: m?.[2] ? Number(m[2].replace(',', '.')) : 1, unit: m?.[3] ?? null, expected_price: price, created_by: perms.userId,
        for_baby: /bé|tã|bỉm|sữa/i.test(text) }));
      setQuick(''); items.reload();
    });
  };

  return (
    <section className="card">
      <div className="card-head">
        <div><h2 style={{ marginBottom: 0 }}>{list.name} {list.status === 'done' && <Badge tone="green">Đã xong</Badge>}{list.visibility === 'private' && <Badge>Riêng tư</Badge>}</h2>
          <div className="faint">Còn {todo.length} món{expected ? ` · dự kiến ${vnd(expected)}` : ''}{spent ? ` · đã mua ${vnd(spent)}` : ''}</div></div>
        <div className="row">
          {list.status === 'open' && todo.length === 0 && rows.length > 0 && <button className="btn small secondary" onClick={() => act.run(async () => {
            await unwrap(shopping().from('lists').update({ status: 'done' }).eq('id', list.id)); onChanged(); }, 'Đã đóng danh sách')}>Đóng danh sách</button>}
          {list.status === 'done' && <button className="btn small secondary" onClick={() => act.run(async () => {
            await unwrap(shopping().from('lists').update({ status: 'open' }).eq('id', list.id)); onChanged(); })}>Mở lại</button>}
          <button className="btn small ghost" onClick={() => setConfirmDel(true)}>Xóa</button>
        </div>
      </div>
      {list.status === 'open' && (
        <form className="row" onSubmit={addQuick} style={{ marginBottom: 10 }}>
          <input value={quick} onChange={(e) => setQuick(e.target.value)} placeholder="Thêm món: Sữa Meiji 2 hộp 900k" style={{ flex: 1, minWidth: 200 }} aria-label="Thêm món" />
          <button className="btn" disabled={act.busy || !quick.trim()}>Thêm</button>
        </form>
      )}
      {items.loading ? <Loading /> : items.error ? <ErrorBox error={items.error} onRetry={items.reload} /> : rows.length === 0 ? <Empty icon="📝">Danh sách trống.</Empty> : (
        <>
          <ul className="list">{todo.map((i) => (
            <li key={i.id}>
              <input type="checkbox" checked={selected.has(i.id)} aria-label={`Chọn ${i.name}`}
                onChange={() => setSelected((s) => { const n = new Set(s); if (n.has(i.id)) n.delete(i.id); else n.add(i.id); return n; })} />
              <div className="grow" onClick={() => setEditing(i)} style={{ cursor: 'pointer' }}>
                <div className="title">{i.name} <span className="faint">{i.quantity !== 1 || i.unit ? `× ${i.quantity}${i.unit ? ` ${i.unit}` : ''}` : ''}</span> {i.for_baby && <Badge>Cho bé</Badge>}</div>
                <div className="faint">{[i.expected_price ? `dự kiến ${vnd(i.expected_price)}` : null, i.proposed_by && members[i.proposed_by] ? `${members[i.proposed_by]} đề xuất` : null,
                  i.assigned_to ? `👤 ${members[i.assigned_to] ?? ''} mua` : null, i.note].filter(Boolean).join(' · ')}</div>
              </div>
              <button className="btn ghost small" onClick={() => setHistory(i.name)} title="Lịch sử giá">📈</button>
            </li>
          ))}</ul>
          {chosen.length > 0 && <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
            <button className="btn" onClick={() => setCheckout(true)}>✓ Đã mua {chosen.length} món</button>
            <button className="btn ghost" onClick={() => setSelected(new Set())}>Bỏ chọn</button></div>}
          {bought.length > 0 && <>
            <div className="list-date">Đã mua</div>
            <ul className="list">{bought.map((i) => (
              <li key={i.id} style={{ opacity: 0.7 }}>
                <span aria-hidden>✓</span>
                <div className="grow"><div className="title" style={{ textDecoration: 'line-through' }}>{i.name} {i.quantity !== 1 ? `× ${i.quantity}${i.unit ? ` ${i.unit}` : ''}` : ''}</div>
                  <div className="faint">{i.actual_price !== null ? vnd(i.actual_price) : ''}{i.bought_by && members[i.bought_by] ? ` · ${members[i.bought_by]}` : ''} · {fmtDateTime(i.bought_at)}{i.transaction_id ? ' · đã ghi chi' : ''}</div></div>
                <button className="btn ghost small" onClick={() => setHistory(i.name)} title="Lịch sử giá">📈</button>
              </li>
            ))}</ul></>}
        </>
      )}
      {editing && <ItemForm item={editing} memberList={memberList} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); items.reload(); }} />}
      {checkout && <CheckoutForm items={chosen} onClose={() => setCheckout(false)} onDone={() => { setCheckout(false); setSelected(new Set()); items.reload(); }} />}
      {history && <PriceHistoryModal name={history} onClose={() => setHistory(null)} />}
      {confirmDel && <Confirm title={`Xóa danh sách “${list.name}”?`} danger confirmText="Chuyển vào thùng rác" onClose={() => setConfirmDel(false)}
        onConfirm={async () => { setConfirmDel(false); onDelete(); }}>Các món trong danh sách cũng vào thùng rác. Khoản chi đã ghi bên Tài chính giữ nguyên.</Confirm>}
    </section>
  );
}

function ItemForm({ item, memberList, onClose, onSaved }: { item: ShoppingItem; memberList: { user_id: string; display_name: string }[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [f, setF] = useState({ name: item.name, quantity: String(item.quantity), unit: item.unit ?? '', expected: item.expected_price ? String(item.expected_price) : '',
    assigned_to: item.assigned_to ?? '', note: item.note ?? '', for_baby: item.for_baby });
  const { busy, run } = useAction();
  return (
    <Modal title="Sửa món" onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        await unwrap(shopping().from('items').update({ name: f.name.trim(), quantity: Number(f.quantity.replace(',', '.')) || 1, unit: f.unit.trim() || null,
          expected_price: f.expected ? parseMoney(f.expected) : null, assigned_to: f.assigned_to || null, note: f.note.trim() || null, for_baby: f.for_baby }).eq('id', item.id));
        onSaved();
      }, 'Đã lưu'); }}>
        <label className="field">Tên món<input required maxLength={120} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <div className="form-grid">
          <label className="field">Số lượng<input inputMode="decimal" value={f.quantity} onChange={(e) => setF({ ...f, quantity: e.target.value })} /></label>
          <label className="field">Đơn vị<input maxLength={20} value={f.unit} onChange={(e) => setF({ ...f, unit: e.target.value })} placeholder="hộp, kg, bịch…" /></label>
          <MoneyInput label="Giá dự kiến (cả số lượng)" value={f.expected} onChange={(v) => setF({ ...f, expected: v })} />
          <label className="field">Ai mua<select value={f.assigned_to} onChange={(e) => setF({ ...f, assigned_to: e.target.value })}>
            <option value="">Chưa giao</option>{memberList.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select></label>
        </div>
        <label className="field">Ghi chú<input maxLength={300} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder="Loại 900g, mua ở Co.op" /></label>
        <label className="check"><input type="checkbox" checked={f.for_baby} onChange={(e) => setF({ ...f, for_baby: e.target.checked })} /> Đồ cho bé (ghi chi vào danh mục “Cho bé”)</label>
        <div className="form-actions">
          <button type="button" className="btn ghost" onClick={() => void run(async () => {
            await unwrap(core().rpc('trash_rows', { p_table: 'shopping.items', p_ids: [item.id] })); onSaved(); }, 'Đã xóa món').catch(toast.error)}>Xóa món</button>
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

function CheckoutForm({ items, onClose, onDone }: { items: ShoppingItem[]; onClose: () => void; onDone: () => void }) {
  const perms = usePerms();
  const [prices, setPrices] = useState<Record<string, string>>(() => Object.fromEntries(items.map((i) => [i.id, i.expected_price ? String(i.expected_price) : ''])));
  const accounts = useLoad(async () => perms.canFinance ? (await unwrap(finance().from('accounts').select('*').eq('archived', false).order('sort_order'))) as Account[] : [], []);
  const [account, setAccount] = useState('');
  const { busy, run } = useAction();
  const parsed = items.map((i) => parseMoney(prices[i.id] ?? '') ?? (prices[i.id]?.trim() === '0' ? 0 : null));
  const total = parsed.reduce<number>((s, v) => s + (v ?? 0), 0);
  return (
    <Modal title={`Đã mua ${items.length} món`} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        if (parsed.some((v) => v === null)) throw new Error('Nhập giá thực tế cho từng món (gõ 0 nếu được cho)');
        await unwrap(shopping().rpc('mark_bought', { p_items: items.map((i) => i.id), p_prices: parsed, p_account: account || null }));
        onDone();
      }, account ? `Đã ghi chi ${vnd(total)} vào Tài chính` : 'Đã đánh dấu đã mua'); }}>
        <p className="faint">Nhập giá thực tế (cả số lượng) để theo dõi giá các lần mua sau.</p>
        {items.map((i) => <MoneyInput key={i.id} label={`${i.name}${i.quantity !== 1 ? ` × ${i.quantity}${i.unit ? ` ${i.unit}` : ''}` : ''}`} value={prices[i.id] ?? ''}
          onChange={(v) => setPrices({ ...prices, [i.id]: v })} required />)}
        <p>Tổng: <b>{vnd(total)}</b></p>
        {perms.canFinance && (
          <label className="field">Ghi một khoản chi vào Tài chính<select value={account} onChange={(e) => setAccount(e.target.value)}>
            <option value="">Không ghi chi</option>{(accounts.data ?? []).map((a) => <option key={a.id} value={a.id}>Trả từ {a.name}</option>)}</select></label>
        )}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Xác nhận'}</button></div>
      </form>
    </Modal>
  );
}

function PriceHistoryModal({ name, onClose }: { name: string; onClose: () => void }) {
  const perms = usePerms();
  const h = useLoad(async () => (await unwrap(shopping().rpc('price_history', { p_family: perms.familyId, p_name: name }))) as PriceHistory[], [name]);
  const rows = h.data ?? [];
  const min = rows.length ? Math.min(...rows.map((r) => r.unit_price)) : 0;
  return (
    <Modal title={`Lịch sử giá · ${name}`} onClose={onClose}>
      {h.loading ? <Loading /> : rows.length === 0 ? <Empty icon="📈">Chưa có lần mua nào ghi giá thực tế.</Empty> : (
        <div className="table-wrap"><table className="table"><thead><tr><th>Ngày</th><th>Số lượng</th><th>Tổng</th><th>Đơn giá</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={i}><td>{fmtDate(r.bought_at)}</td><td>{r.quantity}{r.unit ? ` ${r.unit}` : ''}</td><td>{vnd(r.actual_price)}</td>
            <td><b>{vnd(r.unit_price)}</b>{r.unit_price === min && rows.length > 1 && <> <Badge tone="green">Rẻ nhất</Badge></>}</td></tr>)}</tbody></table></div>
      )}
    </Modal>
  );
}
