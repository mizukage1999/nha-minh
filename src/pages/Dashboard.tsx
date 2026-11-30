// Trang chính — thiết kế "Modern Family Lifestyle": lời chào, thành viên, lối tắt, timeline hôm nay, việc nhà,
// tài chính tháng, tiện ích (hóa đơn, mua sắm, tiêm chủng, sinh nhật), kỷ niệm. Mọi số liệu lấy từ dữ liệu thật,
// mỗi phần chỉ hiện khi người xem có quyền module đó.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useAuth, usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fileUrls } from '../lib/files';
import { fmtDate, fmtDateTime, todayVN } from '../lib/format';
import { monthStart, vnd, vndShort } from '../lib/money';
import { useOutbox } from '../lib/offline';
import { currentSearch, Link } from '../lib/router';
import { album, bills, calendar, core, finance, health, people, shopping, tasks, timeCapsule } from '../lib/supabase';
import type { BackupRow, BillTrend, NotificationRow, UpcomingEvent } from '../lib/types';
import { useUiPrefs } from '../lib/uiPrefs';
import { useReauth } from '../lib/reauth';
import { baby } from '../lib/supabase';
import { Icon, type IconName } from '../ui/icons';
import { useLoad, useToast } from '../ui/kit';
import { DEFAULT_HOME, HOME_BLOCKS, HomeCustomizer, LEGACY_HOME } from './HomeCustomizer';
import { addDays } from './Health';

// ---------------------------------------------------------------- dữ liệu
interface Person { id: string; full_name: string; nickname: string | null; birth_date: string | null; avatar_file_id: string | null; relation_label: string | null; user_id: string | null }
interface Agenda { source: string; ref_id: string; title: string; starts_at: string; all_day: boolean; category: string; link: string; detail: string | null }
interface Task { id: string; title: string; status: 'todo' | 'doing' | 'done'; assignee: string | null; owner_id: string; visibility: string; due_on: string | null; priority: number; points: number; done_by: string | null }
interface Cat { category_id: string | null; name: string; total: number }
interface Overview { income: number; expense: number; by_category: { name: string; total: number }[]; budget: { budget: number; spent: number; overall: boolean } | null }
interface Milestone { id: string; title: string; occurred_on: string; person_id: string }
interface Item { id: string; thumb_file_id: string | null; media_type: string; caption: string | null; taken_at: string | null }

const safe = <T,>(p: Promise<T>, fb: T): Promise<T> => p.catch(() => fb);
const none = <T,>(v: T) => Promise.resolve(v);

function useHomeData() {
  const perms = usePerms();
  const t = todayVN(), m0 = monthStart(t);
  const can = (m: string) => perms.can(m);
  return useLoad(async () => {
    const [persons, members, agenda, events, taskList, ov, billRows, toBuy, vac, photos, otd, caps, notes, backup, mile] = await Promise.all([
      safe(unwrap(people().from('persons').select('id, full_name, nickname, birth_date, avatar_file_id, relation_label, user_id').eq('is_deceased', false).order('sort_order').limit(12)) as Promise<Person[]>, []),
      safe(unwrap(core().from('memberships').select('user_id, display_name').eq('status', 'active')) as Promise<{ user_id: string; display_name: string }[]>, []),
      can('calendar') ? safe(unwrap(calendar().rpc('agenda', { p_family: perms.familyId, p_from: t, p_to: addDays(t, 6) })) as Promise<Agenda[]>, []) : none([] as Agenda[]),
      safe(unwrap(people().rpc('upcoming_events', { p_family: perms.familyId, p_days: 60 })) as Promise<UpcomingEvent[]>, []),
      can('tasks') ? safe(unwrap(tasks().from('tasks').select('id, title, status, assignee, owner_id, visibility, due_on, priority, points, done_by').order('due_on', { nullsFirst: false }).limit(60)) as Promise<Task[]>, []) : none([] as Task[]),
      // Khu vực riêng: chỉ con số tổng (finance.overview), không có từng giao dịch / số dư.
      perms.canFinance ? safe(unwrap(finance().rpc('overview', { p_family: perms.familyId, p_month: m0 })) as Promise<Overview | null>, null) : none(null as Overview | null),
      perms.can('bills') ? safe(unwrap(bills().rpc('period_trends', { p_family: perms.familyId, p_months: 2 })) as Promise<BillTrend[]>, []) : none([] as BillTrend[]),
      perms.canShopping ? safe(unwrap(shopping().from('items').select('id, name').eq('bought', false).limit(50)) as Promise<{ id: string; name: string }[]>, []) : none([]),
      can('health') ? safe(unwrap(health().from('vaccinations').select('id, vaccine, next_due_on, person_id').gte('next_due_on', t).order('next_due_on').limit(5)) as Promise<{ id: string; vaccine: string; next_due_on: string; person_id: string }[]>, []) : none([]),
      can('album') ? safe(unwrap(album().from('items').select('id, thumb_file_id, media_type, caption, taken_at').order('taken_at', { ascending: false, nullsFirst: false }).limit(6)) as Promise<Item[]>, []) : none([] as Item[]),
      can('album') ? safe(unwrap(album().rpc('on_this_day', { p_family: perms.familyId })) as Promise<{ item_id: string; years_ago: number; thumb_file_id: string | null }[]>, []) : none([]),
      can('time_capsule') ? safe(unwrap(timeCapsule().rpc('list', { p_family: perms.familyId })) as Promise<{ capsule_id: string; title: string; open_on: string; sealed_at: string | null; is_open: boolean; days_left: number }[]>, []) : none([]),
      safe(unwrap(core().from('notifications').select('*').is('read_at', null).order('created_at', { ascending: false }).limit(4)) as Promise<NotificationRow[]>, []),
      perms.isAdmin ? safe(unwrap(core().from('backups').select('*').order('finished_at', { ascending: false }).limit(1)) as Promise<BackupRow[]>, []) : none([] as BackupRow[]),
      can('baby') ? safe(unwrap(baby().from('milestones').select('id, title, occurred_on, person_id').order('occurred_on', { ascending: false }).limit(1)) as Promise<Milestone[]>, []) : none([] as Milestone[]),
    ]);
    return { persons, members, agenda, events, tasks: taskList, ov, unpaid: billRows.filter((b) => b.status !== 'paid'), toBuy, mile: mile[0] ?? null, vac: vac.filter((v) => v.next_due_on && v.next_due_on >= t).sort((a, b) => a.next_due_on.localeCompare(b.next_due_on))[0] ?? null,
      photos, otd, caps: caps.filter((c) => c.sealed_at && (c.is_open ? c.days_left > -30 : c.days_left <= 90)), notes, backup: backup[0] ?? null };
  }, [perms.familyId, perms.userId, perms.role, perms.canFinance, perms.canShopping, perms.isAdmin, perms.can('bills'), perms.can('baby')]);
}
type Home = NonNullable<ReturnType<typeof useHomeData>['data']>;

