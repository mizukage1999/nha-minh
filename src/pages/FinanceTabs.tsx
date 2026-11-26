// MODULE 02 — Báo cáo, Ngân sách, Định kỳ, Tiết kiệm/Nợ/Tài sản, Tài khoản & danh mục.
import { useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, todayVN } from '../lib/format';
import { addMonths, monthEnd, monthLabel, monthStart, parseMoney, vnd } from '../lib/money';
import { core, finance } from '../lib/supabase';
import type { Account, Asset, BudgetRow, BudgetStatus, Category, CategoryTotal, Debt, DebtPayment, GoalEntry, MonthCompare, NetWorth, Recurring, SavingsGoal, SummaryRow } from '../lib/types';
import { HBar, IncomeExpenseBars } from '../ui/charts';
import { Badge, Confirm, Empty, ErrorBox, Loading, Modal, Spinner, useAction, useLoad, useToast } from '../ui/kit';
import { ACCOUNT_KIND, KIND_LABEL, type Refs } from './Finance';

/** Ô nhập tiền dùng lại: gõ 45k, 1tr2… */
export function MoneyInput({ label, value, onChange, required }: { label: string; value: string; onChange: (v: string) => void; required?: boolean }) {
  const n = parseMoney(value);
  return (
    <label className="field">{label}
      <input required={required} value={value} onChange={(e) => onChange(e.target.value)} placeholder="Ví dụ: 1tr5" />
      <span className="hint">{value ? (n ? vnd(n) : 'Chưa hiểu số tiền') : ' '}</span>
    </label>
  );
}

const trash = (table: string, id: string) => unwrap(core().rpc('trash_rows', { p_table: table, p_ids: [id] }));

// =====================================================================
// Báo cáo
// =====================================================================
const GRAINS: [string, string, number][] = [['day', 'Ngày', 1], ['week', 'Tuần', 3], ['month', 'Tháng', 12], ['quarter', 'Quý', 24], ['year', 'Năm', 60]];

