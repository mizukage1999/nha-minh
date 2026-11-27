// MODULE 07 — Lịch và kế hoạch: lịch tháng tổng hợp (sự kiện, sinh nhật/giỗ âm lịch, hóa đơn, giấy tờ hết hạn,
// lịch tiêm, việc nhà, hộp thời gian), sự kiện lặp lại, nhắc trước giờ hẹn, xuất tệp .ics cho Google/Apple Calendar.
import { useMemo, useState } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, todayVN } from '../lib/format';
import { useRouter } from '../lib/router';
import { calendar } from '../lib/supabase';
import { Empty, ErrorBox, Loading, PageHead, useLoad, useToast } from '../ui/kit';
import { RecordForm, TrashButton, useCanEdit, useRefs, type Field } from '../ui/crud';

interface AgendaRow { source: string; ref_id: string; title: string; starts_at: string; ends_at: string | null; all_day: boolean; category: string; link: string; detail: string | null }
interface Ev { id: string; owner_id: string; visibility: string; title: string; category: string; starts_at: string; ends_at: string | null; all_day: boolean; location: string | null;
  notes: string | null; recurrence: string; recur_until: string | null; remind_minutes: number[] }

export const CATS: [string, string, string][] = [['gia_dinh', 'Gia đình', '#8B5E3C'], ['kham', 'Khám bệnh', '#A63D2F'], ['hoc', 'Học', '#4F7A4A'], ['cong_viec', 'Công việc', '#5E6E8C'],
  ['ky_niem', 'Kỷ niệm, giỗ', '#A86A12'], ['du_lich', 'Du lịch', '#2F7F86'], ['khac', 'Khác', '#9A8571']];
const catColor = (c: string) => CATS.find(([k]) => k === c)?.[2] ?? '#9A8571';
const SRC_ICON: Record<string, string> = { event: '', person_event: '🎂', bill: '🧾', vaccine: '💉', document: '📄', task: '✅', capsule: '⏳' };
const REMIND: [string, string][] = [['', 'Không nhắc'], ['0', 'Đúng giờ'], ['15', 'Trước 15 phút'], ['60', 'Trước 1 giờ'], ['180', 'Trước 3 giờ'], ['1440', 'Trước 1 ngày'], ['10080', 'Trước 1 tuần']];
const FIELDS: Field[] = [
  { key: 'title', label: 'Việc gì', required: true, max: 200, wide: true, placeholder: 'Họp phụ huynh, đưa bé đi tiêm…' },
  { key: 'category', label: 'Loại', type: 'select', options: CATS.map(([k, l]) => [k, l]), required: true },
  { key: 'all_day', label: 'Cả ngày', type: 'check' },
  { key: 'starts_at', label: 'Bắt đầu', type: 'datetime', required: true }, { key: 'ends_at', label: 'Kết thúc', type: 'datetime' },
  { key: 'location', label: 'Ở đâu', max: 300 },
  { key: 'recurrence', label: 'Lặp lại', type: 'select', required: true, options: [['none', 'Không lặp'], ['daily', 'Hằng ngày'], ['weekly', 'Hằng tuần'], ['monthly', 'Hằng tháng'], ['yearly', 'Hằng năm']] },
  { key: 'recur_until', label: 'Lặp đến ngày', type: 'date' },
  { key: 'remind', label: 'Nhắc', type: 'select', options: REMIND.slice(1), hint: 'Thông báo trong ứng dụng + đẩy lên điện thoại' },
  { key: 'notes', label: 'Ghi chú', type: 'textarea', max: 4000 },
];

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const vnDay = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'Asia/Ho_Chi_Minh' });
const vnTime = (iso: string) => new Date(iso).toLocaleTimeString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh', hour: '2-digit', minute: '2-digit' });

/** Lưới 6 tuần (bắt đầu thứ Hai) chứa tháng. */
export function monthGrid(year: number, month: number) {
  const first = new Date(year, month, 1);
  const start = new Date(first); start.setDate(1 - ((first.getDay() + 6) % 7));
  return Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return ymd(d); });
}

