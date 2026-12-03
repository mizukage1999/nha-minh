// Đọc tin nhắn / thông báo giao dịch (MoMo, ZaloPay, ShopeePay, tin nhắn ngân hàng) mà NGƯỜI DÙNG tự chia sẻ hoặc dán vào.
// Ứng dụng KHÔNG đọc trộm tin nhắn hay thông báo của app khác — chỉ xử lý nội dung được đưa vào.
// Chạy trên máy, không dùng AI, không tốn phí. Kết quả luôn chờ người dùng bấm xác nhận.
// Không giữ số dư (SD) và số tài khoản: các phần đó bị bỏ khỏi ghi chú.

export interface ParsedTx {
  kind: 'expense' | 'income';
  amount: number;
  date: string | null;          // YYYY-MM-DD
  time: string | null;          // HH:mm
  counterparty: string | null;  // nơi thanh toán / người nhận / người gửi
  source: string;               // MoMo, ZaloPay, Ngân hàng…
  note: string;                 // ghi chú gọn để lưu (đã bỏ số dư, số tài khoản)
}

const fold = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D').toLowerCase();

/** "1.250.000", "1,250,000", "59.000đ", "150k", "1,5tr" → số đồng. */
export function moneyOf(raw: string): number | null {
  const s = raw.trim().toLowerCase().replace(/\s+/g, '');
  const m = /^([\d.,]+)(k|nghin|ngan|tr|trieu|cu)?/.exec(fold(s));
  if (!m) return null;
  let num = m[1];
  const unit = m[2];
  if (unit) {
    const n = Number(num.replace(',', '.'));
    if (!isFinite(n)) return null;
    return Math.round(n * (unit === 'k' || unit === 'nghin' || unit === 'ngan' ? 1e3 : 1e6));
  }
  // Có cả . và , → dấu cuối là thập phân (bỏ phần lẻ đồng); chỉ một loại → dấu phân cách hàng nghìn.
  if (num.includes('.') && num.includes(',')) num = num.slice(0, Math.max(num.lastIndexOf('.'), num.lastIndexOf(','))).replace(/[.,]/g, '');
  else if (/^\d{1,3}([.,]\d{3})+$/.test(num)) num = num.replace(/[.,]/g, '');
  else if (/[.,]\d{1,2}$/.test(num)) num = num.replace(/[.,]\d{1,2}$/, '').replace(/[.,]/g, '');
  else num = num.replace(/[.,]/g, '');
  const v = Number(num);
  return isFinite(v) && v > 0 ? v : null;
}

const pad = (n: number) => String(n).padStart(2, '0');

function dateOf(text: string, today: Date): { date: string | null; time: string | null } {
  const t = /(\d{1,2})[:h](\d{2})(?::\d{2})?/.exec(text);
  const time = t && +t[1] < 24 && +t[2] < 60 ? `${pad(+t[1])}:${pad(+t[2])}` : null;
  const rest = text.replace(/(\d{1,2})[:h](\d{2})(?::\d{2})?/g, ' ');
  // Ngày dạng dd/mm(/yyyy) hoặc dd-mm(-yyyy); dấu chấm chỉ nhận khi có năm (tránh nhầm "59.000").
  const re = /(?<![\d.,])(\d{1,2})(?:([/-])(\d{1,2})(?:\2(\d{2,4}))?|\.(\d{1,2})\.(\d{4}))(?![\d.,]*\d{3})/g;
  let d: RegExpExecArray | null;
  while ((d = re.exec(rest))) {
    const day = +d[1], mon = +(d[3] ?? d[5]); const ys = d[4] ?? d[6];
    let year = ys ? +ys : today.getFullYear();
    if (year < 100) year += 2000;
    if (mon < 1 || mon > 12 || day < 1 || day > 31) continue;
    if (!ys && new Date(year, mon - 1, day).getTime() > today.getTime() + 864e5) year -= 1;
    return { date: `${year}-${pad(mon)}-${pad(day)}`, time };
  }
  return { date: null, time };
}

/** Bỏ số dư, số tài khoản, mã giao dịch dài khỏi ghi chú. */
function cleanNote(s: string): string {
  return s
    .replace(/\b(so du|sd|sodu|balance|so du kha dung)\b[^.;\n]*/gi, '')
    .replace(/(Số dư|SD|Số dư khả dụng)\s*[:：]?\s*[\d.,]+\s*(VND|VNĐ|đ)?/gi, '')
    .replace(/\b(TK|Tài khoản|STK|Acc)\s*[:：]?\s*[x*\d]{4,}/gi, '')
    .replace(/\b\d{9,}\b/g, '')
    .replace(/\s{2,}/g, ' ').replace(/^[\s.,;:-]+|[\s.,;:-]+$/g, '').trim();
}