export function ReportsTab({ refs: _refs }: { refs: Refs }) {
  const perms = usePerms();
  const [grain, setGrain] = useState('month');
  const [month, setMonth] = useState(monthStart(todayVN()));
  const months = GRAINS.find((g) => g[0] === grain)![2];
  const from = grain === 'day' ? month : addMonths(monthStart(todayVN()), -(months - 1));
  const to = grain === 'day' ? monthEnd(month) : monthEnd(monthStart(todayVN()));
  const data = useLoad(async () => {
    const [sum, cats, cmp] = await Promise.all([
      unwrap(finance().rpc('summary', { p_family: perms.familyId, p_from: from, p_to: to, p_grain: grain })) as Promise<SummaryRow[]>,
      unwrap(finance().rpc('by_category', { p_family: perms.familyId, p_from: from, p_to: to, p_kind: 'expense' })) as Promise<CategoryTotal[]>,
      unwrap(finance().rpc('month_compare', { p_family: perms.familyId, p_month: month })) as Promise<MonthCompare[]>,
    ]);
    return { sum, cats, cmp };
  }, [grain, from, to, month]);
  const label = (d: string) => grain === 'day' ? d.slice(8, 10) : grain === 'week' ? `${d.slice(8, 10)}/${d.slice(5, 7)}` : grain === 'month' ? `T${Number(d.slice(5, 7))}`
    : grain === 'quarter' ? `Q${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1}/${d.slice(2, 4)}` : d.slice(0, 4);
  const exportCsv = async () => {
    const rows = (await unwrap(finance().from('transactions').select('*').gte('occurred_on', from).lte('occurred_on', to).order('occurred_on'))) as { occurred_on: string; kind: string; amount: number; category_id: string | null; note: string | null; account_id: string | null }[];
    const esc = (s: unknown) => `"${String(s ?? '').replace(/"/g, '""')}"`;
    const csv = '﻿Ngày,Loại,Số tiền,Danh mục,Tài khoản,Ghi chú\n' + rows.map((t) => [t.occurred_on, KIND_LABEL[t.kind as 'expense'], t.amount,
      _refs.cat[t.category_id ?? '']?.name ?? '', _refs.acc[t.account_id ?? '']?.name ?? '', t.note].map(esc).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }));
    a.download = `thu-chi-${from}-${to}.csv`; a.click(); URL.revokeObjectURL(a.href);
    await core().rpc('log_client_event', { p_family: perms.familyId, p_action: 'export', p_detail: { what: 'finance_csv', rows: rows.length } });
  };
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { sum, cats, cmp } = data.data!;
  const tot = sum.reduce((a, s) => ({ i: a.i + s.income, e: a.e + s.expense }), { i: 0, e: 0 });
  const maxCat = Math.max(1, ...cats.map((c) => c.total));
  return (
    <div className="stack">
      <section className="card">
        <div className="row" style={{ marginBottom: 10 }}>
          <div className="seg" role="radiogroup" aria-label="Xem theo">
            {GRAINS.map(([k, l]) => <button key={k} type="button" className={grain === k ? 'on' : ''} onClick={() => setGrain(k)}>{l}</button>)}
          </div>
          <span className="spacer" />
          <button className="btn small secondary" onClick={exportCsv}>Tải CSV (Excel)</button>
        </div>
        <p className="faint">{fmtDate(from)} – {fmtDate(to)} · Thu <b style={{ color: 'var(--green)' }}>{vnd(tot.i)}</b> · Chi <b>{vnd(tot.e)}</b> · Còn <b>{vnd(tot.i - tot.e)}</b></p>
        {sum.length === 0 ? <Empty icon="📊">Chưa có dữ liệu trong khoảng này.</Empty> : (
          <>
            <IncomeExpenseBars rows={sum.slice(-24).map((s) => ({ label: label(s.period_start), income: s.income, expense: s.expense }))} />
            <div className="row faint" style={{ gap: 16 }}><span><span className="dot green" /> Thu</span><span><span className="dot brown" /> Chi</span></div>
            <div className="table-wrap"><table className="table"><thead><tr><th>Kỳ</th><th>Thu</th><th>Chi</th><th>Còn lại</th><th>Số giao dịch</th></tr></thead>
              <tbody>{[...sum].reverse().map((s) => <tr key={s.period_start}><td>{grain === 'month' ? monthLabel(s.period_start) : fmtDate(s.period_start)}</td>
                <td>{vnd(s.income)}</td><td>{vnd(s.expense)}</td><td style={{ color: s.net < 0 ? 'var(--red)' : undefined }}>{vnd(s.net)}</td><td>{s.tx_count}</td></tr>)}</tbody></table></div>
          </>
        )}
      </section>
      <div className="grid grid-2">
        <section className="card">
          <h2>Chi theo danh mục</h2>
          {cats.length === 0 ? <p className="faint">Chưa có khoản chi.</p> : <ul className="list">{cats.map((c) => (
            <li key={c.category_id ?? 'x'} style={{ display: 'block' }}><div className="row"><span>{c.icon} {c.name}</span><span className="spacer" />
              <b>{vnd(c.total)}</b><span className="faint">{Math.round((c.total / tot.e) * 100)}%</span></div><HBar value={c.total} max={maxCat} /></li>))}</ul>}
        </section>
        <section className="card">
          <div className="card-head"><h2>So sánh tháng</h2>
            <select value={month} onChange={(e) => setMonth(e.target.value)} style={{ width: 'auto' }} aria-label="Tháng so sánh">
              {Array.from({ length: 12 }, (_, i) => addMonths(monthStart(todayVN()), -i)).map((m) => <option key={m} value={m}>{monthLabel(m)}</option>)}</select></div>
          <p className="faint">So với trung bình 3 tháng trước. ⚠ = tăng trên 30% và trên 200.000 đ.</p>
          {cmp.length === 0 ? <p className="faint">Chưa có dữ liệu.</p> : (
            <div className="table-wrap"><table className="table"><thead><tr><th>Danh mục</th><th>Tháng này</th><th>Tháng trước</th><th>TB 3 tháng</th><th /></tr></thead>
              <tbody>{cmp.map((c) => <tr key={c.category_id ?? 'x'}><td>{c.icon} {c.name}</td><td><b>{vnd(c.this_month)}</b></td><td>{vnd(c.last_month)}</td><td>{vnd(c.avg_3m)}</td>
                <td>{c.is_spike ? <Badge tone="red">⚠ +{c.change_pct}%</Badge> : c.change_pct !== null ? <span className="faint">{c.change_pct > 0 ? '+' : ''}{c.change_pct}%</span> : ''}</td></tr>)}</tbody></table></div>
          )}
        </section>
      </div>
    </div>
  );
}

