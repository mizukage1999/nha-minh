// Khối Tổng quan cho Giai đoạn 2: thu chi tháng, hóa đơn sắp đến hạn, khoản định kỳ chờ xác nhận, mua sắm.
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, todayVN } from '../lib/format';
import { monthEnd, monthStart, vnd } from '../lib/money';
import { useOutbox } from '../lib/offline';
import { Link } from '../lib/router';
import { bills, finance, shopping } from '../lib/supabase';
import type { BillTrend, SummaryRow } from '../lib/types';
import { Badge, Loading, useLoad } from '../ui/kit';

export function DashboardFinance() {
  const perms = usePerms();
  const outbox = useOutbox();
  const m0 = monthStart(todayVN());
  const data = useLoad(async () => {
    const [sum, due, recurring, items] = await Promise.all([
      perms.canFinance ? unwrap(finance().rpc('summary', { p_family: perms.familyId, p_from: m0, p_to: monthEnd(m0), p_grain: 'month' })) as Promise<SummaryRow[]> : Promise.resolve([]),
      perms.canFinance ? unwrap(bills().rpc('period_trends', { p_family: perms.familyId, p_months: 3 })) as Promise<BillTrend[]> : Promise.resolve([]),
      perms.canFinance ? finance().from('recurring').select('id', { count: 'exact', head: true }).eq('active', true).eq('auto_create', false).lte('next_due', todayVN()) : Promise.resolve({ count: 0 }),
      perms.canShopping ? shopping().from('items').select('id', { count: 'exact', head: true }).eq('bought', false) : Promise.resolve({ count: 0 }),
    ]);
    return { s: (sum as SummaryRow[])[0], bills: (due as BillTrend[]).filter((b) => b.status !== 'paid'), recurring: recurring.count ?? 0, toBuy: items.count ?? 0 };
  }, [perms.familyId, perms.canFinance]);
  if (!perms.canFinance && !perms.canShopping) return null;
  if (data.loading) return <section className="card"><Loading /></section>;
  if (!data.data) return null;
  const { s, bills: due, recurring, toBuy } = data.data;
  return (
    <section className="card" style={{ marginBottom: 14 }}>
      {outbox.items.length > 0 && <div className="alert warn" style={{ marginBottom: 10 }}>{outbox.items.length} khoản thu chi ghi lúc mất mạng đang chờ đồng bộ.</div>}
      <div className="grid grid-3">
        {perms.canFinance && <Link to="/tai-chinh" className="stat" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span className="faint">Chi tháng này</span><b>{vnd(s?.expense ?? 0)}</b>
          <span className="faint">Thu {vnd(s?.income ?? 0)} · còn <span style={{ color: (s?.net ?? 0) < 0 ? 'var(--red)' : 'var(--green)' }}>{vnd(s?.net ?? 0)}</span></span></Link>}
        {perms.canFinance && <Link to="/hoa-don" className="stat" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span className="faint">Hóa đơn chưa trả</span><b>{due.length}</b>
          <span className="faint">{due.length ? due.slice(0, 2).map((b) => `${b.utility_name}${b.due_date ? ` (hạn ${fmtDate(b.due_date).slice(0, 5)})` : ''}`).join(', ') : 'Không có'}
            {due.some((b) => b.status === 'overdue') && <> <Badge tone="red">Quá hạn</Badge></>}</span></Link>}
        {perms.canShopping && <Link to="/mua-sam" className="stat" style={{ color: 'inherit', textDecoration: 'none' }}>
          <span className="faint">Cần mua</span><b>{toBuy} món</b>
          {recurring > 0 && <span className="faint">{recurring} khoản định kỳ chờ xác nhận</span>}</Link>}
      </div>
      {perms.canFinance && <div className="form-actions" style={{ justifyContent: 'flex-start' }}><Link to="/tai-chinh?them=1" className="btn small">+ Ghi thu chi</Link></div>}
    </section>
  );
}