const AMOUNT = String.raw`([+-]?\s?[\d.,]+\s?(?:k|tr|triệu|nghìn)?)\s*(?:VND|VNĐ|vnd|vnđ|đ|d\b|₫)`;

export function parseTxMessage(text: string, today = new Date()): ParsedTx | null {
  const raw = text.replace(/\s+/g, ' ').trim();
  if (!raw) return null;
  const f = fold(raw);
  const { date, time } = dateOf(raw, today);

  // Nguồn
  const source = /\bmomo\b/.test(f) ? 'MoMo' : /zalo ?pay/.test(f) ? 'ZaloPay' : /shopee ?pay/.test(f) ? 'ShopeePay' : /\bvnpay\b/.test(f) ? 'VNPay'
    : /\b(vietcombank|vcb|techcombank|tcb|mb ?bank|\bmb\b|acb|bidv|vietinbank|agribank|tpbank|vpbank|sacombank|vib|ocb|hdbank|shb|msb|seabank|cake|timo)\b/.test(f) ? 'Ngân hàng'
    : /\b(tk|tai khoan)\b.*\b(gd|ps|giao dich)\b|\bsd\b/.test(f) ? 'Ngân hàng' : 'Tin nhắn';

  // 1) Tin ngân hàng có dấu: "GD: -150,000VND", "PS:+5,000,000", "-1.250.000 VND"
  const signed = /(?:GD|PS|Giao dịch|Biến động|So tien|SoTien)\s*[:：]?\s*([+-])\s?([\d.,]+)/i.exec(raw)
    ?? /(?<![\w\d/-])([+-])\s?(\d[\d.,]{3,})\s*(?:VND|VNĐ|vnd|vnđ|đ|₫)/i.exec(raw);
  let kind: ParsedTx['kind'] | null = null;
  let amount: number | null = null;
  if (signed && moneyOf(signed[2])) {
    kind = signed[1] === '+' ? 'income' : 'expense';
    amount = moneyOf(signed[2]);
  }

  // 2) Ví điện tử / câu chữ: xác định thu hay chi theo động từ
  const income = /(nhan (duoc|tien)|da nhan|ban nhan|duoc chuyen|chuyen den ban|hoan tien|refund|cong tien|\btang\b)/.test(f);
  const expense = /(thanh toan|da chuyen|ban chuyen|chuyen tien|tru tien|da tra|mua|nap tien dien thoai|rut tien|chi tieu|giao dich thanh cong)/.test(f);
  if (!kind) {
    if (!income && !expense) return null;
    const m = new RegExp(AMOUNT, 'i').exec(raw);
    if (!m) return null;
    amount = moneyOf(m[1].replace(/^[+-]\s?/, ''));
    kind = income && !/thanh toan|da chuyen|ban chuyen|tru tien/.test(f) ? 'income' : 'expense';
  }
  if (!amount) return null;

  // Bên kia: "cho Highlands Coffee", "đến NGUYEN VAN A", "từ TRAN THI B", "tại Circle K", "ND: ..."
  let counterparty: string | null = null;
  const cp = /(?:\b(?:cho|đến|tới|tại|ở|từ|tu|den|tai)\s+)([A-ZÀ-Ỹa-zà-ỹ0-9][^.,;\n]{1,48}?)(?=\s*(?:lúc|luc|vào|vao|ngày|ngay|\d{1,2}[:h/]|[.,;\n]|$))/i.exec(raw);
  if (cp) counterparty = cp[1].trim();
  else {
    const nd = /(?:ND|Nội dung|Noi dung|ND GD)\s*[:：]\s*([^.;\n]{2,80})/i.exec(raw);
    if (nd) counterparty = cleanNote(nd[1]).slice(0, 60) || null;
  }
  if (counterparty && /^(tai khoan|tk|so du)/i.test(fold(counterparty))) counterparty = null;

  const note = [source !== 'Tin nhắn' ? source : null, counterparty].filter(Boolean).join(' · ') || cleanNote(raw).slice(0, 120);
  return { kind, amount, date, time, counterparty, source, note };
}