// =====================================================================
// Ngân sách
// =====================================================================
export function BudgetsTab({ refs, month }: { refs: Refs; month: string }) {
  const perms = usePerms();
  const toast = useToast();
  const [editing, setEditing] = useState<BudgetRow | 'new' | null>(null);
  const data = useLoad(async () => {
    const [status, rows] = await Promise.all([
      unwrap(finance().rpc('budget_status', { p_family: perms.familyId, p_month: month })) as Promise<BudgetStatus[]>,
      unwrap(finance().from('budgets').select('*').order('created_at')) as Promise<BudgetRow[]>,
    ]);
    return { status, rows };
  }, [month]);
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { status, rows } = data.data!;
  return (
    <section className="card">
      <div className="card-head"><h2>Ngân sách {monthLabel(month).toLowerCase()}</h2><button className="btn small" onClick={() => setEditing('new')}>+ Đặt ngân sách</button></div>
      {status.length === 0 ? <Empty icon="🎯">Chưa đặt ngân sách. Ví dụ: Ăn uống 6 triệu/tháng, hoặc tổng chi 20 triệu/tháng.</Empty> : (
        <ul className="list">{status.map((b) => {
          const pct = Math.round((b.spent / b.budget) * 100);
          const row = rows.find((r) => r.id === b.budget_id);
          return (
            <li key={b.budget_id} style={{ display: 'block' }}>
              <div className="row"><b>{b.icon} {b.name}</b><span className="spacer" /><span>{vnd(b.spent)} / {vnd(b.budget)}</span>
                {pct >= 100 ? <Badge tone="red">Vượt {vnd(b.spent - b.budget)}</Badge> : <Badge tone={pct >= 80 ? 'amber' : undefined}>Còn {vnd(b.budget - b.spent)}</Badge>}
                {row && <button className="btn ghost small" onClick={() => setEditing(row)}>Sửa</button>}</div>
              <HBar value={b.spent} max={b.budget} tone={pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok'} />
            </li>
          );
        })}</ul>
      )}
      {editing && <BudgetForm refs={refs} b={editing === 'new' ? null : editing} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); data.reload(); }} onDelete={async (id) => { try { await trash('finance.budgets', id); toast.ok('Đã xóa ngân sách'); setEditing(null); data.reload(); } catch (e) { toast.error(e); } }} />}
    </section>
  );
}

function BudgetForm({ refs, b, onClose, onSaved, onDelete }: { refs: Refs; b: BudgetRow | null; onClose: () => void; onSaved: () => void; onDelete: (id: string) => void }) {
  const perms = usePerms();
  const [cat, setCat] = useState(b?.category_id ?? '');
  const [amount, setAmount] = useState(b ? String(b.amount) : '');
  const [from, setFrom] = useState(b?.valid_from.slice(0, 7) ?? todayVN().slice(0, 7));
  const { busy, run } = useAction();
  return (
    <Modal title={b ? 'Sửa ngân sách' : 'Đặt ngân sách tháng'} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const row = { category_id: cat || null, amount: parseMoney(amount), valid_from: `${from}-01` };
        if (!row.amount) throw new Error('Số tiền chưa đúng');
        if (b) await unwrap(finance().from('budgets').update(row).eq('id', b.id));
        else await unwrap(finance().from('budgets').insert({ ...row, family_id: perms.familyId, created_by: perms.userId }));
        onSaved();
      }, 'Đã lưu ngân sách'); }}>
        <label className="field">Cho danh mục<select value={cat} onChange={(e) => setCat(e.target.value)}>
          <option value="">Tổng chi cả tháng</option>{refs.categories.filter((c) => c.kind === 'expense' && !c.archived).map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select></label>
        <MoneyInput label="Mỗi tháng tối đa" value={amount} onChange={setAmount} required />
        <label className="field">Áp dụng từ tháng<input type="month" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
        <div className="form-actions">{b && <button type="button" className="btn ghost" onClick={() => onDelete(b.id)}>Xóa</button>}
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

// =====================================================================
// Thu chi định kỳ
// =====================================================================
const FREQ: Record<string, string> = { weekly: 'tuần', monthly: 'tháng', yearly: 'năm' };

export function RecurringTab({ refs, onChanged }: { refs: Refs; onChanged: () => void }) {
  const toast = useToast();
  const [editing, setEditing] = useState<Recurring | 'new' | null>(null);
  const act = useAction();
  const list = useLoad(async () => (await unwrap(finance().from('recurring').select('*').order('next_due'))) as Recurring[], []);
  if (list.loading) return <Loading />;
  if (list.error) return <ErrorBox error={list.error} onRetry={list.reload} />;
  return (
    <section className="card">
      <div className="card-head"><h2>Thu chi định kỳ</h2><button className="btn small" onClick={() => setEditing('new')}>+ Thêm khoản định kỳ</button></div>
      <p className="faint">Ví dụ: tiền nhà, học phí, lương, tiền điện thoại trả trước. Chọn “tự ghi” hoặc “hỏi tôi trước khi ghi” — khoản cần xác nhận hiện ở Tổng quan và được nhắc trong Thông báo.</p>
      {(list.data ?? []).length === 0 ? <Empty icon="🔁">Chưa có khoản định kỳ.</Empty> : (
        <ul className="list">{list.data!.map((r) => (
          <li key={r.id}>
            <div className="grow" onClick={() => setEditing(r)} style={{ cursor: 'pointer' }}>
              <div className="title">{r.title} {!r.active && <Badge>Tạm dừng</Badge>}</div>
              <div className="faint">{KIND_LABEL[r.kind]} {vnd(r.amount)} · mỗi {r.every > 1 ? `${r.every} ` : ''}{FREQ[r.frequency]} · kỳ tới {fmtDate(r.next_due)} · {r.auto_create ? 'tự ghi' : 'hỏi trước khi ghi'}</div>
            </div>
            {r.active && r.next_due <= todayVN() && !r.auto_create && <button className="btn small" disabled={act.busy} onClick={() => act.run(async () => {
              await unwrap(finance().rpc('confirm_recurring', { p_id: r.id })); list.reload(); onChanged(); }, 'Đã ghi')}>Ghi kỳ này</button>}
          </li>
        ))}</ul>
      )}
      {editing && <RecurringForm refs={refs} r={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); list.reload(); }}
        onDelete={async (id) => { try { await trash('finance.recurring', id); toast.ok('Đã xóa'); setEditing(null); list.reload(); } catch (e) { toast.error(e); } }} />}
    </section>
  );
}

