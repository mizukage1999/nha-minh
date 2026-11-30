// MODULE 03 — Hóa đơn & chi phí sinh hoạt: điện, nước, internet, gas, điện thoại…
import { useEffect, useState, type FormEvent } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { ACCEPT_IMAGES, fileUrl, uploadDocument } from '../lib/files';
import { fmtDate, todayVN } from '../lib/format';
import { monthLabel, monthStart, parseMoney, vnd } from '../lib/money';
import { core, bills, finance } from '../lib/supabase';
import type { Account, BillTrend, UtilityAccount } from '../lib/types';
import { IncomeExpenseBars } from '../ui/charts';
import { Badge, Confirm, Empty, ErrorBox, Loading, Modal, PageHead, Spinner, useAction, useLoad, useToast } from '../ui/kit';
import { MoneyInput } from './FinanceTabs';

export const BILL_KIND: Record<string, [string, string]> = {
  dien: ['Điện', '💡'], nuoc: ['Nước', '🚰'], internet: ['Internet', '🌐'], gas: ['Gas', '🔥'], dien_thoai: ['Điện thoại', '📱'],
  truyen_hinh: ['Truyền hình', '📺'], phi_chung_cu: ['Phí chung cư', '🏢'], hoc_phi: ['Học phí', '🎒'], bao_hiem: ['Bảo hiểm', '🛡️'], khac: ['Khác', '🧾'],
};
const DEFAULT_UNIT: Record<string, string> = { dien: 'kWh', nuoc: 'm³', gas: 'kg' };

export function BillsPage() {
  const perms = usePerms();
  const toast = useToast();
  const [months, setMonths] = useState(6);
  const [modal, setModal] = useState<null | { t: 'utility'; u?: UtilityAccount } | { t: 'period'; u: UtilityAccount; p?: BillTrend } | { t: 'pay'; p: BillTrend }>(null);
  const [del, setDel] = useState<UtilityAccount | null>(null);
  const data = useLoad(async () => {
    const [utils, trends, accounts] = await Promise.all([
      unwrap(bills().from('utility_accounts').select('*').order('kind').order('name')) as Promise<UtilityAccount[]>,
      unwrap(bills().rpc('period_trends', { p_family: perms.familyId, p_months: 12 })) as Promise<BillTrend[]>,
      perms.canFinance ? unwrap(finance().from('accounts').select('*').eq('archived', false).order('sort_order')) as Promise<Account[]> : Promise.resolve([] as Account[]),
    ]);
    return { utils, trends, accounts };
  }, []);
  if (!perms.can('bills')) return <Empty icon="🔒">Bạn không có quyền xem hóa đơn gia đình.</Empty>;
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  const { utils, trends, accounts } = data.data!;
  const pending = trends.filter((t) => t.status !== 'paid').sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'));
  const done = () => { setModal(null); data.reload(); };

  // Tổng theo tháng cho biểu đồ 3 / 6 / 12 tháng
  const byMonth = new Map<string, number>();
  trends.forEach((t) => byMonth.set(t.period_month, (byMonth.get(t.period_month) ?? 0) + t.amount));
  const chart = [...byMonth.entries()].sort().slice(-months);
  const total = chart.reduce((s, [, v]) => s + v, 0);

  return (
    <div>
      <PageHead title="Hóa đơn sinh hoạt" sub="Điện, nước, internet, gas, điện thoại… Nhắc trước hạn, so sánh từng tháng, cảnh báo tăng bất thường.">
        <button className="btn" onClick={() => setModal({ t: 'utility' })}>+ Thêm khoản hóa đơn</button>
      </PageHead>
      {utils.length === 0 ? <div className="card"><Empty icon="🧾">Chưa có khoản hóa đơn. Thêm “Điện nhà”, “Nước”, “Internet FPT”… rồi mỗi tháng nhập số tiền.</Empty></div> : (
        <div className="stack">
          {pending.length > 0 && (
            <section className="card">
              <h2>Chưa thanh toán</h2>
              <ul className="list">{pending.map((t) => (
                <li key={t.period_id}>
                  <span aria-hidden style={{ fontSize: '1.4rem' }}>{BILL_KIND[t.kind]?.[1]}</span>
                  <div className="grow"><div className="title">{t.utility_name} · {monthLabel(t.period_month).toLowerCase()}</div>
                    <div className="faint">{vnd(t.amount)}{t.due_date ? ` · hạn ${fmtDate(t.due_date)}` : ''}</div></div>
                  {t.status === 'overdue' ? <Badge tone="red">Quá hạn</Badge> : <Badge tone="amber">Chưa trả</Badge>}
                  <button className="btn small" onClick={() => setModal({ t: 'pay', p: t })}>Đã trả</button>
                </li>
              ))}</ul>
            </section>
          )}
          <section className="card">
            <div className="card-head"><h2>Tổng hóa đơn theo tháng</h2>
              <div className="seg">{[3, 6, 12].map((m) => <button key={m} type="button" className={months === m ? 'on' : ''} onClick={() => setMonths(m)}>{m} tháng</button>)}</div></div>
            {chart.length === 0 ? <p className="faint">Chưa có kỳ hóa đơn nào.</p> : <>
              <IncomeExpenseBars single rows={chart.map(([m, v]) => ({ label: `T${Number(m.slice(5, 7))}`, income: 0, expense: v }))} />
              <p className="faint">{months} tháng: tổng {vnd(total)} · trung bình {vnd(Math.round(total / chart.length))}/tháng</p></>}
          </section>
          <div className="grid grid-2">
            {utils.map((u) => <UtilityCard key={u.id} u={u} trends={trends.filter((t) => t.utility_id === u.id)}
              onAdd={() => setModal({ t: 'period', u })} onEdit={() => setModal({ t: 'utility', u })} onEditPeriod={(p) => setModal({ t: 'period', u, p })}
              onPay={(p) => setModal({ t: 'pay', p })} />)}
          </div>
        </div>
      )}
      {modal?.t === 'utility' && <UtilityForm u={modal.u} accounts={accounts} onClose={() => setModal(null)} onSaved={done} onDelete={(u) => { setModal(null); setDel(u); }} />}
      {modal?.t === 'period' && <PeriodForm u={modal.u} p={modal.p} onClose={() => setModal(null)} onSaved={done} />}
      {modal?.t === 'pay' && <PayForm p={modal.p} accounts={accounts} defaultAccount={utils.find((u) => u.id === modal.p.utility_id)?.default_account_id ?? null}
        onClose={() => setModal(null)} onSaved={done} />}
      {del && <Confirm title={`Xóa khoản ${del.name}?`} danger confirmText="Chuyển vào thùng rác" onClose={() => setDel(null)} onConfirm={async () => {
        try { await unwrap(core().rpc('trash_rows', { p_table: 'bills.utility_accounts', p_ids: [del.id] })); toast.ok('Đã chuyển vào thùng rác cùng các kỳ hóa đơn'); setDel(null); data.reload(); }
        catch (e) { toast.error(e); } }}>Các kỳ hóa đơn của khoản này cũng vào thùng rác. Giao dịch đã ghi bên Tài chính giữ nguyên.</Confirm>}
    </div>
  );
}

