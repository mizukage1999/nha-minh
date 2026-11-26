// Tiền Việt: hiển thị và đọc số tiền gõ nhanh. Có kiểm thử: money.test.ts

/** 1234567 → "1.234.567 đ" */
export function vnd(n: number | null | undefined, withUnit = true): string {
  if (n === null || n === undefined || Number.isNaN(n)) return '';
  const s = Math.round(n).toLocaleString('vi-VN');
  return withUnit ? `${s} đ` : s;
}

/** Rút gọn: 1.250.000 → "1,25 tr"; 45.000 → "45k" */
export function vndShort(n: number): string {
  const a = Math.abs(n), sign = n < 0 ? '−' : '';
  if (a >= 1e9) return `${sign}${trim(a / 1e9)} tỷ`;
  if (a >= 1e6) return `${sign}${trim(a / 1e6)} tr`;
  if (a >= 1e3) return `${sign}${trim(a / 1e3)}k`;
  return `${sign}${a}`;
}
function trim(x: number) { return (Math.round(x * 100) / 100).toString().replace('.', ','); }

/**
 * Đọc số tiền gõ tắt: "45k" "45 nghìn" "1tr2" "1.2tr" "1,5 triệu" "2 tỷ" "45.000" "45000" "1 củ".
 * Trả về số đồng (nguyên dương) hoặc null nếu không hiểu.
 */
export function parseMoney(input: string): number | null {
  let s = input.trim().toLowerCase().replace(/\s+/g, '').replace(/đồng|vnd|vnđ|đ$/g, '');
  if (!s) return null;
  const units: [RegExp, number][] = [[/(tỷ|ty|tỉ|b)$/, 1e9], [/(triệu|trieu|tr|củ|cu|m)$/, 1e6], [/(nghìn|nghin|ngàn|ngan|k)$/, 1e3]];
  // Dạng "1tr2" = 1.200.000, "2tỷ5" = 2.500.000.000, "1k5" = 1.500
  const mixed = s.match(/^(\d+)(tỷ|ty|tỉ|triệu|trieu|tr|củ|cu|nghìn|nghin|k)(\d{1,3})$/);
  if (mixed) {
    const mult = units.find(([re]) => re.test(mixed[2]))![1];
    const frac = Number(`0.${mixed[3]}`);
    return Math.round((Number(mixed[1]) + frac) * mult);
  }
  let mult = 1;
  for (const [re, m] of units) if (re.test(s)) { mult = m; s = s.replace(re, ''); break; }
  if (mult === 1) {
    // Không có đơn vị: dấu chấm/phẩy là phân cách hàng nghìn ("45.000", "1,250,000")
    if (!/^\d{1,3}([.,]\d{3})*$|^\d+$/.test(s)) return null;
    const v = Number(s.replace(/[.,]/g, ''));
    return v > 0 ? v : null;
  }
  // Có đơn vị: dấu phẩy/chấm là phần thập phân ("1,5tr", "1.2tr")
  if (!/^\d+([.,]\d+)?$/.test(s)) return null;
  const v = Math.round(Number(s.replace(',', '.')) * mult);
  return v > 0 ? v : null;
}

export function monthStart(d: string): string { return `${d.slice(0, 7)}-01`; }
export function addMonths(ym01: string, n: number): string {
  const [y, m] = ym01.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  return t.toISOString().slice(0, 10);
}
export function monthEnd(ym01: string): string {
  const next = addMonths(ym01, 1);
  return new Date(Date.parse(next) - 86400000).toISOString().slice(0, 10);
}
export function monthLabel(ym01: string): string {
  const [y, m] = ym01.split('-');
  return `Tháng ${Number(m)}/${y}`;
}