function useUrls(ids: (string | null)[]) {
  const [u, setU] = useState<Record<string, string>>({});
  const key = ids.filter(Boolean).join(',');
  useEffect(() => { let alive = true; if (key) fileUrls(ids).then((x) => alive && setU(x), () => {}); return () => { alive = false; }; }, [key]);  // eslint-disable-line react-hooks/exhaustive-deps
  return u;
}

// ---------------------------------------------------------------- tiện ích hiển thị
const SOFT = ['#DCE7DD', '#EFE3D1', '#F2DACB', '#EBE0C4', '#DDE3EA', '#E9DCE3'];
const INK = ['#46604C', '#7A5E43', '#9A5534', '#8A6B2A', '#4D5E73', '#7A4F63'];
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h % SOFT.length; };
const initials = (n: string) => n.trim().split(/\s+/).slice(-2).map((w) => w[0]).join('').toUpperCase();

export function shortAge(birth: string | null, today = todayVN()): string {
  if (!birth) return '';
  const [y, m, d] = birth.split('-').map(Number), [ty, tm, td] = today.split('-').map(Number);
  let months = (ty - y) * 12 + (tm - m) - (td < d ? 1 : 0);
  if (months < 0) return '';
  if (months < 1) { const days = Math.round((Date.parse(today) - Date.parse(birth)) / 864e5); return `${days} ngày tuổi`; }
  if (months < 24) return `${months} tháng tuổi`;
  return `${Math.floor(months / 12)} tuổi`;
}

function Avatar({ name, url, size = 56 }: { name: string; url?: string; size?: number }) {
  const h = hue(name);
  return url
    ? <img className="av" src={url} alt="" style={{ width: size, height: size }} />
    : <span className="av av-i" style={{ width: size, height: size, background: SOFT[h], color: INK[h], fontSize: size * 0.36 }}>{initials(name)}</span>;
}

function Section({ title, icon, link, linkText = 'Xem tất cả', children, className = '' }: { title: string; icon: IconName; link?: string; linkText?: string; children: ReactNode; className?: string }) {
  return (
    <section className={`h-card ${className}`}>
      <header className="h-head">
        <span className="h-ico"><Icon name={icon} size={18} /></span>
        <h2>{title}</h2>
        {link && <Link to={link} className="h-link">{linkText}<Icon name="chevron" size={14} /></Link>}
      </header>
      {children}
    </section>
  );
}

function EmptyHint({ children, to, action }: { children: ReactNode; to?: string; action?: string }) {
  return <p className="h-empty">{children}{to && action && <> <Link to={to}>{action}</Link></>}</p>;
}

