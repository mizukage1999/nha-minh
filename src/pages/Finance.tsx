// MODULE 02 — Tài chính gia đình: tổng quan tháng, ghi thu chi nhanh (cả khi mất mạng), danh sách giao dịch.
import { store } from '../lib/store';
import { ImportTab } from './FinanceImport';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { ACCEPT_IMAGES, fileUrl, uploadDocument } from '../lib/files';
import { fmtDate, fold, todayVN } from '../lib/format';
import { addMonths, monthEnd, monthLabel, monthStart, parseMoney, vnd } from '../lib/money';
import { enqueue, isNetworkError, useOutbox } from '../lib/offline';
import { Link, currentSearch, replaceUrl } from '../lib/router';
import { core, finance, people } from '../lib/supabase';
import type { Account, AccountBalance, BudgetStatus, Category, CategoryTotal, Person, Recurring, Transaction, Visibility } from '../lib/types';
import { HBar } from '../ui/charts';
import { Badge, Confirm, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, useToast , VisibilitySelect } from '../ui/kit';
import { ShareButton } from '../ui/ShareDialog';
import { AccountsTab, BudgetsTab, RecurringTab, ReportsTab, SavingsTab } from './FinanceTabs';

interface Overview { income: number; expense: number; by_category: { name: string; total: number }[]; budget: { budget: number; spent: number; overall: boolean } | null }

export const KIND_LABEL = { expense: 'Chi', income: 'Thu', transfer: 'Chuyển' } as const;
export const ACCOUNT_KIND: Record<string, string> = { cash: 'Tiền mặt', bank: 'Ngân hàng', ewallet: 'Ví điện tử', credit: 'Thẻ tín dụng', savings: 'Tiết kiệm', other: 'Khác' };

// ---------------------------------------------------------------------
// Dữ liệu tham chiếu dùng chung
// ---------------------------------------------------------------------
export interface Refs {
  accounts: Account[]; categories: Category[]; persons: Pick<Person, 'id' | 'full_name' | 'nickname'>[];
  members: { user_id: string; display_name: string }[];
  cat: Record<string, Category>; acc: Record<string, Account>; member: Record<string, string>;
}
export function useFinanceRefs() {
  return useLoad<Refs>(async () => {
    const [accounts, categories, persons, members] = await Promise.all([
      unwrap(finance().from('accounts').select('*').order('sort_order').order('name')) as Promise<Account[]>,
      unwrap(finance().from('categories').select('*').order('sort_order').order('name')) as Promise<Category[]>,
      unwrap(people().from('persons').select('id, full_name, nickname').order('sort_order')) as Promise<Pick<Person, 'id' | 'full_name' | 'nickname'>[]>,
      unwrap(core().from('memberships').select('user_id, display_name').eq('status', 'active')) as Promise<{ user_id: string; display_name: string }[]>,
    ]);
    return { accounts, categories, persons, members,
      cat: Object.fromEntries(categories.map((c) => [c.id, c])), acc: Object.fromEntries(accounts.map((a) => [a.id, a])),
      member: Object.fromEntries(members.map((m) => [m.user_id, m.display_name])) };
  }, []);
}

// ---------------------------------------------------------------------
// Form ghi thu chi nhanh
// ---------------------------------------------------------------------
const LAST_ACCOUNT = 'nm-last-account';