function RecurringForm({ refs, r, onClose, onSaved, onDelete }: { refs: Refs; r: Recurring | null; onClose: () => void; onSaved: () => void; onDelete: (id: string) => void }) {
  const perms = usePerms();
  const [f, setF] = useState({ kind: r?.kind ?? 'expense', title: r?.title ?? '', amount: r ? String(r.amount) : '', category_id: r?.category_id ?? '',
    account_id: r?.account_id ?? '', frequency: r?.frequency ?? 'monthly', every: r?.every ?? 1, next_due: r?.next_due ?? todayVN(), auto_create: r?.auto_create ?? false, active: r?.active ?? true });
  const set = (k: keyof typeof f, v: unknown) => setF((x) => ({ ...x, [k]: v }));
  const { busy, run } = useAction();
  return (
    <Modal title={r ? 'Sửa khoản định kỳ' : 'Thêm khoản định kỳ'} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const row = { ...f, amount: parseMoney(f.amount), category_id: f.category_id || null, account_id: f.account_id || null };
        if (!row.amount) throw new Error('Số tiền chưa đúng');
        if (r) await unwrap(finance().from('recurring').update(row).eq('id', r.id));
        else await unwrap(finance().from('recurring').insert({ ...row, family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId }));
        onSaved();
      }, 'Đã lưu'); }}>
        <div className="seg">{(['expense', 'income'] as const).map((k) => <button type="button" key={k} className={f.kind === k ? 'on' : ''} onClick={() => { set('kind', k); set('category_id', ''); }}>{KIND_LABEL[k]}</button>)}</div>
        <label className="field">Tên<input required maxLength={120} value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="Tiền nhà, Học phí bé, Lương…" /></label>
        <MoneyInput label="Số tiền mỗi kỳ" value={f.amount} onChange={(v) => set('amount', v)} required />
        <div className="form-grid">
          <label className="field">Danh mục<select value={f.category_id} onChange={(e) => set('category_id', e.target.value)}><option value="">—</option>
            {refs.categories.filter((c) => c.kind === f.kind && !c.archived).map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name}</option>)}</select></label>
          <label className="field">Tài khoản<select value={f.account_id} onChange={(e) => set('account_id', e.target.value)}><option value="">—</option>
            {refs.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          <label className="field">Lặp lại mỗi<div className="row"><input type="number" min={1} max={24} value={f.every} onChange={(e) => set('every', Number(e.target.value))} style={{ width: 70 }} />
            <select value={f.frequency} onChange={(e) => set('frequency', e.target.value)} style={{ flex: 1 }}><option value="weekly">tuần</option><option value="monthly">tháng</option><option value="yearly">năm</option></select></div></label>
          <label className="field">Kỳ tới<input type="date" required value={f.next_due} onChange={(e) => set('next_due', e.target.value)} /></label>
        </div>
        <label className="check"><input type="checkbox" checked={f.auto_create} onChange={(e) => set('auto_create', e.target.checked)} /> Tự ghi khi đến hạn (không hỏi lại)</label>
        <label className="check"><input type="checkbox" checked={f.active} onChange={(e) => set('active', e.target.checked)} /> Đang áp dụng</label>
        <div className="form-actions">{r && <button type="button" className="btn ghost" onClick={() => onDelete(r.id)}>Xóa</button>}
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

// =====================================================================
// Tiết kiệm, nợ, tài sản
// =====================================================================
const DEBT_LABEL = { borrowed: 'Mình đang nợ', lent: 'Cho mượn' } as const;
const ASSET_KIND: Record<string, string> = { nha_dat: 'Nhà đất', xe: 'Xe', vang: 'Vàng', tien_gui: 'Tiền gửi', dau_tu: 'Đầu tư', khac: 'Khác' };

export function SavingsTab({ refs }: { refs: Refs }) {
  const perms = usePerms();
  const toast = useToast();
  const [modal, setModal] = useState<null | { t: 'goal' } | { t: 'entry'; g: SavingsGoal } | { t: 'debt' } | { t: 'pay'; d: Debt; rem: number } | { t: 'asset'; a?: Asset }>(null);
  const data = useLoad(async () => {
    const [goals, entries, debts, payments, assets, worth] = await Promise.all([
      unwrap(finance().from('savings_goals').select('*').order('created_at')) as Promise<SavingsGoal[]>,
      unwrap(finance().from('goal_entries').select('*')) as Promise<GoalEntry[]>,
      unwrap(finance().from('debts').select('*').order('status').order('due_date')) as Promise<Debt[]>,
      unwrap(finance().from('debt_payments').select('*').order('paid_on', { ascending: false })) as Promise<DebtPayment[]>,
      unwrap(finance().from('assets').select('*').order('value', { ascending: false })) as Promise<Asset[]>,
      unwrap(finance().rpc('net_worth', { p_family: perms.familyId })) as Promise<NetWorth[] | NetWorth>,
    ]);
    return { goals, entries, debts, payments, assets, worth: Array.isArray(worth) ? worth[0] : worth };
  }, []);
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { goals, entries, debts, payments, assets, worth } = data.data!;
  const saved = (id: string) => entries.filter((e) => e.goal_id === id).reduce((s, e) => s + e.amount, 0);
  const paid = (id: string) => payments.filter((p) => p.debt_id === id).reduce((s, p) => s + p.amount, 0);
  const done = () => { setModal(null); data.reload(); };
  return (
    <div className="stack">
      {worth && (
        <section className="card">
          <h2>Tài sản ròng</h2>
          <div className="grid grid-3">
            <div className="stat"><span className="faint">Tiền trong tài khoản</span><b>{vnd(worth.accounts)}</b></div>
            <div className="stat"><span className="faint">Tài sản khác</span><b>{vnd(worth.assets)}</b></div>
            <div className="stat"><span className="faint">Đang nợ / Cho mượn</span><b>−{vnd(worth.debts_owed)} / +{vnd(worth.loans_receivable)}</b></div>
          </div>
          <p style={{ marginTop: 10 }}>Tài sản ròng: <b style={{ fontSize: '1.2rem', color: 'var(--brown-dark)' }}>{vnd(worth.net)}</b> <span className="faint">(chỉ tính phần bạn được xem)</span></p>
        </section>
      )}
      <section className="card">
        <div className="card-head"><h2>Mục tiêu tiết kiệm</h2><button className="btn small" onClick={() => setModal({ t: 'goal' })}>+ Mục tiêu</button></div>
        {goals.length === 0 ? <p className="faint">Ví dụ: Quỹ học cho bé 100 triệu, Du lịch Đà Lạt 15 triệu.</p> : (
          <ul className="list">{goals.map((g) => { const s = saved(g.id); return (
            <li key={g.id} style={{ display: 'block' }}>
              <div className="row"><b>{g.name}</b><span className="spacer" /><span>{vnd(s)} / {vnd(g.target_amount)}</span>
                {s >= g.target_amount && <Badge tone="green">Đạt</Badge>}
                <button className="btn small secondary" onClick={() => setModal({ t: 'entry', g })}>+ Góp / rút</button>
                <button className="btn small ghost" onClick={async () => { try { await trash('finance.savings_goals', g.id); data.reload(); } catch (e) { toast.error(e); } }}>Xóa</button></div>
              <HBar value={s} max={g.target_amount} />
              {g.target_date && <div className="faint">Hạn {fmtDate(g.target_date)}</div>}
            </li>); })}</ul>
        )}
      </section>
      <section className="card">
        <div className="card-head"><h2>Nợ & cho mượn</h2><button className="btn small" onClick={() => setModal({ t: 'debt' })}>+ Khoản nợ</button></div>
        {debts.length === 0 ? <p className="faint">Chưa có khoản nợ nào.</p> : (
          <ul className="list">{debts.map((d) => { const rem = d.principal - paid(d.id); return (
            <li key={d.id}>
              <div className="grow"><div className="title">{DEBT_LABEL[d.direction]}: {d.counterparty} {d.status === 'closed' && <Badge tone="green">Đã xong</Badge>}</div>
                <div className="faint">Gốc {vnd(d.principal)} · còn {vnd(rem)}{d.due_date ? ` · hạn ${fmtDate(d.due_date)}` : ''}{d.note ? ` · ${d.note}` : ''}</div></div>
              {d.status === 'open' && <button className="btn small secondary" onClick={() => setModal({ t: 'pay', d, rem })}>{d.direction === 'borrowed' ? 'Ghi trả' : 'Ghi thu'}</button>}
            </li>); })}</ul>
        )}
      </section>
      <section className="card">
        <div className="card-head"><h2>Tài sản gia đình</h2><button className="btn small" onClick={() => setModal({ t: 'asset' })}>+ Tài sản</button></div>
        <p className="faint">Ghi giá trị ước tính (nhà, xe, vàng, tiền gửi…). Mỗi lần cập nhật giá, giá cũ được lưu trong lịch sử. Mặc định chỉ quản trị viên xem.</p>
        {assets.length === 0 ? <p className="faint">Chưa có.</p> : (
          <ul className="list">{assets.map((a) => (
            <li key={a.id} onClick={() => setModal({ t: 'asset', a })} style={{ cursor: 'pointer' }}><div className="grow"><div className="title">{a.name}</div>
              <div className="faint">{ASSET_KIND[a.kind]} · định giá {fmtDate(a.valued_on)}</div></div><b>{vnd(a.value)}</b></li>))}</ul>
        )}
      </section>

      {modal?.t === 'goal' && <SimpleForm title="Mục tiêu tiết kiệm" fields={[['name', 'Tên mục tiêu', 'text'], ['target_amount', 'Số tiền cần', 'money'], ['target_date', 'Hạn (không bắt buộc)', 'date']]}
        onClose={() => setModal(null)} onSubmit={async (v) => { await unwrap(finance().from('savings_goals').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId,
          name: v.name, target_amount: parseMoney(v.target_amount), target_date: v.target_date || null })); done(); }} />}
      {modal?.t === 'entry' && <SimpleForm title={`Góp / rút · ${modal.g.name}`} fields={[['amount', 'Số tiền góp (rút ra thì gõ số âm, vd -500k)', 'text'], ['entry_date', 'Ngày', 'date'], ['note', 'Ghi chú', 'text']]}
        onClose={() => setModal(null)} onSubmit={async (v) => {
          const neg = v.amount.trim().startsWith('-'); const n = parseMoney(v.amount.replace('-', ''));
          if (!n) throw new Error('Số tiền chưa đúng');
          await unwrap(finance().from('goal_entries').insert({ family_id: perms.familyId, goal_id: modal.g.id, amount: neg ? -n : n, entry_date: v.entry_date || todayVN(), note: v.note || null, created_by: perms.userId }));
          done(); }} />}
      {modal?.t === 'debt' && <DebtForm refs={refs} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.t === 'pay' && <SimpleForm title={`${modal.d.direction === 'borrowed' ? 'Trả nợ' : 'Thu nợ'} · ${modal.d.counterparty} (còn ${vnd(modal.rem)})`}
        fields={[['amount', 'Số tiền', 'money'], ['paid_on', 'Ngày', 'date'], ['account', 'Ghi vào tài khoản (tạo khoản thu/chi)', 'account'], ['note', 'Ghi chú', 'text']]} refs={refs}
        onClose={() => setModal(null)} onSubmit={async (v) => { await unwrap(finance().rpc('record_debt_payment', { p_debt: modal.d.id, p_amount: parseMoney(v.amount),
          p_paid_on: v.paid_on || todayVN(), p_account: v.account || null, p_note: v.note || null })); done(); }} />}
      {modal?.t === 'asset' && <SimpleForm title={modal.a ? `Cập nhật · ${modal.a.name}` : 'Thêm tài sản'} initial={modal.a ? { name: modal.a.name, kind: modal.a.kind, value: String(modal.a.value), valued_on: todayVN(), note: modal.a.note ?? '' } : { kind: 'khac', valued_on: todayVN() }}
        fields={[['name', 'Tên', 'text'], ['kind', 'Loại', 'asset_kind'], ['value', 'Giá trị ước tính', 'money'], ['valued_on', 'Ngày định giá', 'date'], ['note', 'Ghi chú', 'text']]}
        onClose={() => setModal(null)} onDelete={modal.a ? async () => { await trash('finance.assets', modal.a!.id); done(); } : undefined}
        onSubmit={async (v) => { const row = { name: v.name, kind: v.kind, value: parseMoney(v.value) ?? 0, valued_on: v.valued_on, note: v.note || null };
          if (modal.a) await unwrap(finance().from('assets').update(row).eq('id', modal.a.id));
          else await unwrap(finance().from('assets').insert({ ...row, family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId }));
          done(); }} />}
    </div>
  );
}

