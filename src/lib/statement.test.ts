import { describe, expect, it } from 'vitest';
import { detectMapping, parseAmount, parseCsv, parseDate, toRows } from './statement';

const VCB = `﻿SAO KÊ TÀI KHOẢN
Số tài khoản;0071000xxxxxx
"Ngày giao dịch";"Số tham chiếu";"Số tiền ghi nợ";"Số tiền ghi có";"Mô tả"
27/11/2026;5213.A;45.000;;"PHO BO, THANH TOAN QR"
26/11/2026;5212.B;;15.000.000;LUONG THANG 11
26/11/2026;;890.000;;Sua Meiji
Tổng cộng;;935.000;15.000.000;
`;
const TCB = `Transaction date,Description,Amount,Balance
2026-11-27,"Grab*Food ""HCM""",-120000.00,1000000.00
2026-11-27,"Grab*Food ""HCM""",-120000.00,880000.00
2026-11-25,Interest,1250.00,1001250.00
`;

describe('đọc sao kê ngân hàng (CSV)', () => {
  it('tách CSV dấu ; có ngoặc kép, bỏ BOM', () => { const r = parseCsv(VCB); expect(r[2][0]).toBe('Ngày giao dịch'); expect(r[3][4]).toBe('PHO BO, THANH TOAN QR'); });
  it('số tiền nhiều kiểu', () => {
    expect(parseAmount('1.234.567')).toBe(1234567); expect(parseAmount('1,234,567.00')).toBe(1234567); expect(parseAmount('-150.000')).toBe(-150000);
    expect(parseAmount('(150,000)')).toBe(-150000); expect(parseAmount('150000 VND')).toBe(150000); expect(parseAmount('abc')).toBeNull();
  });
  it('ngày nhiều kiểu', () => { expect(parseDate('27/11/2026 09:15')).toBe('2026-11-27'); expect(parseDate('5-1-26')).toBe('2026-01-05'); expect(parseDate('2026-11-27')).toBe('2026-11-27'); expect(parseDate('Tổng cộng')).toBeNull(); });
  it('kiểu ghi nợ / ghi có (VCB-like)', () => {
    const rows = parseCsv(VCB); const m = detectMapping(rows)!;
    expect(m.header).toBe(2); expect(m.debit).toBe(2); expect(m.credit).toBe(3); expect(m.ref).toBe(1);
    const r = toRows(rows, m);
    expect(r.rows.length).toBe(3); expect(r.skipped).toBe(1);
    expect(r.rows[0]).toMatchObject({ date: '2026-11-27', amount: -45000, external_id: 'ref:5213.A' });
    expect(r.rows[1].amount).toBe(15000000);
  });
  it('kiểu một cột số tiền có dấu (Techcombank-like), dòng giống hệt vẫn tách 2 mã', () => {
    const rows = parseCsv(TCB); const m = detectMapping(rows)!;
    expect(m.amount).toBe(2);
    const r = toRows(rows, m);
    expect(r.rows.length).toBe(3); expect(r.rows[0].description).toBe('Grab*Food "HCM"');
    expect(r.rows[0].external_id === r.rows[1].external_id).toBe(false);
    expect(toRows(rows, m).rows[1].external_id).toBe(r.rows[1].external_id);
  });
  it('không nhận ra cột thì trả null', () => expect(detectMapping(parseCsv('a,b\n1,2'))).toBeNull());
});