export function TransactionForm({ refs, tx, onClose, onSaved }: { refs: Refs; tx?: Transaction; onClose: () => void; onSaved: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const [kind, setKind] = useState<Transaction['kind']>(tx?.kind ?? 'expense');
  const [amountText, setAmountText] = useState(tx ? String(tx.amount) : '');
  const [categoryId, setCategoryId] = useState<string | null>(tx?.category_id ?? null);
  const [accountId, setAccountId] = useState<string>(tx?.account_id ?? store.get(LAST_ACCOUNT) ?? refs.accounts.find((a) => !a.archived)?.id ?? '');
  const [toAccountId, setToAccountId] = useState<string>(tx?.to_account_id ?? '');
  const [date, setDate] = useState(tx?.occurred_on ?? todayVN());
  const [note, setNote] = useState(tx?.note ?? '');
  const [personId, setPersonId] = useState(tx?.person_id ?? '');
  const [paidBy, setPaidBy] = useState(tx?.paid_by ?? perms.userId);
  const [visibility, setVisibility] = useState<Visibility>(tx?.visibility ?? 'adults');
  const [receipt, setReceipt] = useState<File | null>(null);
  const [suggested, setSuggested] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const amount = parseMoney(amountText);
  const cats = refs.categories.filter((c) => c.kind === kind && !c.archived);
  const accounts = refs.accounts.filter((a) => !a.archived);

  // Gợi ý danh mục từ ghi chú (dựa vào các khoản đã ghi trước đây, không dùng AI)
  useEffect(() => {
    if (kind === 'transfer' || note.trim().length < 2) { setSuggested([]); return; }
    const t = setTimeout(() => {
      finance().rpc('suggest_category', { p_family: perms.familyId, p_note: note, p_kind: kind })
        .then(({ data }) => setSuggested(((data ?? []) as { category_id: string }[]).map((r) => r.category_id)), () => {});
    }, 350);
    return () => clearTimeout(t);
  }, [note, kind, perms.familyId]);
  useEffect(() => { if (!categoryId && suggested[0]) setCategoryId(suggested[0]); }, [suggested]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (categoryId && refs.cat[categoryId]?.kind !== kind) setCategoryId(null); }, [kind]);   // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!amount) { toast.error('Số tiền chưa đúng. Ví dụ: 45000, 45k, 1tr2'); return; }
    if (kind === 'transfer' && (!accountId || !toAccountId || accountId === toAccountId)) { toast.error('Chọn 2 tài khoản khác nhau để chuyển'); return; }
    setBusy(true);
    const payload: Record<string, unknown> = {
      family_id: perms.familyId, kind, amount, occurred_on: date, account_id: accountId || null,
      to_account_id: kind === 'transfer' ? toAccountId : null, category_id: kind === 'transfer' ? null : categoryId,
      note: note.trim() || null, person_id: personId || null, paid_by: paidBy || null, visibility,
    };
    try {
      if (accountId) store.set(LAST_ACCOUNT, accountId);
      if (tx) {
        if (receipt) payload.receipt_file_id = await uploadDocument(perms.familyId, receipt, visibility);
        await unwrap(finance().from('transactions').update(payload).eq('id', tx.id));
        toast.ok('Đã lưu');
      } else {
        const client_op_id = crypto.randomUUID();
        try {
          if (receipt) payload.receipt_file_id = await uploadDocument(perms.familyId, receipt, visibility);
          await unwrap(finance().from('transactions').insert({ ...payload, owner_id: perms.userId, created_by: perms.userId, client_op_id }));
          toast.ok(`Đã ghi ${KIND_LABEL[kind].toLowerCase()} ${vnd(amount)}`);
        } catch (err) {
          if (!isNetworkError(err)) throw err;
          await enqueue({ client_op_id, kind: 'insert_transaction', queued_at: new Date().toISOString(),
            payload: { ...payload, owner_id: perms.userId, created_by: perms.userId } });
          toast.ok('Đang mất mạng — đã lưu tạm trên máy, sẽ tự đồng bộ khi có mạng' + (receipt ? ' (ảnh hóa đơn cần gắn lại sau)' : ''));
        }
      }
      onSaved();
    } catch (err) { toast.error(err); } finally { setBusy(false); }
  };

  const ordered = [...suggested.map((id) => refs.cat[id]).filter(Boolean), ...cats.filter((c) => !suggested.includes(c.id))];
  return (
    <Modal title={tx ? 'Sửa giao dịch' : 'Ghi thu chi'} onClose={onClose}>
      <form className="stack" onSubmit={submit}>
        <div className="seg" role="radiogroup" aria-label="Loại">
          {(['expense', 'income', 'transfer'] as const).map((k) => (
            <button type="button" key={k} role="radio" aria-checked={kind === k} className={kind === k ? 'on' : ''} onClick={() => setKind(k)}>
              {k === 'expense' ? '− Chi' : k === 'income' ? '+ Thu' : '⇄ Chuyển'}</button>
          ))}
        </div>
        <label className="field">Số tiền<span className="hint">Gõ nhanh: 45k · 1tr2 · 1,5 triệu · 45000</span>
          <input className="money-input" inputMode="text" autoFocus={!tx} required value={amountText} onChange={(e) => setAmountText(e.target.value)} placeholder="0" />
          <span className={amount ? 'money-preview' : 'hint'}>{amountText ? (amount ? vnd(amount) : 'Chưa hiểu số tiền này') : ' '}</span>
        </label>
        <label className="field">Ghi chú<input maxLength={500} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'expense' ? 'Ví dụ: phở sáng, sữa cho bé' : ''} /></label>
        {kind !== 'transfer' && (
          <div className="field">Danh mục{suggested.length > 0 && <span className="hint">Gợi ý theo các lần ghi trước được đưa lên đầu</span>}
            <div className="chips">
              {ordered.map((c) => (
                <button type="button" key={c.id} className={`chip ${categoryId === c.id ? 'on' : ''}`} onClick={() => setCategoryId(categoryId === c.id ? null : c.id)}>
                  <span aria-hidden>{c.icon}</span> {c.name}{suggested.includes(c.id) && categoryId !== c.id ? ' ★' : ''}</button>
              ))}
            </div>
          </div>
        )}
        <div className="form-grid">
          <label className="field">{kind === 'transfer' ? 'Từ tài khoản' : 'Tài khoản'}
            <select value={accountId} onChange={(e) => setAccountId(e.target.value)} required={kind === 'transfer'}>
              <option value="">— Không chọn —</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select></label>
          {kind === 'transfer' && <label className="field">Đến tài khoản<select required value={toAccountId} onChange={(e) => setToAccountId(e.target.value)}>
            <option value="">— Chọn —</option>{accounts.filter((a) => a.id !== accountId).map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>}
          <label className="field">Ngày<input type="date" required value={date} max={addMonths(monthStart(todayVN()), 12)} onChange={(e) => setDate(e.target.value)} /></label>
          {kind !== 'transfer' && <label className="field">{kind === 'expense' ? 'Ai chi' : 'Ai nhận'}<select value={paidBy ?? ''} onChange={(e) => setPaidBy(e.target.value)}>
            <option value="">—</option>{refs.members.map((m) => <option key={m.user_id} value={m.user_id}>{m.display_name}</option>)}</select></label>}
          {kind === 'expense' && <label className="field">Chi cho ai<span className="hint">Ví dụ: cho bé, cho ông bà</span>
            <select value={personId} onChange={(e) => setPersonId(e.target.value)}>
              <option value="">— Chung cả nhà —</option>{refs.persons.map((p) => <option key={p.id} value={p.id}>{p.nickname ?? p.full_name}</option>)}</select></label>}
          <VisibilitySelect value={visibility} onChange={(x) => setVisibility(x as Visibility)} />
        </div>
        <label className="field">Ảnh hóa đơn<span className="hint">Không bắt buộc. Bản gốc được giữ nguyên.</span>
          <input type="file" accept={`${ACCEPT_IMAGES},application/pdf`} onChange={(e) => setReceipt(e.target.files?.[0] ?? null)} /></label>
        <div className="form-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button>
          <button className="btn" disabled={busy || !amount}>{busy ? <Spinner /> : tx ? 'Lưu' : `Ghi ${amount ? vnd(amount) : ''}`}</button>
        </div>
      </form>
    </Modal>
  );
}