type FieldKind = 'text' | 'money' | 'date' | 'account' | 'asset_kind';
function SimpleForm({ title, fields, initial, refs, onClose, onSubmit, onDelete }: { title: string; fields: [string, string, FieldKind][]; initial?: Record<string, string>; refs?: Refs;
  onClose: () => void; onSubmit: (v: Record<string, string>) => Promise<void>; onDelete?: () => Promise<void> }) {
  const [v, setV] = useState<Record<string, string>>(initial ?? {});
  const { busy, run } = useAction();
  return (
    <Modal title={title} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(() => onSubmit(v), 'Đã lưu'); }}>
        {fields.map(([k, label, kind]) => kind === 'money' ? <MoneyInput key={k} label={label} value={v[k] ?? ''} onChange={(x) => setV({ ...v, [k]: x })} required />
          : kind === 'account' ? <label key={k} className="field">{label}<select value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })}>
            <option value="">Không ghi vào thu chi</option>{refs?.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
          : kind === 'asset_kind' ? <label key={k} className="field">{label}<select value={v[k] ?? 'khac'} onChange={(e) => setV({ ...v, [k]: e.target.value })}>
            {Object.entries(ASSET_KIND).map(([a, l]) => <option key={a} value={a}>{l}</option>)}</select></label>
          : <label key={k} className="field">{label}<input type={kind} required={k === 'name' || k === 'amount'} value={v[k] ?? ''} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>)}
        <div className="form-actions">{onDelete && <button type="button" className="btn ghost" onClick={() => void run(onDelete, 'Đã xóa')}>Xóa</button>}
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