function UtilityCard({ u, trends, onAdd, onEdit, onEditPeriod, onPay }: { u: UtilityAccount; trends: BillTrend[]; onAdd: () => void; onEdit: () => void;
  onEditPeriod: (p: BillTrend) => void; onPay: (p: BillTrend) => void }) {
  const last = trends[0];
  return (
    <section className="card">
      <div className="card-head">
        <div><h2 style={{ marginBottom: 0 }}>{BILL_KIND[u.kind]?.[1]} {u.name}</h2>
          <div className="faint">{[u.provider, u.customer_code && `Mã KH ${u.customer_code}`, u.due_day && `hạn ngày ${u.due_day}`].filter(Boolean).join(' · ')}</div></div>
        <div className="row"><button className="btn small" onClick={onAdd}>+ Kỳ mới</button><button className="btn small ghost" onClick={onEdit}>Sửa</button></div>
      </div>
      {last?.is_spike && <div className="alert warn" style={{ marginBottom: 10 }}>⚠ {monthLabel(last.period_month)} tăng {last.change_pct}% so với trung bình 3 kỳ trước ({vnd(last.avg_prev3)}).</div>}
      {trends.length === 0 ? <p className="faint">Chưa nhập kỳ nào.</p> : (
        <div className="table-wrap"><table className="table">
          <thead><tr><th>Tháng</th><th>Số tiền</th>{u.usage_unit && <th>{u.usage_unit}</th>}<th>So kỳ trước</th><th>Trạng thái</th></tr></thead>
          <tbody>{trends.slice(0, 12).map((t) => (
            <tr key={t.period_id} onClick={() => onEditPeriod(t)} style={{ cursor: 'pointer' }}>
              <td>{t.period_month.slice(5, 7)}/{t.period_month.slice(0, 4)}</td><td><b>{vnd(t.amount)}</b></td>
              {u.usage_unit && <td>{t.usage ?? '—'}</td>}
              <td>{t.prev_amount ? <span style={{ color: t.amount > t.prev_amount ? 'var(--red)' : 'var(--green)' }}>{t.amount > t.prev_amount ? '▲' : t.amount < t.prev_amount ? '▼' : '='} {vnd(Math.abs(t.amount - t.prev_amount))}</span> : '—'}
                {t.is_spike && <> <Badge tone="red">⚠</Badge></>}</td>
              <td onClick={(e) => e.stopPropagation()}>{t.status === 'paid' ? <Badge tone="green">Đã trả {t.paid_on ? fmtDate(t.paid_on).slice(0, 5) : ''}</Badge>
                : <button className="btn small secondary" onClick={() => onPay(t)}>{t.status === 'overdue' ? 'Quá hạn · Trả' : 'Trả'}</button>}</td>
            </tr>
          ))}</tbody>
        </table></div>
      )}
    </section>
  );
}