// ---------------------------------------------------------------------
// Trang Tài chính
// ---------------------------------------------------------------------
type Tab = 'overview' | 'list' | 'reports' | 'budgets' | 'recurring' | 'savings' | 'accounts' | 'import';
const TABS: [Tab, string][] = [['overview', 'Tổng quan'], ['list', 'Giao dịch'], ['reports', 'Báo cáo'], ['budgets', 'Ngân sách'],
  ['recurring', 'Định kỳ'], ['savings', 'Tiết kiệm, nợ, tài sản'], ['accounts', 'Tài khoản & danh mục'], ['import', 'Nhập sao kê']];

export function FinancePage() {
  const perms = usePerms();
  const [tab, setTab] = useState<Tab>(() => (new URLSearchParams(currentSearch()).get('tab') as Tab) || 'overview');
  const [month, setMonth] = useState(monthStart(todayVN()));
  const [adding, setAdding] = useState(() => new URLSearchParams(currentSearch()).get('them') === '1');
  const [tick, setTick] = useState(0);
  const refs = useFinanceRefs();
  const outbox = useOutbox();

  if (!perms.canFinance) return <Empty icon="🔒">Bạn không có quyền xem tài chính gia đình.</Empty>;
  const detail = perms.can('finance', 'view');
  const canAdd = perms.can('finance', 'create');
  const tabs = TABS.filter(([k]) => k === 'overview' || k === 'list' || (k === 'import' ? canAdd : detail));
  const level = [detail ? 'Xem chi tiết' : 'Xem tổng quan', canAdd && 'Thêm giao dịch', perms.can('finance', 'edit') && 'Quản lý'].filter(Boolean).join(' · ');
  if (refs.loading) return <Loading />;
  if (refs.error) return <ErrorBox error={refs.error} onRetry={refs.reload} />;
  const r = refs.data!;
  const changed = () => { setTick((t) => t + 1); refs.reload(); };

  return (
    <div>
      <PageHead title="Tài chính gia đình" sub="Ghi thu chi thật nhanh, xem tiền đi đâu, tháng này còn bao nhiêu.">
        {canAdd && <button className="btn" onClick={() => setAdding(true)}>+ Ghi thu chi</button>}
      </PageHead>
      <p className="faint" style={{ margin: '-8px 0 12px', fontSize: '.85rem' }}>Quyền của bạn: <b>{level}</b>{!detail && ' — bạn thấy con số tổng và các khoản do chính mình ghi.'}</p>
      {outbox.items.length > 0 && (
        <div className="alert warn" style={{ marginBottom: 12 }}>
          {outbox.items.length} khoản đang chờ đồng bộ (ghi lúc mất mạng).
          {outbox.items.some((i) => i.last_error) && <> Có khoản lỗi: {outbox.items.find((i) => i.last_error)?.last_error}.</>}
          <button className="btn small secondary" style={{ marginLeft: 8 }} onClick={() => outbox.flush().then(changed)}>Đồng bộ ngay</button>
        </div>
      )}
      {r.accounts.length === 0 && detail && (
        <div className="alert info" style={{ marginBottom: 12 }}>Bắt đầu bằng việc tạo tài khoản (Tiền mặt, Ngân hàng, Ví MoMo…) ở tab <b>Tài khoản & danh mục</b> để theo dõi số dư.</div>
      )}
      <div className="tabs" role="tablist">
        {tabs.map(([k, l]) => <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? 'active' : ''} onClick={() => setTab(k)}>{l}</button>)}
      </div>
      {(tab === 'overview' || tab === 'list' || tab === 'budgets') && (
        <div className="row" style={{ marginBottom: 12 }}>
          <button className="btn ghost small" onClick={() => setMonth(addMonths(month, -1))} aria-label="Tháng trước">‹</button>
          <b style={{ minWidth: 130, textAlign: 'center' }}>{monthLabel(month)}</b>
          <button className="btn ghost small" onClick={() => setMonth(addMonths(month, 1))} aria-label="Tháng sau">›</button>
          {month !== monthStart(todayVN()) && <button className="btn ghost small" onClick={() => setMonth(monthStart(todayVN()))}>Tháng này</button>}
        </div>
      )}
      {tab === 'overview' && <Overview key={tick} refs={r} month={month} onChanged={changed} />}
      {tab === 'list' && <TransactionList key={tick} refs={r} month={month} onChanged={changed} />}
      {tab === 'reports' && <ReportsTab refs={r} />}
      {tab === 'budgets' && <BudgetsTab key={tick} refs={r} month={month} />}
      {tab === 'recurring' && <RecurringTab key={tick} refs={r} onChanged={changed} />}
      {tab === 'savings' && <SavingsTab refs={r} />}
      {tab === 'accounts' && <AccountsTab refs={r} onChanged={changed} />}
      {tab === 'import' && <ImportTab refs={r} onChanged={changed} />}
      {canAdd && <button className="fab" onClick={() => setAdding(true)} aria-label="Ghi thu chi">＋</button>}
      {adding && <TransactionForm refs={r} onClose={() => { setAdding(false); replaceUrl('/tai-chinh'); }} onSaved={() => { setAdding(false); changed(); }} />}
    </div>
  );
}