function DebtForm({ refs, onClose, onSaved }: { refs: Refs; onClose: () => void; onSaved: () => void }) {
  const perms = usePerms();
  const [f, setF] = useState({ direction: 'borrowed' as 'borrowed' | 'lent', counterparty: '', principal: '', start_date: todayVN(), due_date: '', note: '', account: '' });
  const { busy, run } = useAction();
  return (
    <Modal title="Khoản nợ / cho mượn" onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const principal = parseMoney(f.principal); if (!principal) throw new Error('Số tiền chưa đúng');
        const debt = await unwrap(finance().from('debts').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId, direction: f.direction,
          counterparty: f.counterparty, principal, start_date: f.start_date, due_date: f.due_date || null, note: f.note || null }).select('id').single()) as { id: string };
        if (f.account) {   // Ghi luôn tiền vào/ra tài khoản lúc vay / cho mượn
          const cat = refs.categories.find((c) => c.system_key === (f.direction === 'borrowed' ? 'vay' : 'cho_muon'));
          await unwrap(finance().from('transactions').insert({ family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId,
            kind: f.direction === 'borrowed' ? 'income' : 'expense', amount: principal, occurred_on: f.start_date, account_id: f.account, category_id: cat?.id ?? null,
            counterparty: f.counterparty, note: `${f.direction === 'borrowed' ? 'Vay' : 'Cho mượn'} ${f.counterparty}`, source: 'debt', source_ref: debt.id }));
        }
        onSaved();
      }, 'Đã lưu'); }}>
        <div className="seg">{(['borrowed', 'lent'] as const).map((k) => <button type="button" key={k} className={f.direction === k ? 'on' : ''} onClick={() => setF({ ...f, direction: k })}>{DEBT_LABEL[k]}</button>)}</div>
        <label className="field">{f.direction === 'borrowed' ? 'Nợ ai' : 'Cho ai mượn'}<input required maxLength={120} value={f.counterparty} onChange={(e) => setF({ ...f, counterparty: e.target.value })} /></label>
        <MoneyInput label="Số tiền gốc" value={f.principal} onChange={(v) => setF({ ...f, principal: v })} required />
        <div className="form-grid">
          <label className="field">Ngày<input type="date" value={f.start_date} onChange={(e) => setF({ ...f, start_date: e.target.value })} /></label>
          <label className="field">Hạn trả<input type="date" value={f.due_date} onChange={(e) => setF({ ...f, due_date: e.target.value })} /></label>
        </div>
        <label className="field">Ghi luôn vào thu chi<select value={f.account} onChange={(e) => setF({ ...f, account: e.target.value })}>
          <option value="">Không</option>{refs.accounts.filter((a) => !a.archived).map((a) => <option key={a.id} value={a.id}>{f.direction === 'borrowed' ? 'Tiền vào' : 'Tiền ra từ'} {a.name}</option>)}</select></label>
        <label className="field">Ghi chú<input maxLength={1000} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

