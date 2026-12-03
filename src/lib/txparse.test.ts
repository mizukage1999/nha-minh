import { describe, expect, it } from 'vitest';
import { moneyOf, parseTxMessage } from './txparse';

const today = new Date('2026-12-03T09:00:00+07:00');

describe('moneyOf', () => {
  it('đọc các kiểu viết tiền', () => {
    expect(moneyOf('59.000')).toBe(59000);
    expect(moneyOf('1,250,000')).toBe(1250000);
    expect(moneyOf('150k')).toBe(150000);
    expect(moneyOf('1,5tr')).toBe(1500000);
    expect(moneyOf('2.000.000,00')).toBe(2000000);
  });
});

describe('parseTxMessage', () => {
  it('MoMo thanh toán', () => {
    const r = parseTxMessage('Bạn đã thanh toán thành công 59.000đ cho Highlands Coffee lúc 08:30 03/12/2026.', today)!;
    expect(r).toMatchObject({ kind: 'expense', amount: 59000, date: '2026-12-03', time: '08:30' });
    expect(r.counterparty).toBe('Highlands Coffee');
  });
  it('MoMo nhận tiền', () => {
    const r = parseTxMessage('MoMo: Bạn nhận được 500.000đ từ NGUYEN VAN A lúc 20:15 02/12', today)!;
    expect(r.kind).toBe('income'); expect(r.amount).toBe(500000); expect(r.source).toBe('MoMo');
    expect(r.counterparty).toBe('NGUYEN VAN A'); expect(r.date).toBe('2026-12-02');
  });
  it('tin ngân hàng trừ tiền — không giữ số dư, số tài khoản', () => {
    const r = parseTxMessage('VCB: TK 0071000123456 -150,000VND luc 03-12-2026 07:45:10. SD 12,345,678VND. Ref MBVCB.123456789.Tra tien dien', today)!;
    expect(r.kind).toBe('expense'); expect(r.amount).toBe(150000); expect(r.source).toBe('Ngân hàng');
    expect(r.date).toBe('2026-12-03'); expect(r.time).toBe('07:45');
    expect(/12,345,678|0071000123456/.test(r.note)).toBe(false);
  });
  it('tin ngân hàng cộng tiền', () => {
    const r = parseTxMessage('TCB: TK xxx1234 GD: +15,000,000 VND 01/12/26 10:02. SD: 20,500,000 VND. ND: LUONG THANG 11', today)!;
    expect(r.kind).toBe('income'); expect(r.amount).toBe(15000000); expect(r.date).toBe('2026-12-01');
    expect(r.note).toMatch(/LUONG THANG 11/); expect(/20,500,000/.test(r.note)).toBe(false);
  });
  it('ZaloPay', () => {
    const r = parseTxMessage('ZaloPay: Thanh toán thành công 45.000đ tại Circle K.', today)!;
    expect(r).toMatchObject({ kind: 'expense', amount: 45000, source: 'ZaloPay', counterparty: 'Circle K' });
  });
  it('ngày có dấu gạch ngang không bị đọc thành số tiền âm', () => {
    const r = parseTxMessage('Ngày 03-12-2026 bạn đã thanh toán 50.000đ cho Grab', today)!;
    expect(r).toMatchObject({ kind: 'expense', amount: 50000, date: '2026-12-03', counterparty: 'Grab' });
  });
  it('tin không phải giao dịch → null', () => {
    expect(parseTxMessage('Tối nay 7h họp phụ huynh lớp Bin', today)).toBeNull();
    expect(parseTxMessage('Mã OTP của bạn là 123456', today)).toBeNull();
  });
});