function Overview({ refs, month, onChanged }: { refs: Refs; month: string; onChanged: () => void }) {
  const perms = usePerms();
  const act = useAction();
  const detail = perms.can('finance', 'view');
  const data = useLoad(async () => {
    // Con số tổng luôn lấy từ finance.overview (database chỉ cộng khoản mình được phép, không cộng khoản riêng tư của người khác).
    const none = <T,>(v: T) => Promise.resolve(v);
    const [ov, cats, balances, budgets, due, recent] = await Promise.all([
      unwrap(finance().rpc('overview', { p_family: perms.familyId, p_month: month })) as Promise<Overview>,
      detail ? unwrap(finance().rpc('by_category', { p_family: perms.familyId, p_from: month, p_to: monthEnd(month), p_kind: 'expense' })) as Promise<CategoryTotal[]> : none([] as CategoryTotal[]),
      detail ? unwrap(finance().rpc('account_balances', { p_family: perms.familyId })) as Promise<AccountBalance[]> : none([] as AccountBalance[]),
      detail ? unwrap(finance().rpc('budget_status', { p_family: perms.familyId, p_month: month })) as Promise<BudgetStatus[]> : none([] as BudgetStatus[]),
      detail ? unwrap(finance().from('recurring').select('*').eq('active', true).eq('auto_create', false).lte('next_due', todayVN()).order('next_due')) as Promise<Recurring[]> : none([] as Recurring[]),
      unwrap(finance().from('transactions').select('*').gte('occurred_on', month).lte('occurred_on', monthEnd(month))
        .order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(8)) as Promise<Transaction[]>,
    ]);
    const s = { income: Number(ov.income), expense: Number(ov.expense), net: Number(ov.income) - Number(ov.expense), tx_count: 0 };
    const catRows: CategoryTotal[] = detail ? cats : ov.by_category.map((c, i) => ({ category_id: `ov-${i}`, name: c.name, icon: '•', total: Number(c.total), tx_count: 0 }));
    const budgetRows: BudgetStatus[] = detail ? budgets : ov.budget ? [{ budget_id: 'ov', category_id: null, name: ov.budget.overall ? 'Tổng chi cả tháng' : 'Các danh mục có ngân sách', icon: 'Σ', budget: Number(ov.budget.budget), spent: Number(ov.budget.spent) }] : [];
    return { s, cats: catRows, balances, budgets: budgetRows, due, recent };
  }, [month, detail]);
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { s, cats, balances, budgets, due, recent } = data.data!;
  const maxCat = Math.max(1, ...cats.map((c) => c.total));
  return (
    <div className="stack">
      <div className="grid grid-3">
        <div className="card stat"><span className="faint">Thu</span><b style={{ color: 'var(--green)' }}>{vnd(s.income)}</b></div>
        <div className="card stat"><span className="faint">Chi</span><b>{vnd(s.expense)}</b></div>
        <div className="card stat"><span className="faint">Còn lại</span><b style={{ color: s.net < 0 ? 'var(--red)' : 'var(--green)' }}>{vnd(s.net)}</b></div>
      </div>
      {due.length > 0 && (
        <section className="card">
          <h2>Khoản định kỳ chờ xác nhận</h2>
          <ul className="list">{due.map((d) => (
            <li key={d.id}>
              <div className="grow"><div className="title">{d.title}</div><div className="faint">{vnd(d.amount)} · đến hạn {fmtDate(d.next_due)}</div></div>
              <button className="btn small" disabled={act.busy} onClick={() => act.run(async () => { await unwrap(finance().rpc('confirm_recurring', { p_id: d.id })); onChanged(); }, 'Đã ghi')}>Ghi</button>
              <button className="btn small ghost" disabled={act.busy} onClick={() => act.run(async () => { await unwrap(finance().rpc('confirm_recurring', { p_id: d.id, p_skip: true })); onChanged(); }, 'Đã bỏ qua kỳ này')}>Bỏ qua</button>
            </li>
          ))}</ul>
        </section>
      )}
      <div className="grid grid-2">
        <section className="card">
          <h2>Chi theo danh mục</h2>
          {cats.length === 0 ? <p className="faint">Chưa có khoản chi trong tháng.</p> : (
            <ul className="list">{cats.map((c) => (
              <li key={c.category_id ?? 'none'} style={{ display: 'block' }}>
                <div className="row"><span>{c.icon} {c.name}</span><span className="spacer" /><b>{vnd(c.total)}</b></div>
                <HBar value={c.total} max={maxCat} />
              </li>
            ))}</ul>
          )}
        </section>
        <div className="stack">
          {detail && <section className="card">
            <h2>Số dư tài khoản</h2>
            {balances.length === 0 ? <p className="faint">Chưa có tài khoản.</p> : (
              <ul className="list">{balances.map((b) => (
                <li key={b.account_id}><div className="grow">{b.name} <span className="faint">· {ACCOUNT_KIND[b.kind]}</span></div>
                  <b style={{ color: b.balance < 0 ? 'var(--red)' : undefined }}>{vnd(b.balance)}</b></li>
              ))}</ul>
            )}
          </section>}
          {budgets.length > 0 && (
            <section className="card">
              <h2>Ngân sách</h2>
              <ul className="list">{budgets.map((b) => {
                const pct = Math.round((b.spent / b.budget) * 100);
                return (
                  <li key={b.budget_id} style={{ display: 'block' }}>
                    <div className="row"><span>{b.icon} {b.name}</span><span className="spacer" /><span className="faint">{vnd(b.spent)} / {vnd(b.budget)}</span>
                      {pct >= 100 ? <Badge tone="red">Vượt {pct - 100}%</Badge> : pct >= 80 ? <Badge tone="amber">{pct}%</Badge> : <Badge>{pct}%</Badge>}</div>
                    <HBar value={b.spent} max={b.budget} tone={pct >= 100 ? 'over' : pct >= 80 ? 'warn' : 'ok'} />
                  </li>
                );
              })}</ul>
            </section>
          )}
        </div>
      </div>
      <section className="card">
        <div className="card-head"><h2>{detail ? 'Ghi gần đây' : 'Khoản bạn đã ghi gần đây'}</h2></div>
        {recent.length === 0 ? <Empty icon="💰">Chưa có giao dịch nào trong tháng. Bấm <b>+ Ghi thu chi</b> để bắt đầu.</Empty> :
          <ul className="list">{recent.map((t) => <TxRow key={t.id} t={t} refs={refs} />)}</ul>}
      </section>
    </div>
  );
}

