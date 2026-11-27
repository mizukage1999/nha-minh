import { describe, expect, it } from 'vitest';
import { classify, guessAmount, guessDate } from './classify';

const today = new Date(2026, 10, 27);   // thứ Sáu 27/11/2026
describe('phân loại Inbox không dùng AI', () => {
  it('hóa đơn', () => expect(classify('Tiền điện tháng 11 là 1tr245, hạn 5/12', today)).toMatchObject({ kind: 'hoa_don', date: '2026-12-05', amount: 1245000 }));
  it('lịch hẹn', () => expect(classify('Mai họp phụ huynh lúc 7h', today)).toMatchObject({ kind: 'lich', date: '2026-11-28' }));
  it('sức khỏe', () => expect(classify('Đưa Bin đi tiêm 6 trong 1 thứ 3', today)).toMatchObject({ kind: 'suc_khoe', date: '2026-12-01' }));
  it('giấy tờ', () => expect(classify('Gia hạn hộ chiếu cho mẹ', today).kind).toBe('giay_to'));
  it('ghi chú', () => expect(classify('Mật mã cổng: hỏi bác bảo vệ', today).kind).toBe('ghi_chu'));
  it('ngày đã qua → năm sau', () => expect(guessDate('Sinh nhật 3/1', today)).toBe('2027-01-03'));
  it('chủ nhật', () => expect(guessDate('đi chơi chủ nhật', today)).toBe('2026-11-29'));
  it('số tiền', () => { expect(guessAmount('đã trả 450k tiền nước')).toBe(450000); expect(guessAmount('7 giờ ngày 5')).toBeNull(); expect(guessAmount('Học phí 3.500.000đ')).toBe(3500000); });
});