function UtilityForm({ u, accounts, onClose, onSaved, onDelete }: { u?: UtilityAccount; accounts: Account[]; onClose: () => void; onSaved: () => void; onDelete: (u: UtilityAccount) => void }) {
  const perms = usePerms();
  const [f, setF] = useState({ kind: u?.kind ?? 'dien', name: u?.name ?? '', provider: u?.provider ?? '', customer_code: u?.customer_code ?? '',
    usage_unit: u?.usage_unit ?? 'kWh', due_day: u?.due_day ? String(u.due_day) : '', remind_days_before: u?.remind_days_before ?? 3, default_account_id: u?.default_account_id ?? '' });
  const { busy, run } = useAction();
  return (
    <Modal title={u ? 'Sửa khoản hóa đơn' : 'Thêm khoản hóa đơn'} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const row = { kind: f.kind, name: f.name.trim(), provider: f.provider.trim() || null, customer_code: f.customer_code.trim() || null, usage_unit: f.usage_unit.trim() || null,
          due_day: f.due_day ? Number(f.due_day) : null, remind_days_before: f.remind_days_before, default_account_id: f.default_account_id || null };
        if (u) await unwrap(bills().from('utility_accounts').update(row).eq('id', u.id));
        else await unwrap(bills().from('utility_accounts').insert({ ...row, family_id: perms.familyId, owner_id: perms.userId, created_by: perms.userId }));
        onSaved();
      }, 'Đã lưu'); }}>
        <div className="chips">{Object.entries(BILL_KIND).map(([k, [l, i]]) => (
          <button type="button" key={k} className={`chip ${f.kind === k ? 'on' : ''}`} onClick={() => setF({ ...f, kind: k, usage_unit: DEFAULT_UNIT[k] ?? '', name: f.name || `${l} nhà` })}>{i} {l}</button>))}</div>
        <div className="form-grid">
          <label className="field">Tên<input required maxLength={80} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <label className="field">Nhà cung cấp<input maxLength={120} value={f.provider} onChange={(e) => setF({ ...f, provider: e.target.value })} placeholder="EVN, Sawaco, FPT…" /></label>
          <label className="field">Mã khách hàng<input maxLength={60} value={f.customer_code} onChange={(e) => setF({ ...f, customer_code: e.target.value })} /></label>
          <label className="field">Đơn vị chỉ số<input maxLength={10} value={f.usage_unit} onChange={(e) => setF({ ...f, usage_unit: e.target.value })} placeholder="kWh, m³…" /></label>
          <label className="field">Hạn trả hằng tháng (ngày)<input type="number" min={1} max={31} value={f.due_day} onChange={(e) => setF({ ...f, due_day: e.target.value })} /></label>
          <label className="field">Nhắc trước (ngày)<input type="number" min={0} max={30} value={f.remind_days_before} onChange={(e) => setF({ ...f, remind_days_before: Number(e.target.value) })} /></label>
          <label className="field">Thường trả từ<select value={f.default_account_id} onChange={(e) => setF({ ...f, default_account_id: e.target.value })}>
            <option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        </div>
        <div className="form-actions">{u && <button type="button" className="btn ghost" onClick={() => onDelete(u)}>Xóa</button>}
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button></div>
      </form>
    </Modal>
  );
}

