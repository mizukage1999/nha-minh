// Định dạng & tính toán ngày tháng (giờ Việt Nam). Có kiểm thử: format.test.ts
export const TZ = 'Asia/Ho_Chi_Minh';

export function todayVN(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ }).format(now);   // YYYY-MM-DD
}

function parseYmd(s: string): [number, number, number] {
  const [y, m, d] = s.slice(0, 10).split('-').map(Number);
  return [y, m, d];
}

function daysInMonth(y: number, m: number): number { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }

/** Tuổi chính xác theo năm/tháng/ngày, tổng số tháng và tổng số ngày.
 *  Cộng đủ số tháng vào ngày sinh (ngày 31 rơi vào tháng ngắn thì lấy ngày cuối tháng), phần dư tính bằng ngày. */
export function ageParts(birth: string, until: string = todayVN()) {
  const [by, bm, bd] = parseYmd(birth);
  const [ty, tm, td] = parseYmd(until);
  const utc = (y: number, m: number, d: number) => Date.UTC(y, m - 1, d);
  const addMonths = (n: number) => {
    const y = by + Math.floor((bm - 1 + n) / 12); const m = ((bm - 1 + n) % 12) + 1;
    return utc(y, m, Math.min(bd, daysInMonth(y, m)));
  };
  const end = utc(ty, tm, td);
  let totalMonths = (ty - by) * 12 + (tm - bm);
  while (totalMonths > 0 && addMonths(totalMonths) > end) totalMonths--;
  const days = Math.round((end - addMonths(totalMonths)) / 86400000);
  const totalDays = Math.round((end - utc(by, bm, bd)) / 86400000);
  return { years: Math.floor(totalMonths / 12), months: totalMonths % 12, days, totalMonths, totalDays };
}

export function ageLabel(birth: string | null, until?: string | null): string {
  if (!birth) return '';
  const a = ageParts(birth, until ?? todayVN());
  if (a.totalDays < 0) return '';
  if (a.years < 1) return a.totalMonths < 1 ? `${a.totalDays} ngày tuổi` : `${a.totalMonths} tháng ${a.days} ngày tuổi`;
  if (a.years < 6) return `${a.years} tuổi ${a.months} tháng`;
  return `${a.years} tuổi`;
}

export function fmtDate(s: string | null | undefined): string {
  if (!s) return '';
  const [y, m, d] = parseYmd(s);
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y}`;
}

export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return '';
  return new Intl.DateTimeFormat('vi-VN', { timeZone: TZ, dateStyle: 'short', timeStyle: 'short' }).format(new Date(s));
}

export function relativeDays(n: number): string {
  if (n === 0) return 'Hôm nay';
  if (n === 1) return 'Ngày mai';
  return `Còn ${n} ngày`;
}

export function fmtBytes(n: number | null | undefined): string {
  if (!n) return '0 B';
  const u = ['B', 'KB', 'MB', 'GB', 'TB']; let i = 0; let v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(v < 10 && i > 0 ? 1 : 0)} ${u[i]}`;
}

export function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  return (parts.length > 1 ? parts[parts.length - 1][0] : parts[0]?.[0] ?? '?').toUpperCase();
}

/** Bỏ dấu tiếng Việt để tìm kiếm không phân biệt dấu. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
}
