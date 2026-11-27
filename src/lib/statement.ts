// Đọc sao kê ngân hàng dạng CSV (xuất từ Internet Banking, hoặc mở Excel → Lưu thành CSV) ngay trên máy.
// Không cần mật khẩu ngân hàng, không kết nối ngân hàng: chỉ đọc tệp bạn tự tải về. Mỗi dòng có mã riêng để nhập lại không bị trùng.

export interface StatementRow { date: string; amount: number; description: string; ref: string | null; external_id: string }
export interface Mapping { header: number; date: number; description: number; amount: number | null; debit: number | null; credit: number | null; ref: number | null }

/** Tách CSV có dấu ngoặc kép, tự nhận dấu phân cách (, ; tab). */
export function parseCsv(text: string): string[][] {
  const src = text.replace(/^﻿/, '');
  const firstLines = src.split(/\r?\n/).slice(0, 30).join('\n');
  const count = (c: string) => (firstLines.match(new RegExp(c === '\t' ? '\t' : `\\${c}`, 'g')) ?? []).length;
  const sep = [',', ';', '\t'].sort((a, b) => count(b) - count(a))[0];
  const rows: string[][] = []; let row: string[] = []; let cell = ''; let q = false;
  for (let i = 0; i < src.length; i++) {
    const ch = src[i];
    if (q) {
      if (ch === '"') { if (src[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) { row.push(cell.trim()); cell = ''; }
    else if (ch === '\n' || ch === '\r') { if (ch === '\r' && src[i + 1] === '\n') i++; row.push(cell.trim()); rows.push(row); row = []; cell = ''; }
    else cell += ch;
  }
  if (cell || row.length) { row.push(cell.trim()); rows.push(row); }
  return rows.filter((r) => r.some((c) => c !== ''));
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd').toLowerCase().trim();
const find = (h: string[], words: RegExp) => { const i = h.findIndex((c) => words.test(fold(c))); return i >= 0 ? i : null; };

/** Đoán dòng tiêu đề và các cột (tên cột tiếng Việt / tiếng Anh của các ngân hàng phổ biến). */
export function detectMapping(rows: string[][]): Mapping | null {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const h = rows[r];
    const date = find(h, /^(ngay( giao dich| hach toan| gd)?|transaction date|date|ngay gio)/);
    const description = find(h, /(noi dung|dien giai|mo ta|chi tiet|description|remark|details|narrative)/);
    if (date === null || description === null) continue;
    const debit = find(h, /(ghi no|so tien no|tien ra|rut|debit|withdraw|chi$)/);
    const credit = find(h, /(ghi co|so tien co|tien vao|gui|credit|deposit|thu$)/);
    const amount = debit === null && credit === null ? find(h, /(so tien|amount|gia tri)/) : null;
    if (debit === null && credit === null && amount === null) continue;
    const ref = find(h, /(so (tham chieu|but toan|ct|chung tu)|ma (gd|giao dich)|reference|ref|transaction (id|no))/);
    return { header: r, date, description, amount, debit, credit, ref };
  }
  return null;
}

/** "1.234.567" · "1,234,567.00" · "-150.000" · "(150,000)" · "150000 VND" → số nguyên đồng (có dấu). */
export function parseAmount(s: string): number | null {
  let t = (s ?? '').replace(/vnd|vnđ|đ|\s/gi, '');
  if (!t) return null;
  let neg = false;
  if (/^\(.*\)$/.test(t)) { neg = true; t = t.slice(1, -1); }
  if (t.startsWith('-')) { neg = true; t = t.slice(1); } else if (t.startsWith('+')) t = t.slice(1);
  if (!/^[\d.,]+$/.test(t)) return null;
  const lastSep = Math.max(t.lastIndexOf('.'), t.lastIndexOf(','));
  // Phần thập phân 1–2 chữ số ở cuối (vd ".00") thì bỏ; còn lại dấu . , là phân cách hàng nghìn.
  if (lastSep >= 0 && t.length - lastSep - 1 <= 2) t = t.slice(0, lastSep);
  const v = Number(t.replace(/[.,]/g, ''));
  if (!Number.isFinite(v)) return null;
  return neg ? -v : v;
}

/** "27/11/2026" · "27-11-26" · "2026-11-27" · "27/11/2026 09:15" → YYYY-MM-DD. */
export function parseDate(s: string): string | null {
  const t = (s ?? '').trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(t);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/.exec(t);
  if (!m) return null;
  const d = +m[1], mo = +m[2]; let y = +m[3]; if (y < 100) y += 2000;
  if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Mã ổn định cho mỗi dòng: dùng số tham chiếu của ngân hàng; không có thì băm ngày|số tiền|nội dung|thứ tự trùng. */
export function lineId(date: string, amount: number, desc: string, ref: string | null, dup: number): string {
  if (ref) return 'ref:' + ref;
  const s = `${date}|${amount}|${fold(desc)}|${dup}`;
  let h1 = 0x811c9dc5, h2 = 0;
  for (let i = 0; i < s.length; i++) { h1 = Math.imul(h1 ^ s.charCodeAt(i), 16777619) >>> 0; h2 = (h2 * 31 + s.charCodeAt(i)) >>> 0; }
  return 'h:' + h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** Áp mapping → các dòng giao dịch hợp lệ (bỏ dòng tổng, số dư đầu kỳ, dòng trống). */
export function toRows(rows: string[][], m: Mapping): { rows: StatementRow[]; skipped: number } {
  const out: StatementRow[] = []; let skipped = 0; const seen = new Map<string, number>();
  for (const r of rows.slice(m.header + 1)) {
    const date = parseDate(r[m.date] ?? '');
    let amount: number | null = null;
    if (m.amount !== null) amount = parseAmount(r[m.amount] ?? '');
    else {
      const d = m.debit !== null ? parseAmount(r[m.debit] ?? '') : null;
      const c = m.credit !== null ? parseAmount(r[m.credit] ?? '') : null;
      amount = (c ? Math.abs(c) : 0) - (d ? Math.abs(d) : 0);
    }
    const description = (r[m.description] ?? '').replace(/\s+/g, ' ').trim();
    if (!date || !amount) { skipped++; continue; }
    const ref = m.ref !== null ? (r[m.ref] ?? '').trim() || null : null;
    const key = `${date}|${amount}|${fold(description)}`;
    const dup = seen.get(key) ?? 0; seen.set(key, dup + 1);
    out.push({ date, amount, description: description.slice(0, 500), ref, external_id: lineId(date, amount, description, ref, dup) });
  }
  return { rows: out, skipped };
}