// ---------------------------------------------------------------- các khối
function Greeting({ d }: { d: Home }) {
  const { me } = useAuth();
  const perms = usePerms();
  const t = todayVN();
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', hour: 'numeric', hour12: false }).format(new Date()));
  const hi = h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
  const weekday = new Date(t + 'T12:00:00+07:00').toLocaleDateString('vi-VN', { weekday: 'long', timeZone: 'Asia/Ho_Chi_Minh' });
  const myToday = d.tasks.filter((x) => x.status !== 'done' && x.assignee === perms.userId && x.due_on && x.due_on <= t).length;
  const todayEvents = d.agenda.filter((a) => a.starts_at.slice(0, 10) <= t && a.source !== 'task').length;
  const chips: [IconName, string, string, boolean][] = [];
  const you = perms.isChild ? 'con' : 'bạn';
  if (perms.can('tasks')) chips.push(['checkCircle', myToday ? `${myToday} việc của ${you} hôm nay` : `Hôm nay ${you} không có việc`, '/cong-viec', false]);
  if (perms.can('calendar')) chips.push(['calendar', todayEvents ? `${todayEvents} lịch hôm nay` : 'Hôm nay chưa có lịch', '/lich', false]);
  return (
    <section className="greet">
      <div className="greet-text">
        <span className="greet-date">{weekday.charAt(0).toUpperCase() + weekday.slice(1)}, {fmtDate(t)}</span>
        <h1>{hi}, {me?.membership?.display_name ?? ''}</h1>
        <p>{perms.isChild ? 'Hôm nay con có gì nào? · ' : ''}{me?.membership?.family_name ? `Gia đình ${me.membership.family_name.replace(/^gia đình\s*/i, '')}` : 'Nhà Mình'} · {d.persons.length} thành viên</p>
        {chips.length > 0 && <div className="greet-chips">{chips.map(([ic, txt, to, warn]) => <Link key={txt} to={to} className={`g-chip ${warn ? 'warn' : ''}`}><Icon name={ic} size={16} />{txt}</Link>)}</div>}
      </div>
      <svg className="greet-art" viewBox="0 0 200 150" aria-hidden>
        <circle cx="150" cy="42" r="22" fill="#EBD9A8" /><circle cx="150" cy="42" r="34" fill="#EBD9A8" opacity=".3" />
        <path d="M0 128 C40 104 80 118 118 110 S180 96 200 104 V150 H0Z" fill="#C9D8C8" />
        <path d="M0 140 C50 126 110 138 200 128 V150 H0Z" fill="#9FB8A2" />
        <path d="M58 70 L96 40 L134 70 V118 H58Z" fill="#FFFDF8" />
        <path d="M50 74 L96 36 L142 74" fill="none" stroke="#5F7F67" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
        <rect x="86" y="88" width="20" height="30" rx="3" fill="#C47A4F" />
        <rect x="66" y="80" width="13" height="13" rx="2.5" fill="#EBD9A8" /><rect x="113" y="80" width="13" height="13" rx="2.5" fill="#EBD9A8" />
        <path d="M30 118 c0-14 6-22 6-22 s6 8 6 22z" fill="#7E9C83" /><path d="M162 118 c0-18 8-28 8-28 s8 10 8 28z" fill="#7E9C83" />
      </svg>
    </section>
  );
}

function Members({ d }: { d: Home }) {
  const perms = usePerms();
  const urls = useUrls(d.persons.map((p) => p.avatar_file_id));
  return (
    <Section title="Thành viên" icon="users" link="/thanh-vien">
      {d.persons.length === 0 ? <EmptyHint to="/thanh-vien?them=1" action="Thêm hồ sơ đầu tiên">Chưa có hồ sơ nào.</EmptyHint> : (
        <div className="members">
          {d.persons.map((p) => (
            <Link key={p.id} to={`/thanh-vien/${p.id}`} className="member">
              <Avatar name={p.nickname || p.full_name} url={urls[p.avatar_file_id ?? '']} />
              <b>{p.nickname || p.full_name.split(' ').pop()}</b>
              <span>{[p.relation_label, shortAge(p.birth_date)].filter(Boolean).join(' · ') || ' '}</span>
            </Link>))}
          {perms.canCreate && <Link to="/thanh-vien?them=1" className="member member-add"><span className="av av-add"><Icon name="plus" size={22} /></span><b>Thêm</b><span>&nbsp;</span></Link>}
        </div>)}
    </Section>
  );
}

