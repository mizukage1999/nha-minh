import { describe, expect, it } from 'vitest';
import { deviceLabel, generateRecoveryCodes, passwordProblem, sha256Hex } from './security';

describe('mã khôi phục', () => {
  it('tạo đúng 10 mã, đúng định dạng database yêu cầu, không trùng', () => {
    const codes = generateRecoveryCodes();
    expect(codes).toHaveLength(10);
    expect(new Set(codes).size).toBe(10);
    for (const c of codes) expect(c).toMatch(/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/);
  });
  it('không dùng ký tự dễ nhầm', () => {
    expect(generateRecoveryCodes(50).join('')).not.toMatch(/[01OI]/);
  });
});

describe('khác', () => {
  it('nhãn thiết bị', () => {
    expect(deviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit Version/18.0 Mobile Safari/604.1')).toBe('iPhone · Safari');
    expect(deviceLabel('Mozilla/5.0 (Windows NT 10.0) AppleWebKit Chrome/140.0 Safari/537.36')).toBe('Windows · Chrome');
  });
  it('kiểm tra mật khẩu', () => {
    expect(passwordProblem('ngan1')).toMatch(/10 ký tự/);
    expect(passwordProblem('chikhongcoso')).toMatch(/chữ và số/);
    expect(passwordProblem('nhaminh2026')).toBeNull();
  });
  it('sha256', async () => {
    const h = await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer);
    expect(h).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
