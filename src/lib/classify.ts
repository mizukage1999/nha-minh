// Gợi ý loại cho mục Inbox bằng quy tắc từ khóa (không dùng AI, không tốn phí, chạy trên máy).
import { parseMoney } from './money';

export type InboxKind = 'viec' | 'lich' | 'chi_tieu' | 'hoa_don' | 'giay_to' | 'suc_khoe' | 'ghi_chu' | 'mua_sam';
export const KIND_LABEL: Record<InboxKind, string> = { viec: 'Việc cần làm', lich: 'Lịch hẹn', chi_tieu: 'Khoản chi', hoa_don: 'Hóa đơn', giay_to: 'Giấy tờ', suc_khoe: 'Sức khỏe', ghi_chu: 'Ghi chú', mua_sam: 'Cần mua' };

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();
const RULES: [InboxKind, RegExp][] = [
  ['hoa_don', /\b(hoa don|tien dien|tien nuoc|evn|sawaco|cuoc (internet|dien thoai)|fpt|vnpt|viettel|phi (quan ly|chung cu)|hoc phi)\b/],
  ['giay_to', /\b(cccd|can cuoc|ho chieu|passport|giay khai sinh|so do|so hong|bang lai|dang kiem|bao hiem|hop dong|ho khau)\b/],
  ['suc_khoe', /\b(kham|bac si|benh vien|thuoc|tiem|vac ?xin|xet nghiem|nha khoa|nho rang|sot|bi ho)\b/],
  ['lich', /\b(hop|hen|lich|sinh nhat|dam (cuoi|gio)|tiec|du lich|ve may bay|chuyen bay|\d{1,2} ?(h|gio)\b|\d{1,2}:\d{2})\b/],
  ['mua_sam', /\b(mua|het|can mua|sua|ta |bim|giay ve sinh|nuoc rua)\b/],
  ['chi_tieu', /\b(da tra|chuyen khoan|thanh toan|bill|tien|\d+ ?(k|nghin|ngan|tr|trieu|d))\b/],
  ['viec', /\b(nho|phai|can|lam|sua|don|goi|nop|dong|dang ky)\b/],
];

/** Đoán ngày: "hôm nay", "mai", "mốt", "thứ 2…CN", "dd/mm(/yyyy)". Trả về YYYY-MM-DD hoặc null. */
export function guessDate(text: string, today = new Date()): string | null {
  const t = fold(text);
  const base = new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  const iso = (d: Date) => d.toISOString().slice(0, 10);
  const add = (n: number) => { const d = new Date(base); d.setUTCDate(d.getUTCDate() + n); return iso(d); };
  const m = /\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{2,4}))?\b/.exec(t);
  if (m) {
    const day = +m[1], mon = +m[2]; let y = m[3] ? +m[3] : base.getUTCFullYear(); if (y < 100) y += 2000;
    if (day >= 1 && day <= 31 && mon >= 1 && mon <= 12) {
      const d = new Date(Date.UTC(y, mon - 1, day));
      if (!m[3] && d < base) d.setUTCFullYear(y + 1);
      return iso(d);
    }
  }
  if (/\bhom nay\b|\btoi nay\b|\bsang nay\b|\bchieu nay\b/.test(t)) return add(0);
  if (/\b(ngay )?mai\b/.test(t) && !/\bmai mot\b/.test(t)) return add(1);
  if (/\bmot\b|\bngay kia\b/.test(t)) return add(2);
  const w = /\bthu (2|3|4|5|6|7|hai|ba|tu|nam|sau|bay)\b|\bchu nhat\b|\bcn\b/.exec(t);
  if (w) {
    const map: Record<string, number> = { '2': 1, hai: 1, '3': 2, ba: 2, '4': 3, tu: 3, '5': 4, nam: 4, '6': 5, sau: 5, '7': 6, bay: 6 };
    const target = w[1] ? map[w[1]] : 0;
    const diff = (target - base.getUTCDay() + 7) % 7 || 7;
    return add(diff);
  }
  return null;
}

/** Đoán số tiền trong câu (vd "tiền điện 1tr2", "450k"). */
export function guessAmount(text: string): number | null {
  const m = /(\d+(?:[.,]\d+)*\s*(?:k|nghìn|ngàn|tr|triệu|củ|tỷ|đ|vnd|vnđ)?(?:\d+)?)/gi;
  let best: number | null = null;
  for (const x of text.match(m) ?? []) {
    if (!/[a-zđ]/i.test(x) && !/[.,]\d{3}/.test(x)) continue;   // số trơn ngắn (giờ, ngày) không phải tiền
    const v = parseMoney(x);
    if (v && v >= 1000 && (best === null || v > best)) best = v;
  }
  return best;
}

export function classify(text: string, today?: Date): { kind: InboxKind; date: string | null; amount: number | null } {
  const t = fold(text);
  const kind = RULES.find(([, r]) => r.test(t))?.[0] ?? 'ghi_chu';
  return { kind, date: guessDate(text, today), amount: guessAmount(text) };
}