function Shortcuts({ d }: { d: Home }) {
  const perms = usePerms();
  const items: [IconName, string, string][] = [];
  const infoCard = perms.can('health') || perms.can('documents');
  if (perms.isChild) {
    if (perms.can('tasks')) items.push(['checkCircle', 'Việc của con', '/cong-viec']);
    if (perms.can('calendar')) items.push(['calendar', 'Lịch', '/lich']);
    if (perms.can('album')) items.push(['image', 'Ảnh', '/album']);
    if (perms.canShopping) items.push(['cart', 'Mua sắm', '/mua-sam']);
  } else {
    if (perms.can('finance', 'create')) items.push(['wallet', 'Ghi thu chi', '/tai-chinh?them=1']);
    if (perms.can('inbox', 'create')) items.push(['inbox', 'Ghi nhanh', '/hop-thu']);
    if (infoCard) items.push(['idCard', 'Thẻ thông tin', '/the-thong-tin']);
    if (perms.can('tasks', 'create')) items.push(['checkCircle', 'Việc nhà', '/cong-viec']);
    if (perms.can('calendar', 'create')) items.push(['calendar', 'Lịch', '/lich']);
  }
  return (
    <>
      <nav className="shortcuts" aria-label="Lối tắt">
        {items.slice(0, 5).map(([ic, l, to]) => <Link key={to} to={to} className="sc"><span className="sc-ico"><Icon name={ic} size={22} /></span>{l}</Link>)}
      </nav>
      {infoCard && d.persons.length > 0 && (
        <div className="quick-card">
          <span className="qc-label"><Icon name="idCard" size={16} />Thẻ thông tin nhanh <small>đi tiêm, đi khám, làm giấy tờ</small></span>
          <div className="qc-chips">{d.persons.map((p) => <Link key={p.id} to={`/the-thong-tin?nguoi=${p.id}`} className="chip">{p.nickname || p.full_name}</Link>)}</div>
        </div>)}
    </>
  );
}