export function TxRow({ t, refs, onClick }: { t: Transaction; refs: Refs; onClick?: () => void }) {
  const c = t.category_id ? refs.cat[t.category_id] : null;
  const sign = t.kind === 'income' ? '+' : t.kind === 'expense' ? '−' : '';
  return (
    <li onClick={onClick} style={{ cursor: onClick ? 'pointer' : undefined }}>
      <span className="avatar" aria-hidden style={{ fontSize: '1.2rem' }}>{t.kind === 'transfer' ? '⇄' : c?.icon ?? '•'}</span>
      <div className="grow">
        <div className="title truncate">{t.note ?? (t.kind === 'transfer' ? `${refs.acc[t.account_id ?? '']?.name ?? ''} → ${refs.acc[t.to_account_id ?? '']?.name ?? ''}` : c?.name ?? 'Chưa phân loại')}</div>
        <div className="faint truncate">{fmtDate(t.occurred_on)}{c && t.note ? ` · ${c.name}` : ''}{t.account_id && t.kind !== 'transfer' ? ` · ${refs.acc[t.account_id]?.name ?? ''}` : ''}
          {t.paid_by && refs.member[t.paid_by] ? ` · ${refs.member[t.paid_by]}` : ''}{t.visibility === 'private' ? ' · 🔒' : ''}{t.receipt_file_id ? ' · 🧾' : ''}</div>
      </div>
      <b className={`amount ${t.kind}`}>{sign}{vnd(t.amount)}</b>
    </li>
  );
}

