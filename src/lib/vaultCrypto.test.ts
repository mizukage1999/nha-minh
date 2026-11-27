import { describe, expect, it } from 'vitest';
import { bytesToWords, createVault, decryptBytes, decryptJson, encryptBytes, encryptJson, passwordStrength, rewrapWithPassword, unlockWithPassword, unlockWithRecovery, WORDS, wordsToBytes } from './vaultCrypto';

describe('Family Vault — mã hóa đầu cuối', () => {
  it('bảng 256 tiếng không trùng', () => { expect(WORDS.length).toBe(256); expect(new Set(WORDS).size).toBe(256); });
  it('mã khôi phục 24 tiếng ↔ byte', () => {
    const b = Uint8Array.from({ length: 24 }, (_, i) => (i * 37) % 256);
    expect([...wordsToBytes(bytesToWords(b))]).toEqual([...b]);
    expect(() => wordsToBytes('ba ca')).toThrow();
  });
  it('tạo kho → mở bằng mật khẩu / mã khôi phục → đổi mật khẩu', async () => {
    const { row, recoveryWords, dek } = await createVault('Mat-khau kho 2026', 2000);
    const box = await encryptJson(dek, { title: 'Mật khẩu wifi', fields: { pass: 'nha-minh-123' } });
    expect(box.ciphertext).not.toContain('wifi');
    const k1 = await unlockWithPassword(row, 'Mat-khau kho 2026');
    expect((await decryptJson<{ title: string }>(k1, box.ciphertext, box.iv)).title).toBe('Mật khẩu wifi');
    await expect(unlockWithPassword(row, 'sai')).rejects.toThrow('không đúng');
    const k2 = await unlockWithRecovery(row, recoveryWords);
    const newer = { ...row, ...(await rewrapWithPassword(k2, 'Mat khau moi rat dai 2027', 2000)) };
    const k3 = await unlockWithPassword(newer, 'Mat khau moi rat dai 2027');
    expect((await decryptJson<{ fields: { pass: string } }>(k3, box.ciphertext, box.iv)).fields.pass).toBe('nha-minh-123');
    await expect(unlockWithPassword(newer, 'Mat-khau kho 2026')).rejects.toThrow();
  });
  it('mã hóa tệp', async () => {
    const { dek } = await createVault('x'.repeat(12), 1000);
    const data = new TextEncoder().encode('ảnh sổ đỏ'.repeat(100)).buffer;
    const blob = await encryptBytes(dek, data);
    const back = await decryptBytes(dek, await blob.arrayBuffer());
    expect(new TextDecoder().decode(back)).toBe('ảnh sổ đỏ'.repeat(100));
  });
  it('độ mạnh mật khẩu', () => { expect(passwordStrength('ngan').ok).toBe(false); expect(passwordStrength('Nha Minh cua toi 2026').ok).toBe(true); });
});