function PeriodForm({ u, p, onClose, onSaved }: { u: UtilityAccount; p?: BillTrend; onClose: () => void; onSaved: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const thisMonth = monthStart(todayVN());
  const defaultDue = u.due_day ? `${thisMonth.slice(0, 8)}${String(Math.min(u.due_day, 28)).padStart(2, '0')}` : '';
  const [month, setMonth] = useState((p?.period_month ?? thisMonth).slice(0, 7));
  const [amount, setAmount] = useState(p ? String(p.amount) : '');
  const [usage, setUsage] = useState(p?.usage !== null && p?.usage !== undefined ? String(p.usage) : '');
  const [due, setDue] = useState(p?.due_date ?? defaultDue);
  const [file, setFile] = useState<File | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const { busy, run } = useAction();
  useEffect(() => {
    if (!p) return;
    bills().from('periods').select('receipt_file_id').eq('id', p.period_id).maybeSingle()
      .then(({ data }) => { const id = (data as { receipt_file_id: string | null } | null)?.receipt_file_id; if (id) fileUrl(id).then(setReceipt); });
  }, [p]);
  return (
    <Modal title={`${u.name} · ${p ? 'sửa kỳ' : 'kỳ mới'}`} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        const n = parseMoney(amount); if (!n) throw new Error('Số tiền chưa đúng');
        const row: Record<string, unknown> = { period_month: `${month}-01`, amount: n, usage: usage ? Number(usage.replace(',', '.')) : null, due_date: due || null };
        if (file) row.receipt_file_id = await uploadDocument(perms.familyId, file, u.visibility);
        if (p) await unwrap(bills().from('periods').update(row).eq('id', p.period_id));
        else await unwrap(bills().from('periods').insert({ ...row, family_id: perms.familyId, utility_id: u.id, created_by: perms.userId }));
        onSaved();
      }, 'Đã lưu hóa đơn'); }}>
        <div className="form-grid">
          <label className="field">Hóa đơn tháng<input type="month" required value={month} onChange={(e) => setMonth(e.target.value)} /></label>
          <MoneyInput label="Số tiền" value={amount} onChange={setAmount} required />
          {u.usage_unit && <label className="field">Chỉ số tiêu thụ ({u.usage_unit})<input inputMode="decimal" value={usage} onChange={(e) => setUsage(e.target.value)} /></label>}
          <label className="field">Hạn thanh toán<input type="date" value={due} onChange={(e) => setDue(e.target.value)} /></label>
        </div>
        <label className="field">Ảnh hóa đơn<span className="hint">Lưu bản gốc. Đọc tự động số tiền (OCR) sẽ có ở Giai đoạn 5.</span>
          <input type="file" accept={`${ACCEPT_IMAGES},application/pdf`} onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></label>
        {receipt && <a href={receipt} target="_blank" rel="noreferrer"><img src={receipt} alt="Hóa đơn" style={{ maxWidth: '100%', borderRadius: 12 }} /></a>}
        <div className="form-actions">
          {p && <button type="button" className="btn ghost" onClick={() => void run(async () => {
            await unwrap(core().rpc('trash_rows', { p_table: 'bills.periods', p_ids: [p.period_id] })); onSaved(); }, 'Đã chuyển vào thùng rác').catch(toast.error)}>Xóa kỳ</button>}
          <button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Lưu'}</button>
        </div>
      </form>
    </Modal>
  );
}

function PayForm({ p, accounts, defaultAccount, onClose, onSaved }: { p: BillTrend; accounts: Account[]; defaultAccount: string | null; onClose: () => void; onSaved: () => void }) {
  const [account, setAccount] = useState(defaultAccount ?? accounts[0]?.id ?? '');
  const [date, setDate] = useState(todayVN());
  const { busy, run } = useAction();
  return (
    <Modal title={`Thanh toán ${p.utility_name} · ${monthLabel(p.period_month).toLowerCase()}`} onClose={onClose}>
      <form className="stack" onSubmit={(e: FormEvent) => { e.preventDefault(); void run(async () => {
        await unwrap(bills().rpc('mark_paid', { p_period: p.period_id, p_account: account || null, p_paid_on: date })); onSaved();
      }, account ? `Đã ghi chi ${vnd(p.amount)} vào Tài chính` : 'Đã đánh dấu đã trả'); }}>
        <p>Số tiền: <b>{vnd(p.amount)}</b></p>
        <label className="field">Trả từ tài khoản<span className="hint">Hệ thống tự ghi một khoản chi “Điện, nước, hóa đơn”.</span>
          <select value={account} onChange={(e) => setAccount(e.target.value)}><option value="">Chỉ đánh dấu đã trả, không ghi chi</option>
            {accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
        <label className="field">Ngày trả<input type="date" value={date} max={todayVN()} onChange={(e) => setDate(e.target.value)} /></label>
        <div className="form-actions"><button type="button" className="btn secondary" onClick={onClose}>Hủy</button><button className="btn" disabled={busy}>{busy ? <Spinner /> : 'Xác nhận đã trả'}</button></div>
      </form>
    </Modal>
  );
}
