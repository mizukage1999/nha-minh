import { describe, expect, it } from 'vitest';
import { addMonths, monthEnd, parseMoney, vnd, vndShort } from './money';

describe('parseMoney', () => {
  it('số thường', () => { expect(parseMoney('45000')).toBe(45000); expect(parseMoney('45.000')).toBe(45000); expect(parseMoney('1,250,000')).toBe(1250000); });
  it('nghìn', () => { expect(parseMoney('45k')).toBe(45000); expect(parseMoney('45 nghìn')).toBe(45000); expect(parseMoney('1k5')).toBe(1500); });
  it('triệu', () => {
    expect(parseMoney('1tr2')).toBe(1200000); expect(parseMoney('1.2tr')).toBe(1200000); expect(parseMoney('1,5 triệu')).toBe(1500000);
    expect(parseMoney('2 củ')).toBe(2000000); expect(parseMoney('15tr')).toBe(15000000); expect(parseMoney('1tr25')).toBe(1250000);
  });
  it('tỷ', () => { expect(parseMoney('2tỷ5')).toBe(2500000000); expect(parseMoney('1.5 tỷ')).toBe(1500000000); });
  it('có chữ đồng', () => { expect(parseMoney('45.000 đ')).toBe(45000); });
  it('không hợp lệ', () => { expect(parseMoney('abc')).toBeNull(); expect(parseMoney('0')).toBeNull(); expect(parseMoney('')).toBeNull(); expect(parseMoney('4.5')).toBeNull(); });
});

describe('hiển thị', () => {
  it('vnd', () => expect(vnd(1234567)).toBe('1.234.567 đ'));
  it('vndShort', () => { expect(vndShort(1250000)).toBe('1,25 tr'); expect(vndShort(45000)).toBe('45k'); expect(vndShort(-2000000)).toBe('−2 tr'); });
  it('tháng', () => { expect(addMonths('2026-12-01', 1)).toBe('2027-01-01'); expect(monthEnd('2026-02-01')).toBe('2026-02-28'); });
});
