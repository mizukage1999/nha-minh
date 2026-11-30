// Khối Tổng quan Giai đoạn 4: hôm nay & 2 ngày tới (lịch tổng hợp) + việc của tôi.
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, todayVN } from '../lib/format';
import { Link } from '../lib/router';
import { calendar, people, tasks } from '../lib/supabase';
import { useLoad } from '../ui/kit';
import { addDays } from './Health';

export function DashboardToday() {
  const perms = usePerms();
  const canCal = perms.can('calendar'), canTasks = perms.can('tasks');
  const t = todayVN();
  const data = useLoad(async () => {
    const [agenda, mine] = await Promise.all([
      canCal ? unwrap(calendar().rpc('agenda', { p_family: perms.familyId, p_from: t, p_to: addDays(t, 2) })) as Promise<{ source: string; title: string; starts_at: string; all_day: boolean; link: string }[]> : Promise.resolve([]),
      canTasks ? unwrap(tasks().from('tasks').select('id, title, due_on, assignee').neq('status', 'done').eq('assignee', perms.userId).order('due_on', { nullsFirst: false }).limit(5)) as Promise<{ id: string; title: string; due_on: string | null }[]> : Promise.resolve([]),
    ]);
    return { agenda: agenda.sort((a, b) => a.starts_at.localeCompare(b.starts_at)), mine };
  }, [perms.familyId, canCal, canTasks]);
  if (!data.data || (!canCal && !canTasks)) return null;
  const { agenda, mine } = data.data;

  const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  return (
    <section className="grid grid-2">
      {canCal && <div className="card" style={{ margin: 0 }}>
        <div className="card-head"><h2>📅 Hôm nay & sắp tới</h2><Link to="/lich">Mở lịch</Link></div>
        {agenda.length === 0 ? <p className="faint">3 ngày tới chưa có lịch gì.</p> : <ul className="list">{agenda.slice(0, 6).map((a, i) => (
          <li key={i} className="row"><span className="faint" style={{ minWidth: 76 }}>{day(a.starts_at) === t ? 'Hôm nay' : fmtDate(day(a.starts_at)).slice(0, 5)}{!a.all_day ? ' ' + new Date(a.starts_at).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' }) : ''}</span>
            <Link to={a.link} className="grow">{a.title}</Link></li>))}</ul>}
      </div>}
      {canTasks && <div className="card" style={{ margin: 0 }}>
        <div className="card-head"><h2>✅ Việc của tôi</h2><Link to="/cong-viec">Tất cả</Link></div>
        {mine.length === 0 ? <p className="faint">Không có việc nào được giao cho bạn.</p> : <ul className="list">{mine.map((x) => (
          <li key={x.id} className="row"><span className="grow">{x.title}</span>{x.due_on && <span className="faint" style={{ color: x.due_on < t ? 'var(--red)' : undefined }}>{x.due_on === t ? 'hôm nay' : fmtDate(x.due_on)}</span>}</li>))}</ul>}
      </div>}
    </section>
  );
}

/** Lối tắt Thẻ thông tin trên trang chính. */
export function DashboardQuickCard() {
  const persons = useLoad(() => unwrap(people().from('persons').select('id, full_name, nickname').eq('is_deceased', false).order('sort_order').limit(8)) as Promise<{ id: string; full_name: string; nickname: string | null }[]>, []);
  if (!persons.data?.length) return null;
  return (
    <div className="card quick-card">
      <span className="quick-title">🪪 Thẻ thông tin</span>
      <span className="faint quick-sub">đi tiêm, đi khám, làm giấy tờ — mọi thứ cần khai trên một màn hình</span>
      <div className="chips">{persons.data.map((p) => <Link key={p.id} to={`/the-thong-tin?nguoi=${p.id}`} className="chip">{p.nickname || p.full_name}</Link>)}</div>
    </div>
  );
}