// =====================================================================
// Tài khoản & danh mục
// =====================================================================
export function AccountsTab({ refs, onChanged }: { refs: Refs; onChanged: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [acc, setAcc] = useState<Account | 'new' | null>(null);
  const [cat, setCat] = useState<Category | 'new' | null>(null);
  const [del, setDel] = useState<Account | null>(null);
  return (
    <div className="grid grid-2">
      <section className="card">
        <div className="card-head"><h2>Tài khoản</h2><button className="btn small" onClick={() => setAcc('new')}>+ Tài khoản</button></div>
        {refs.accounts.length === 0 ? <p className="faint">Ví dụ: Tiền mặt, Vietcombank, MoMo, Thẻ tín dụng.</p> : (
          <ul className="list">{refs.accounts.map((a) => (
            <li key={a.id}><div className="grow"><div className="title">{a.name} {a.archived && <Badge>Ẩn</Badge>}{a.visibility === 'private' && <Badge>Riêng tư</Badge>}</div>
              <div className="faint">{ACCOUNT_KIND[a.kind]} · số dư ban đầu {vnd(a.opening_balance)}</div></div>
              <button className="btn small ghost" onClick={() => setAcc(a)}>Sửa</button></li>))}</ul>
        )}
      </section>
      <section className="card">
        <div className="card-head"><h2>Danh mục</h2><button className="btn small" onClick={() => setCat('new')}>+ Danh mục</button></div>
        {(['expense', 'income'] as const).map((k) => (
          <div key={k}><div className="list-date">{k === 'expense' ? 'Chi' : 'Thu'}</div>
            <div className="chips">{refs.categories.filter((c) => c.kind === k).map((c) => (
              <button key={c.id} className={`chip ${c.archived ? 'off' : ''}`} onClick={() => setCat(c)}>{c.icon} {c.name}</button>))}</div></div>
        ))}
      </section>
      {acc && <AccountForm a={acc === 'new' ? null : acc} onClose={() => setAcc(null)} onSaved={() => { setAcc(null); onChanged(); }} onDelete={(a) => { setAcc(null); setDel(a); }} familyId={perms.familyId} userId={perms.userId} />}
      {cat && <CategoryForm c={cat === 'new' ? null : cat} onClose={() => setCat(null)} onSaved={() => { setCat(null); onChanged(); }} familyId={perms.familyId} userId={perms.userId} />}
      {del && <Confirm title={`Xóa tài khoản ${del.name}?`} danger confirmText="Chuyển vào thùng rác" onClose={() => setDel(null)} onConfirm={async () => {
        try { await trash('finance.accounts', del.id); toast.ok('Đã xóa'); setDel(null); onChanged(); } catch (e) { toast.error(e); } }}>
        Giao dịch cũ vẫn giữ nguyên. Nếu chỉ muốn ngừng dùng, hãy chọn <b>Ẩn</b> thay vì xóa.</Confirm>}
    </div>
  );
}

function AccountForm({ a, onClose, onSaved, onDelete, familyId, userId }: { a: Account | null; onClose: () => void; onSaved: () => void; onDelete: (a: Account) => void; familyId: string; userId: string }) {
  const [f, setF] = useState({ name: a?.name ?? '', kind: a?.kind ?? 'cash', opening: a ? String(a.opening_balance) : '0', visibility: a?.visibility ?? 'family', archived: a?.archived ?? false });
  const { busy, run } = useAction();
  return (
    <Modal title={a ? 'Sửa tài khoản' : 'Thêm tài khoản'} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const opening = f.opening.trim() === '0' ? 0 : parseMoney(f.opening.replace('-', ''));
        if (opening === null) throw new Error('Số dư ban đầu chưa đúng');
        const row = { name: f.name, kind: f.kind, opening_balance: f.opening.trim().startsWith('-') ? -opening : opening, visibility: f.visibility, archived: f.archived };
        if (a) await unwrap(finance().from('accounts').update(row).eq('id', a.id));
        else await unwrap(finance().from('accounts').insert({ ...row, family_id: familyId, owner_id: userId, created_by: userId }));
        onSaved();
      }, 'Đã lưu'); }}>
        <label className="field">Tên<input required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        <label className="field">Loại<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Account['kind'] })}>
          {Object.entries(ACCOUNT_KIND).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
        <MoneyInput label="Số dư ban đầu (thẻ tín dụng đang nợ: gõ số âm)" value={f.opening} onChange={(v) => setF({ ...f, opening: v })} />
        <label className="field">Ai được xem<select value={f.visibility} onChange={(e) => setF({ ...f, visibility: e.target.value as Account['visibility'] })}>
          <option value="family">Cả nhà</option><option value="admins">Chỉ quản trị viên</option><option value="private">Riêng tư</option></select></label>
        {a && <label className="check"><input type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} /> Ẩn (ngừng dùng)</label>}
        <div className="form-actions">{a && <button type="button" className="btn ghost" onClick={() => onDelete(a)}>Xóa</button>}
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