const SRC: Record<string, [IconName, string]> = {
  event: ['calendar', 'sage'], person_event: ['cake', 'clay'], bill: ['receipt', 'warn'], vaccine: ['syringe', 'sky'], document: ['file', 'sand'],
  task: ['checkCircle', 'sage'], capsule: ['hourglass', 'gold'],
};
function Timeline({ d }: { d: Home }) {
  const t = todayVN();
  const day = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
  const groups = useMemo(() => {
    const m = new Map<string, Agenda[]>();
    for (const a of [...d.agenda].sort((x, y) => x.starts_at.localeCompare(y.starts_at))) { const k = day(a.starts_at); m.set(k, [...(m.get(k) ?? []), a]); }
    return [...m.entries()].slice(0, 4);
  }, [d.agenda]);
  const label = (k: string) => (k === t ? 'Hôm nay' : k === addDays(t, 1) ? 'Ngày mai' : new Date(k + 'T12:00:00+07:00').toLocaleDateString('vi-VN', { weekday: 'long', day: '2-digit', month: '2-digit', timeZone: 'Asia/Ho_Chi_Minh' }));
  let shown = 0;
  return (
    <Section title="Hôm nay & sắp tới" icon="clock" link="/lich" linkText="Mở lịch">
      {groups.length === 0 ? <EmptyHint to="/lich" action="Thêm lịch">7 ngày tới chưa có lịch nào.</EmptyHint> : (
        <ol className="tl">
          {groups.map(([k, list]) => (
            <li key={k} className="tl-day">
              <div className={`tl-date ${k === t ? 'is-today' : ''}`}>{label(k)}</div>
              <ul>{list.filter(() => shown++ < 9).map((a, i) => { const [ic, tone] = SRC[a.source] ?? ['circle', 'sage']; return (
                <li key={i} className="tl-item">
                  <span className={`tl-dot tone-${tone}`}><Icon name={ic} size={16} /></span>
                  <Link to={a.link} className="tl-body">
                    <span className="tl-title">{a.title}</span>
                    <span className="tl-meta">{a.all_day ? 'Cả ngày' : new Date(a.starts_at).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' })}{a.detail && !['bill', 'document'].includes(a.source) ? ` · ${a.detail}` : ''}</span>
                  </Link>
                </li>); })}</ul>
            </li>))}
        </ol>)}
    </Section>
  );
}

const STATUS: Record<Task['status'], [string, string]> = { todo: ['Chưa làm', 'st-todo'], doing: ['Đang làm', 'st-doing'], done: ['Xong', 'st-done'] };
function Chores({ d, onChanged }: { d: Home; onChanged: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const t = todayVN();
  const [scope, setScope] = useState<'mine' | 'all'>('mine');
  const [busy, setBusy] = useState<string | null>(null);
  const [local, setLocal] = useState<Record<string, Task['status']>>({});
  const name = (u: string | null) => d.members.find((m) => m.user_id === u)?.display_name ?? '';
  const editable = (x: Task) => x.owner_id === perms.userId || x.assignee === perms.userId || (x.visibility === 'family' && perms.can('tasks', 'edit')) || (x.visibility === 'admins' && perms.isAdmin);
  const list = d.tasks.map((x) => ({ ...x, status: local[x.id] ?? x.status }))
    .filter((x) => (scope === 'all' || x.assignee === perms.userId || (!x.assignee && x.owner_id === perms.userId)))
    .filter((x) => x.status !== 'done' || (local[x.id] === 'done'))
    .slice(0, 6);
  const total = d.tasks.filter((x) => scope === 'all' || x.assignee === perms.userId).length;
  const doneCount = d.tasks.filter((x) => (local[x.id] ?? x.status) === 'done' && (scope === 'all' || x.assignee === perms.userId)).length;
  const toggle = async (x: Task) => {
    const next = x.status === 'done' ? 'todo' : 'done';
    setBusy(x.id);
    try { await unwrap(tasks().from('tasks').update({ status: next }).eq('id', x.id)); setLocal((s) => ({ ...s, [x.id]: next })); if (next === 'done') toast.ok(x.points ? `Xong! +${x.points} điểm` : 'Đã xong'); onChanged(); }
    catch (e) { toast.error(e); } finally { setBusy(null); }
  };
  return (
    <Section title="Việc nhà" icon="checkCircle" link="/cong-viec">
      <div className="h-tabs" role="tablist">
        <button role="tab" aria-selected={scope === 'mine'} className={scope === 'mine' ? 'on' : ''} onClick={() => setScope('mine')}>{perms.isChild ? 'Của con' : 'Của tôi'}</button>
        <button role="tab" aria-selected={scope === 'all'} className={scope === 'all' ? 'on' : ''} onClick={() => setScope('all')}>Cả nhà</button>
        {total > 0 && <span className="h-progress"><span style={{ width: `${(doneCount / total) * 100}%` }} /></span>}
      </div>
      {list.length === 0 ? <EmptyHint to="/cong-viec" action="Mở công việc">{scope === 'mine' ? (perms.isChild ? 'Con đã xong hết việc. Giỏi quá!' : 'Bạn không còn việc nào. Tuyệt!') : 'Cả nhà đã xong hết việc.'}</EmptyHint> : (
        <ul className="chores">{list.map((x) => {
          const late = x.status !== 'done' && x.due_on && x.due_on < t;
          return (
            <li key={x.id} className={x.status === 'done' ? 'is-done' : ''}>
              <button className="chk" aria-label={x.status === 'done' ? `Bỏ đánh dấu xong: ${x.title}` : `Đánh dấu xong: ${x.title}`} aria-pressed={x.status === 'done'}
                disabled={!editable(x) || busy === x.id} onClick={() => void toggle(x)}>
                {busy === x.id ? <span className="spinner" /> : <Icon name={x.status === 'done' ? 'checkCircle' : 'circle'} size={24} />}
              </button>
              <div className="chore-body">
                <span className="chore-title">{x.title}</span>
                <span className="chore-meta">
                  <span className={`st ${STATUS[x.status][1]}`}>{STATUS[x.status][0]}</span>
                  {x.due_on && <span className={late ? 'late' : ''}>{late ? 'Quá hạn ' : ''}{x.due_on === t ? 'Hôm nay' : fmtDate(x.due_on).slice(0, 5)}</span>}
                  {x.priority === 1 && x.status !== 'done' && <span className="late">Gấp</span>}
                </span>
              </div>
              {x.assignee ? <span className="who" title={`Phụ trách: ${name(x.assignee)}`}><Avatar name={name(x.assignee) || '?'} size={30} /></span> : <span className="who who-none">Chưa giao</span>}
            </li>);
        })}</ul>)}
    </Section>
  );
}

const CAT_COLORS = ['#5F7F67', '#C47A4F', '#D8B878', '#A88B6E', '#8FA9B8', '#C9B9A6'];
function Donut({ cats, total }: { cats: Cat[]; total: number }) {
  const r = 42, c = 2 * Math.PI * r;
  let off = 0;
  return (
    <svg viewBox="0 0 110 110" className="donut" role="img" aria-label="Chi tiêu theo danh mục">
      <circle cx="55" cy="55" r={r} fill="none" stroke="var(--line)" strokeWidth="13" />
      {cats.map((x, i) => { const len = total ? (x.total / total) * c : 0; const el = <circle key={i} cx="55" cy="55" r={r} fill="none" stroke={CAT_COLORS[i]} strokeWidth="13"
        strokeDasharray={`${Math.max(len - 1.5, 0)} ${c}`} strokeDashoffset={-off} transform="rotate(-90 55 55)" strokeLinecap="butt" />; off += len; return el; })}
    </svg>
  );
}
/** KHU VỰC RIÊNG — tài chính tháng (chỉ con số tổng) + hóa đơn. Ẩn số cho đến khi xác thực lại. */
function PrivateArea({ d }: { d: Home }) {
  const perms = usePerms();
  const reauth = useReauth();
  const outbox = useOutbox();
  const [open, setOpen] = useState(() => reauth.isFresh());
  useEffect(() => { if (!open) return; const t = setTimeout(() => setOpen(false), 5 * 60_000); return () => clearTimeout(t); }, [open]);
  const ov = d.ov;
  const income = Number(ov?.income ?? 0), expense = Number(ov?.expense ?? 0), net = income - expense;
  const cats = (ov?.by_category ?? []).map((c) => ({ category_id: null, name: c.name, total: Number(c.total) }));
  const total = cats.reduce((a, x) => a + x.total, 0);
  const shown = cats.slice(0, 5).concat(cats.length > 5 ? [{ category_id: null, name: 'Khác', total: cats.slice(5).reduce((a, x) => a + x.total, 0) }] : []);
  const budget = ov?.budget ?? null;
  const pct = budget && Number(budget.budget) ? Math.round((Number(budget.spent) / Number(budget.budget)) * 100) : 0;
  const nextBill = [...d.unpaid].sort((a, b) => (a.due_date ?? '9').localeCompare(b.due_date ?? '9'))[0];
  const overdue = d.unpaid.filter((b) => b.status === 'overdue').length;
  const hasMoney = perms.canFinance && ov;
  const hasBills = perms.can('bills');
  if (!hasMoney && !hasBills) return null;
  return (
    <Section title="Khu vực riêng" icon="lock" link={open ? (hasMoney ? '/tai-chinh' : '/hoa-don') : undefined} linkText="Chi tiết" className="money private">
      {!open ? (
        <div className="pa-locked">
          <p>Tài chính tháng{hasBills ? ' và hóa đơn' : ''} chỉ hiện với bạn, sau khi xác thực lại. Người khác dùng chung máy không nhìn thấy số liệu.</p>
          {overdue > 0 && <p className="h-note warn" style={{ margin: 0 }}>Có hóa đơn cần chú ý.</p>}
          <button className="btn" onClick={async () => { if (await reauth.ensure('Mở khu vực riêng (tài chính, hóa đơn) cần xác thực lại.')) setOpen(true); }}>
            <Icon name="lock" size={16} /> Mở khu vực riêng</button>
        </div>
      ) : <>
        {outbox.items.length > 0 && <p className="h-note warn">{outbox.items.length} khoản ghi lúc mất mạng đang chờ đồng bộ.</p>}
        {hasMoney && <>
          <div className="money-top">
            <div><span className="kpi-label">Đã chi tháng này</span><span className="kpi">{vnd(expense)}</span></div>
            <div className="money-sub"><span><i className="dot-in" />Thu {vndShort(income)}</span><span><i className={net < 0 ? 'dot-neg' : 'dot-pos'} />Còn {vndShort(net)}</span></div>
          </div>
          {budget ? (
            <div className="budget">
              <div className="budget-row"><span>Ngân sách {budget.overall ? 'tháng' : 'các danh mục'}</span><b className={pct > 100 ? 'neg' : ''}>{pct}%</b></div>
              <div className="bar-soft"><span className={pct > 100 ? 'over' : pct > 85 ? 'near' : ''} style={{ width: `${Math.min(pct, 100)}%` }} /></div>
              <span className="budget-foot">{vndShort(Number(budget.spent))} / {vndShort(Number(budget.budget))}{pct > 100 ? ` · vượt ${vndShort(Number(budget.spent) - Number(budget.budget))}` : ` · còn ${vndShort(Number(budget.budget) - Number(budget.spent))}`}</span>
            </div>
          ) : perms.can('finance', 'edit') ? <EmptyHint to="/tai-chinh?tab=budgets" action="Đặt ngân sách">Chưa đặt ngân sách tháng.</EmptyHint> : null}
          {total > 0 ? (
            <div className="cats">
              <Donut cats={shown} total={total} />
              <ul>{shown.map((x, i) => <li key={i}><i style={{ background: CAT_COLORS[i] }} /><span>{x.name}</span><b>{Math.round((x.total / total) * 100)}%</b></li>)}</ul>
            </div>
          ) : <EmptyHint>Tháng này chưa có khoản chi nào.</EmptyHint>}
        </>}
        {hasBills && (
          <Link to="/hoa-don" className={`pa-bill ${overdue ? 'is-warn' : ''}`}>
            <span className="tile-ico tone-warn"><Icon name="receipt" size={18} /></span>
            <span><b>{d.unpaid.length ? `${d.unpaid.length} hóa đơn chưa trả${overdue ? ` · ${overdue} quá hạn` : ''}` : 'Hóa đơn đã trả hết'}</b>
              <small>{nextBill ? `${nextBill.utility_name}${nextBill.due_date ? ` · hạn ${fmtDate(nextBill.due_date).slice(0, 5)}` : ''}` : 'Không có hóa đơn chờ'}</small></span>
          </Link>)}
        <button className="btn ghost small pa-close" onClick={() => setOpen(false)}><Icon name="lock" size={14} /> Khóa lại</button>
      </>}
    </Section>
  );
}

function Tiles({ d }: { d: Home }) {
  const perms = usePerms();
  const t = todayVN();
  const ev = d.events.slice().sort((a, b) => a.days_left - b.days_left)[0];
  const rel = (n: number) => (n === 0 ? 'hôm nay' : n === 1 ? 'ngày mai' : `còn ${n} ngày`);
  const pname = (id: string) => { const p = d.persons.find((x) => x.id === id); return p ? p.nickname || p.full_name : ''; };
  const tiles: { icon: IconName; tone: string; title: string; value: string; sub: string; to: string; warn?: boolean }[] = [];
  if (perms.canShopping) tiles.push({ icon: 'cart', tone: 'clay', title: 'Mua sắm', value: d.toBuy.length ? `${d.toBuy.length} món cần mua` : 'Không cần mua gì', sub: d.toBuy.slice(0, 3).map((x) => x.name).join(', ') || 'Danh sách trống', to: '/mua-sam' });
  if (perms.can('health')) tiles.push({ icon: 'syringe', tone: 'sky', title: 'Tiêm chủng', value: d.vac ? rel(Math.round((Date.parse(d.vac.next_due_on) - Date.parse(t)) / 864e5)) : 'Chưa có hẹn', sub: d.vac ? `${d.vac.vaccine} · ${pname(d.vac.person_id)} · ${fmtDate(d.vac.next_due_on).slice(0, 5)}` : 'Ghi lịch tiêm để được nhắc', to: '/suc-khoe' });
  tiles.push({ icon: ev?.kind === 'death_anniversary' ? 'candle' : 'cake', tone: 'gold', title: 'Sinh nhật & ngày giỗ', value: ev ? rel(ev.days_left) : 'Chưa có', sub: ev ? `${ev.title}${ev.lunar_label ? ` · ${ev.lunar_label}` : ''}` : 'Thêm ngày sinh trong hồ sơ', to: ev ? `/thanh-vien/${ev.person_id}` : '/thanh-vien' });
  if (perms.can('baby')) tiles.push({ icon: 'baby', tone: 'sage', title: 'Cột mốc của bé', value: d.mile ? d.mile.title : 'Chưa có', sub: d.mile ? `${pname(d.mile.person_id)} · ${fmtDate(d.mile.occurred_on)}` : 'Ghi lại lần đầu của bé', to: '/hanh-trinh-cua-be' });
  if (!tiles.length) return null;
  return (
    <div className="tiles">{tiles.map((x) => (
      <Link key={x.title} to={x.to} className={`tile-i ${x.warn ? 'is-warn' : ''}`}>
        <span className={`tile-ico tone-${x.tone}`}><Icon name={x.icon} size={20} /></span>
        <span className="tile-t">{x.title}</span>
        <span className="tile-v">{x.value}</span>
        <span className="tile-s">{x.sub}</span>
      </Link>))}</div>
  );
}

function Memories({ d }: { d: Home }) {
  const urls = useUrls([...d.photos.map((p) => p.thumb_file_id), ...d.otd.map((o) => o.thumb_file_id)]);
  if (!d.photos.length && !d.otd.length && !d.caps.length) return <Section title="Kỷ niệm gia đình" icon="image" link="/album"><EmptyHint to="/album" action="Thêm ảnh">Chưa có ảnh nào.</EmptyHint></Section>;
  const otd = d.otd[0];
  return (
    <Section title="Kỷ niệm gia đình" icon="image" link="/album" linkText="Album">
      {otd && (
        <Link to={`/album?anh=${otd.item_id}`} className="otd">
          {urls[otd.thumb_file_id ?? ''] && <img src={urls[otd.thumb_file_id!]} alt="" />}
          <span className="otd-cap"><small>Ngày này năm xưa</small><b>{otd.years_ago} năm trước</b></span>
        </Link>)}
      {d.photos.length > 0 && <div className="mosaic">{d.photos.slice(0, otd ? 4 : 6).map((p) => (
        <Link key={p.id} to={`/album?anh=${p.id}`} className="mo">{urls[p.thumb_file_id ?? ''] ? <img src={urls[p.thumb_file_id!]} alt={p.caption ?? ''} /> : <Icon name="image" />}
          {p.media_type === 'video' && <span className="mo-play">▶</span>}</Link>))}</div>}
      {d.caps.map((c) => (
        <Link key={c.capsule_id} to="/hop-thoi-gian" className="cap-row"><span className="tile-ico tone-gold"><Icon name="hourglass" size={18} /></span>
          <span><b>{c.title}</b><small>{c.is_open ? 'Đã mở — đọc ngay' : `Mở ngày ${fmtDate(c.open_on)} · còn ${c.days_left} ngày`}</small></span></Link>))}
    </Section>
  );
}

function Notes({ d }: { d: Home }) {
  return (
    <Section title="Thông báo mới" icon="bell" link="/thong-bao">
      {d.notes.length === 0 ? <EmptyHint>Không có thông báo chưa đọc.</EmptyHint> :
        <ul className="notes">{d.notes.map((n) => <li key={n.id}><span className="n-dot" /><span><b>{n.title}</b><small>{fmtDateTime(n.created_at)}</small></span></li>)}</ul>}
    </Section>
  );
}

function Backup({ d }: { d: Home }) {
  const b = d.backup;
  const ageH = b ? (Date.now() - new Date(b.finished_at).getTime()) / 3.6e6 : null;
  const ok = b && b.status === 'success' && b.verified && ageH! < 36;
  return (
    <Section title="Sao lưu" icon="save" link="/sao-luu" linkText="Chi tiết">
      <p className={`h-note ${ok ? 'ok' : 'warn'}`}>{!b ? 'Chưa có bản sao lưu nào — hoàn tất SETUP bước 7.' : ok ? `Bản gần nhất ${fmtDateTime(b.finished_at)} · đã khôi phục thử ✓` : `Bản gần nhất ${b.status === 'success' ? 'đã cũ' : 'bị lỗi'} (${fmtDateTime(b.finished_at)}).`}</p>
    </Section>
  );
}

function Skeleton() {
  return <div className="home-grid">{['full', 'full', 'main', 'side', 'main', 'side'].map((s, i) => <div key={i} className={`hb size-${s}`}><div className="skel" style={{ height: i === 0 ? 170 : 220 }} /></div>)}</div>;
}

// Trẻ em: việc của con lên đầu, không có khu vực người lớn.
const KID_HOME = ['loi_chao', 'viec', 'the_thong_tin', 'hom_nay', 'ky_niem', 'tien_ich', 'thanh_vien', 'thong_bao'];

// ---------------------------------------------------------------- trang
export function Dashboard() {
  const { me } = useAuth();
  const perms = usePerms();
  const { prefs } = useUiPrefs();
  const [customize, setCustomize] = useState(() => new URLSearchParams(currentSearch()).has('tuy-chinh'));
  const home = useHomeData();
  const d = home.data;
  const blocks: Record<string, ReactNode> = d ? {
    loi_chao: <Greeting d={d} />,
    thanh_vien: <Members d={d} />,
    the_thong_tin: <Shortcuts d={d} />,
    hom_nay: perms.can('calendar') ? <Timeline d={d} /> : null,
    viec: perms.can('tasks') ? <Chores d={d} onChanged={() => {}} /> : null,
    tai_chinh: perms.canFinance || perms.can('bills') ? <PrivateArea d={d} /> : null,
    tien_ich: <Tiles d={d} />,
    ky_niem: perms.can('album') || perms.can('time_capsule') ? <Memories d={d} /> : null,
    thong_bao: <Notes d={d} />,
    sao_luu: perms.isAdmin ? <Backup d={d} /> : null,
  } : {};
  const saved = prefs.home_blocks;
  const base = perms.isChild ? KID_HOME : DEFAULT_HOME;
  const order = saved
    ? [...saved.filter((k) => k in blocks || !d), ...base.filter((k) => !saved.includes(k) && !LEGACY_HOME.includes(k))]
    : base;
  return (
    <div className={`home ${perms.isChild ? 'kid' : ''}`}>
      {perms.role && ['owner', 'admin'].includes(perms.role) && !perms.aal2 && <div className="alert warn">Phiên này chưa xác thực 2 lớp nên đang ở quyền thường.</div>}
      {me && me.has_mfa && me.recovery_codes_left < 3 && <div className="alert warn">Bạn chỉ còn {me.recovery_codes_left} mã khôi phục. <Link to="/bao-mat">Tạo bộ mã mới</Link>.</div>}
      {home.loading && !d ? <Skeleton /> : (
        <div className="home-grid">
          {order.map((k) => blocks[k] ? <div key={k} className={`hb size-${HOME_BLOCKS.find((b) => b[0] === k)?.[2] ?? 'full'}`}>{blocks[k]}</div> : null)}
        </div>)}
      <div className="home-foot"><button className="btn ghost small" onClick={() => setCustomize(true)}><Icon name="settings" size={16} /> Tùy chỉnh trang chính</button></div>
      {customize && <HomeCustomizer onClose={() => setCustomize(false)} />}
    </div>
  );
}
