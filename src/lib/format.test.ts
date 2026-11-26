import { describe, expect, it } from 'vitest';
import { ageLabel, ageParts, fmtBytes, fmtDate, fold, todayVN } from './format';

describe('ageParts', () => {
  it('tính đúng năm/tháng/ngày', () => {
    expect(ageParts('2025-10-20', '2026-11-26')).toMatchObject({ years: 1, months: 1, days: 6, totalMonths: 13 });
  });
  it('mượn ngày từ tháng trước', () => {
    expect(ageParts('2026-01-31', '2026-03-01')).toMatchObject({ years: 0, months: 1, days: 1 });
  });
  it('tổng số ngày tuổi', () => {
    expect(ageParts('2026-11-01', '2026-11-26').totalDays).toBe(25);
  });
  it('sinh ngày 29/2: năm không nhuận tính đủ tuổi vào 28/2', () => {
    expect(ageParts('2024-02-29', '2025-02-28')).toMatchObject({ years: 1, months: 0, days: 0 });
    expect(ageParts('2024-02-29', '2025-02-27')).toMatchObject({ years: 0, months: 11, days: 29 });
  });
});

describe('ageLabel', () => {
  it('trẻ dưới 1 tháng', () => expect(ageLabel('2026-11-10', '2026-11-26')).toBe('16 ngày tuổi'));
  it('trẻ dưới 1 tuổi', () => expect(ageLabel('2026-02-10', '2026-11-26')).toBe('9 tháng 16 ngày tuổi'));
  it('trẻ nhỏ', () => expect(ageLabel('2023-05-01', '2026-11-26')).toBe('3 tuổi 6 tháng'));
  it('người lớn', () => expect(ageLabel('1995-01-01', '2026-11-26')).toBe('31 tuổi'));
  it('không có ngày sinh', () => expect(ageLabel(null)).toBe(''));
});

describe('khác', () => {
  it('fmtDate', () => expect(fmtDate('2026-02-17')).toBe('17/02/2026'));
  it('fmtBytes', () => expect(fmtBytes(1536)).toBe('1.5 KB'));
  it('fold bỏ dấu', () => expect(fold('Nguyễn Đức Ánh')).toBe('nguyen duc anh'));
  it('todayVN theo giờ VN', () => expect(todayVN(new Date('2026-11-25T18:30:00Z'))).toBe('2026-11-26'));
});