function CategoryForm({ c, onClose, onSaved, familyId, userId }: { c: Category | null; onClose: () => void; onSaved: () => void; familyId: string; userId: string }) {
  const [f, setF] = useState({ kind: c?.kind ?? 'expense', name: c?.name ?? '', icon: c?.icon ?? '•', archived: c?.archived ?? false });
  const { busy, run } = useAction();
  return (
    <Modal title={c ? 'Sửa danh mục' : 'Thêm danh mục'} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        if (c) await unwrap(finance().from('categories').update({ name: f.name, icon: f.icon, archived: f.archived }).eq('id', c.id));
        else await unwrap(finance().from('categories').insert({ family_id: familyId, kind: f.kind, name: f.name, icon: f.icon, created_by: userId, sort_order: 50 }));
        onSaved();
      }, 'Đã lưu'); }}>
        {!c && <div className="seg">{(['expense', 'income'] as const).map((k) => <button type="button" key={k} className={f.kind === k ? 'on' : ''} onClick={() => setF({ ...f, kind: k })}>{KIND_LABEL[k]}</button>)}</div>}
        <div className="form-grid">
          <label className="field">Biểu tượng<input maxLength={4} value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} /></label>
          <label className="field">Tên<input required maxLength={60} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
        </div>
        {c && <label className="check"><input type="checkbox" checked={f.archived} onChange={(e) => setF({ ...f, archived: e.target.checked })} /> Ẩn danh mục (giao dịch cũ giữ nguyên)</label>}
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}