function TransactionList({ refs, month, onChanged }: { refs: Refs; month: string; onChanged: () => void }) {
  const toast = useToast();
  const [q, setQ] = useState(''); const [kind, setKind] = useState(''); const [cat, setCat] = useState(''); const [acc, setAcc] = useState(''); const [person, setPerson] = useState('');
  const [editing, setEditing] = useState<Transaction | null>(null);
  const [deleting, setDeleting] = useState<Transaction | null>(null);
  const list = useLoad(async () => {
    let qy = finance().from('transactions').select('*').gte('occurred_on', month).lte('occurred_on', monthEnd(month))
      .order('occurred_on', { ascending: false }).order('created_at', { ascending: false }).limit(1000);
    if (kind) qy = qy.eq('kind', kind);
    if (cat) qy = qy.eq('category_id', cat);
    if (acc) qy = qy.or(`account_id.eq.${acc},to_account_id.eq.${acc}`);
    if (person) qy = qy.eq('person_id', person);
    return (await unwrap(qy)) as Transaction[];
  }, [month, kind, cat, acc, person]);
  const shown = useMemo(() => (list.data ?? []).filter((t) => !q || fold(`${t.note ?? ''} ${t.counterparty ?? ''} ${refs.cat[t.category_id ?? '']?.name ?? ''}`).includes(fold(q))), [list.data, q, refs.cat]);
  const totals = shown.reduce((a, t) => ({ inc: a.inc + (t.kind === 'income' ? t.amount : 0), exp: a.exp + (t.kind === 'expense' ? t.amount : 0) }), { inc: 0, exp: 0 });
  const byDate = shown.reduce<Record<string, Transaction[]>>((a, t) => { (a[t.occurred_on] ??= []).push(t); return a; }, {});
  return (
    <section className="card">
      <div className="form-grid" style={{ marginBottom: 10 }}>
        <input placeholder="Tìm ghi chú…" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Tìm" />
        <select value={kind} onChange={(e) => setKind(e.target.value)} aria-label="Loại"><option value="">Thu, chi, chuyển</option><option value="expense">Chỉ chi</option><option value="income">Chỉ thu</option><option value="transfer">Chuyển khoản</option></select>
        <select value={cat} onChange={(e) => setCat(e.target.value)} aria-label="Danh mục"><option value="">Mọi danh mục</option>{refs.categories.map((c) => <option key={c.id} value={c.id}>{c.icon} {c.name} ({KIND_LABEL[c.kind]})</option>)}</select>
        <select value={acc} onChange={(e) => setAcc(e.target.value)} aria-label="Tài khoản"><option value="">Mọi tài khoản</option>{refs.accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>
        <select value={person} onChange={(e) => setPerson(e.target.value)} aria-label="Chi cho ai"><option value="">Chi cho mọi người</option>{refs.persons.map((p) => <option key={p.id} value={p.id}>{p.nickname ?? p.full_name}</option>)}</select>
      </div>
      <p className="faint">{shown.length} giao dịch · Thu {vnd(totals.inc)} · Chi {vnd(totals.exp)}</p>
      {list.loading ? <Loading /> : list.error ? <ErrorBox error={list.error} onRetry={list.reload} /> : shown.length === 0 ? <Empty icon="🔎">Không có giao dịch phù hợp.</Empty> : (
        Object.entries(byDate).map(([d, rows]) => (
          <div key={d}>
            <div className="list-date">{fmtDate(d)}</div>
            <ul className="list">{rows.map((t) => <TxRow key={t.id} t={t} refs={refs} onClick={() => setEditing(t)} />)}</ul>
          </div>
        ))
      )}
      {editing && (
        <TransactionDetail t={editing} refs={refs} onClose={() => setEditing(null)}
          onEdited={() => { setEditing(null); list.reload(); onChanged(); }} onDelete={() => { setDeleting(editing); setEditing(null); }} />
      )}
      {deleting && (
        <Confirm title="Xóa giao dịch?" danger confirmText="Chuyển vào thùng rác" onClose={() => setDeleting(null)} onConfirm={async () => {
          try { await unwrap(core().rpc('trash_rows', { p_table: 'finance.transactions', p_ids: [deleting.id] })); toast.ok('Đã chuyển vào thùng rác'); setDeleting(null); list.reload(); onChanged(); }
          catch (e) { toast.error(e); }
        }}>{vnd(deleting.amount)} · {deleting.note ?? ''} — có thể khôi phục trong Thùng rác.</Confirm>
      )}
    </section>
  );
}

function TransactionDetail({ t, refs, onClose, onEdited, onDelete }: { t: Transaction; refs: Refs; onClose: () => void; onEdited: () => void; onDelete: () => void }) {
  const perms = usePerms();
  const [edit, setEdit] = useState(false);
  const [receiptUrl, setReceiptUrl] = useState<string | null>(null);
  useEffect(() => { if (t.receipt_file_id) fileUrl(t.receipt_file_id).then(setReceiptUrl); }, [t.receipt_file_id]);
  if (edit) return <TransactionForm refs={refs} tx={t} onClose={onClose} onSaved={onEdited} />;
  const canEdit = t.owner_id === perms.userId || ((t.visibility === 'family' || t.visibility === 'adults') && perms.can('finance', 'edit')) || (t.visibility === 'admins' && perms.isAdmin);
  const sourceLabel: Record<string, string> = { bill: 'Từ hóa đơn', shopping: 'Từ danh sách mua sắm', recurring: 'Khoản định kỳ', debt: 'Trả/thu nợ', offline: 'Ghi lúc mất mạng' };
  return (
    <Modal title={`${KIND_LABEL[t.kind]} ${vnd(t.amount)}`} onClose={onClose}>
      <dl className="kv">
        <dt>Ngày</dt><dd>{fmtDate(t.occurred_on)}</dd>
        {t.category_id && <><dt>Danh mục</dt><dd>{refs.cat[t.category_id]?.icon} {refs.cat[t.category_id]?.name}</dd></>}
        <dt>Tài khoản</dt><dd>{refs.acc[t.account_id ?? '']?.name ?? '—'}{t.to_account_id ? ` → ${refs.acc[t.to_account_id]?.name ?? ''}` : ''}</dd>
        {t.note && <><dt>Ghi chú</dt><dd>{t.note}</dd></>}
        {t.paid_by && <><dt>{t.kind === 'income' ? 'Ai nhận' : 'Ai chi'}</dt><dd>{refs.member[t.paid_by] ?? '—'}</dd></>}
        {t.person_id && <><dt>Chi cho</dt><dd>{(() => { const p = refs.persons.find((x) => x.id === t.person_id); return p ? (p.nickname ?? p.full_name) : '—'; })()}</dd></>}
        {t.counterparty && <><dt>Bên kia</dt><dd>{t.counterparty}</dd></>}
        <dt>Người ghi</dt><dd>{refs.member[t.created_by] ?? '—'}{sourceLabel[t.source] ? ` · ${sourceLabel[t.source]}` : ''}</dd>
        <dt>Ai được xem</dt><dd>{t.visibility === 'private' ? 'Riêng tư' : 'Cả nhà'}</dd>
      </dl>
      {receiptUrl && <a href={receiptUrl} target="_blank" rel="noreferrer"><img src={receiptUrl} alt="Ảnh hóa đơn" style={{ maxWidth: '100%', borderRadius: 12, marginTop: 12 }} /></a>}
      {t.receipt_file_id && !receiptUrl && <p className="faint">Hóa đơn là tệp PDF hoặc chưa có bản xem.</p>}
      {canEdit && <div className="form-actions">{t.owner_id === perms.userId && <ShareButton table="finance.transactions" id={t.id} />}<button className="btn ghost" onClick={onDelete}>Xóa</button><button className="btn" onClick={() => setEdit(true)}>Sửa</button></div>}
      {t.source === 'bill' && <p className="faint">Giao dịch này tạo từ <Link to="/hoa-don">Hóa đơn</Link>.</p>}
    </Modal>
  );
}