/** Tệp iCalendar (.ics) từ danh sách sự kiện — mở được bằng Google Calendar, Apple Calendar, Outlook. */
export function buildIcs(events: Ev[]): string {
  const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
  const stamp = (iso: string) => new Date(iso).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const day = (iso: string) => vnDay(iso).replace(/-/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//NHA MINH//Family Hub//VI', 'CALSCALE:GREGORIAN'];
  for (const e of events) {
    lines.push('BEGIN:VEVENT', `UID:${e.id}@nha-minh`, `DTSTAMP:${stamp(new Date().toISOString())}`, `SUMMARY:${esc(e.title)}`);
    if (e.all_day) { lines.push(`DTSTART;VALUE=DATE:${day(e.starts_at)}`); }
    else { lines.push(`DTSTART:${stamp(e.starts_at)}`); if (e.ends_at) lines.push(`DTEND:${stamp(e.ends_at)}`); }
    if (e.recurrence !== 'none') lines.push(`RRULE:FREQ=${e.recurrence.toUpperCase()}${e.recur_until ? `;UNTIL=${e.recur_until.replace(/-/g, '')}T235959Z` : ''}`);
    if (e.location) lines.push(`LOCATION:${esc(e.location)}`);
    if (e.notes) lines.push(`DESCRIPTION:${esc(e.notes)}`);
    lines.push('END:VEVENT');
  }
  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function CalendarPage() {
  const perms = usePerms();
  const toast = useToast();
  const { navigate } = useRouter();
  const refs = useRefs();
  const canEdit = useCanEdit('calendar');
  const t = todayVN();
  const [ym, setYm] = useState<[number, number]>([Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1]);
  const [sel, setSel] = useState(t);
  const [form, setForm] = useState<{ row: Record<string, unknown> | null } | null>(null);
  const grid = useMemo(() => monthGrid(ym[0], ym[1]), [ym]);
  const data = useLoad(() => unwrap(calendar().rpc('agenda', { p_family: perms.familyId, p_from: grid[0], p_to: grid[41] })) as Promise<AgendaRow[]>, [grid[0], perms.familyId]);
  const byDay = useMemo(() => {
    const m: Record<string, AgendaRow[]> = {};
    for (const a of data.data ?? []) (m[vnDay(a.starts_at)] ??= []).push(a);
    for (const k in m) m[k].sort((a, b) => Number(b.all_day) - Number(a.all_day) || a.starts_at.localeCompare(b.starts_at));
    return m;
  }, [data.data]);
  if (!perms.can('calendar')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem lịch.</Empty>;
  const openEvent = async (id: string) => {
    try { const e = await unwrap(calendar().from('events').select('*').eq('id', id).single()) as Ev; setForm({ row: { ...e, remind: e.remind_minutes[0] != null ? String(e.remind_minutes[0]) : '' } }); }
    catch (err) { toast.error(err); }
  };
  const exportIcs = async () => {
    try {
      const evs = await unwrap(calendar().from('events').select('*')) as Ev[];
      const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([buildIcs(evs)], { type: 'text/calendar;charset=utf-8' }));
      a.download = 'lich-nha-minh.ics'; a.click(); URL.revokeObjectURL(a.href);
      toast.ok(`Đã xuất ${evs.length} sự kiện`);
    } catch (e) { toast.error(e); }
  };
  const label = new Date(ym[0], ym[1], 1).toLocaleDateString('vi-VN', { month: 'long', year: 'numeric' });
  const dayItems = byDay[sel] ?? [];
  return (
    <div>
      <PageHead title="Lịch gia đình" sub="Sự kiện, sinh nhật và ngày giỗ (âm lịch), hóa đơn, lịch tiêm, giấy tờ hết hạn, việc nhà — chung một chỗ.">
        <button className="btn secondary" onClick={() => void exportIcs()}>⬇ Xuất .ics</button>
        {perms.can('calendar', 'create') && <button className="btn" onClick={() => setForm({ row: null })}>+ Sự kiện</button>}
      </PageHead>
      <div className="row" style={{ marginBottom: 10 }}>
        <button className="btn ghost small" aria-label="Tháng trước" onClick={() => setYm(([y, m]) => (m === 0 ? [y - 1, 11] : [y, m - 1]))}>‹</button>
        <b style={{ minWidth: 150, textAlign: 'center', textTransform: 'capitalize' }}>{label}</b>
        <button className="btn ghost small" aria-label="Tháng sau" onClick={() => setYm(([y, m]) => (m === 11 ? [y + 1, 0] : [y, m + 1]))}>›</button>
        <button className="btn ghost small" onClick={() => { setYm([Number(t.slice(0, 4)), Number(t.slice(5, 7)) - 1]); setSel(t); }}>Hôm nay</button>
      </div>
      {data.loading && !data.data ? <Loading /> : data.error ? <ErrorBox error={data.error} onRetry={data.reload} /> : (
        <div className="cal-layout">
          <div className="card cal">
            {['T2', 'T3', 'T4', 'T5', 'T6', 'T7', 'CN'].map((d) => <div key={d} className="cal-head">{d}</div>)}
            {grid.map((d) => {
              const items = byDay[d] ?? [];
              const out = Number(d.slice(5, 7)) - 1 !== ym[1];
              return (
                <button key={d} className={`cal-day ${out ? 'out' : ''} ${d === t ? 'today' : ''} ${d === sel ? 'sel' : ''}`} onClick={() => setSel(d)} aria-label={`${fmtDate(d)}: ${items.length} mục`}>
                  <span className="cal-num">{Number(d.slice(8))}</span>
                  {items.slice(0, 3).map((a, i) => <span key={i} className="cal-item" style={{ borderLeftColor: catColor(a.category) }}>{SRC_ICON[a.source]}{a.title}</span>)}
                  {items.length > 3 && <span className="faint" style={{ fontSize: '.7rem' }}>+{items.length - 3}</span>}
                </button>
              );
            })}
          </div>
          <div className="card">
            <div className="card-head"><h2>{fmtDate(sel)}</h2>{perms.can('calendar', 'create') && <button className="btn small secondary" onClick={() => setForm({ row: { starts_at: `${sel}T09:00:00+07:00`, all_day: false, category: 'gia_dinh', recurrence: 'none', remind: '60' } })}>+ Thêm</button>}</div>
            {dayItems.length === 0 ? <p className="faint">Không có gì.</p> : <ul className="list">{dayItems.map((a, i) => (
              <li key={i} className="row" style={{ alignItems: 'flex-start' }}>
                <span className="dot" style={{ background: catColor(a.category), marginTop: 6 }} />
                <div className="grow">
                  <button className="link-plain" onClick={() => (a.source === 'event' ? void openEvent(a.ref_id) : navigate(a.link))}>{SRC_ICON[a.source]} <b>{a.title}</b></button>
                  <div className="faint">{a.all_day ? 'Cả ngày' : vnTime(a.starts_at) + (a.ends_at && a.ends_at !== a.starts_at ? ' – ' + vnTime(a.ends_at) : '')}{a.detail ? ' · ' + a.detail : ''}</div>
                </div>
              </li>))}</ul>}
          </div>
        </div>
      )}
      {form && <RecordForm title={form.row?.id ? 'Sửa sự kiện' : 'Sự kiện mới'} schema="calendar" table="events" fields={FIELDS} refs={refs.data}
        initial={form.row?.id ? form.row : null} defaults={form.row?.id ? undefined : { category: 'gia_dinh', recurrence: 'none', remind: '60', ...(form.row ?? {}) }}
        transform={(row) => { const { remind, ...rest } = row as Record<string, unknown> & { remind?: string };
          return { ...rest, remind_minutes: remind !== undefined && remind !== null && remind !== '' ? [Number(remind)] : [] }; }}
        footer={form.row?.id && canEdit(form.row as { owner_id: string; visibility: string }) ? <TrashButton table="calendar.events" id={form.row.id as string} label="Xóa sự kiện" onDone={() => { setForm(null); data.reload(); }} /> : undefined}
        onClose={() => setForm(null)} onSaved={() => { setForm(null); data.reload(); }} />}
    </div>
  );
}
