// Family Vault — mã hóa đầu cuối bằng Web Crypto ngay trên thiết bị. Máy chủ không bao giờ thấy mật khẩu kho hay khóa kho.
//  • Khóa kho (DEK): AES-256-GCM ngẫu nhiên.
//  • Bọc DEK bằng khóa sinh từ mật khẩu kho: PBKDF2-SHA256 600.000 vòng + muối 16 byte.
//  • Bọc DEK lần nữa bằng MÃ KHÔI PHỤC 24 tiếng (192 bit ngẫu nhiên) — dùng khi quên mật khẩu kho.
//  • Mỗi mục / tệp mã hóa AES-GCM với IV 12 byte ngẫu nhiên riêng.

export const KDF_ITERATIONS = 600_000;
const enc = new TextEncoder(), dec = new TextDecoder();

export const b64 = (b: ArrayBuffer | Uint8Array) => { const u = b instanceof Uint8Array ? b : new Uint8Array(b); let s = ''; for (const x of u) s += String.fromCharCode(x); return btoa(s); };
export const unb64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
const rand = (n: number) => crypto.getRandomValues(new Uint8Array(new ArrayBuffer(n)));
/** Web Crypto cần ArrayBuffer thường (không phải SharedArrayBuffer). */
const buf = (u: Uint8Array): BufferSource => (u.buffer instanceof ArrayBuffer && u.byteOffset === 0 && u.byteLength === u.buffer.byteLength ? u.buffer : u.slice().buffer) as ArrayBuffer;

// 256 tiếng (16 phụ âm đầu × 16 vần), không dấu, dễ đọc — mỗi tiếng = 8 bit; 24 tiếng = 192 bit.
const INIT = ['b', 'c', 'd', 'g', 'h', 'k', 'l', 'm', 'n', 'p', 'r', 's', 't', 'v', 'x', 'qu'];
const RHYME = ['a', 'an', 'ang', 'anh', 'ao', 'e', 'em', 'en', 'i', 'in', 'inh', 'o', 'oc', 'on', 'ong', 'u'];
export const WORDS = INIT.flatMap((i) => RHYME.map((r) => i + r));

export function bytesToWords(b: Uint8Array): string { return [...b].map((x) => WORDS[x]).join(' '); }
export function wordsToBytes(s: string): Uint8Array {
  const parts = s.trim().toLowerCase().split(/[\s,.-]+/).filter(Boolean);
  if (parts.length !== 24) throw new Error(`Mã khôi phục phải có đúng 24 tiếng (đang có ${parts.length}).`);
  return Uint8Array.from(parts.map((w, i) => { const k = WORDS.indexOf(w); if (k < 0) throw new Error(`Tiếng thứ ${i + 1} (“${w}”) không có trong bảng mã.`); return k; }));
}

async function deriveKek(secret: Uint8Array, salt: Uint8Array, iterations: number): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', buf(secret), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', hash: 'SHA-256', salt: buf(salt), iterations }, base, { name: 'AES-GCM', length: 256 }, false, ['wrapKey', 'unwrapKey']);
}
async function wrap(dek: CryptoKey, kek: CryptoKey) { const iv = rand(12); return { wrapped: b64(await crypto.subtle.wrapKey('raw', dek, kek, { name: 'AES-GCM', iv: buf(iv) })), iv: b64(iv) }; }
async function unwrap(wrapped: string, iv: string, kek: CryptoKey) {
  return crypto.subtle.unwrapKey('raw', buf(unb64(wrapped)), kek, { name: 'AES-GCM', iv: buf(unb64(iv)) }, { name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
}

export interface VaultKeyRow { kdf_iterations: number; salt: string; wrapped_key: string; wrap_iv: string; recovery_wrapped_key: string; recovery_iv: string; recovery_salt: string }

/** Tạo kho mới: trả về hàng khóa để lưu lên máy chủ, mã khôi phục để người dùng chép ra giấy, và khóa kho đang mở. */
export async function createVault(password: string, iterations = KDF_ITERATIONS) {
  const dek = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt', 'decrypt']);
  const salt = rand(16), rsalt = rand(16), recovery = rand(24);
  const a = await wrap(dek, await deriveKek(enc.encode(password), salt, iterations));
  const r = await wrap(dek, await deriveKek(recovery, rsalt, 100_000));
  const row: VaultKeyRow = { kdf_iterations: iterations, salt: b64(salt), wrapped_key: a.wrapped, wrap_iv: a.iv, recovery_wrapped_key: r.wrapped, recovery_iv: r.iv, recovery_salt: b64(rsalt) };
  return { row, recoveryWords: bytesToWords(recovery), dek };
}

/** Mở kho bằng mật khẩu. Sai mật khẩu → lỗi. */
export async function unlockWithPassword(row: VaultKeyRow, password: string): Promise<CryptoKey> {
  try { return await unwrap(row.wrapped_key, row.wrap_iv, await deriveKek(enc.encode(password), unb64(row.salt), row.kdf_iterations)); }
  catch { throw new Error('Mật khẩu kho không đúng.'); }
}
/** Mở kho bằng mã khôi phục 24 tiếng. */
export async function unlockWithRecovery(row: VaultKeyRow, words: string): Promise<CryptoKey> {
  const bytes = wordsToBytes(words);
  try { return await unwrap(row.recovery_wrapped_key, row.recovery_iv, await deriveKek(bytes, unb64(row.recovery_salt), 100_000)); }
  catch { throw new Error('Mã khôi phục không đúng.'); }
}
/** Đặt mật khẩu kho mới (giữ nguyên khóa kho và mã khôi phục). */
export async function rewrapWithPassword(dek: CryptoKey, password: string, iterations = KDF_ITERATIONS) {
  const salt = rand(16);
  const a = await wrap(dek, await deriveKek(enc.encode(password), salt, iterations));
  return { kdf_iterations: iterations, salt: b64(salt), wrapped_key: a.wrapped, wrap_iv: a.iv };
}

export async function encryptJson(dek: CryptoKey, obj: unknown) {
  const iv = rand(12);
  return { ciphertext: b64(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(iv) }, dek, buf(enc.encode(JSON.stringify(obj))))), iv: b64(iv) };
}
export async function decryptJson<T>(dek: CryptoKey, ciphertext: string, iv: string): Promise<T> {
  return JSON.parse(dec.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(unb64(iv)) }, dek, buf(unb64(ciphertext))))) as T;
}
/** Mã hóa một tệp: [12 byte IV][dữ liệu đã mã hóa]. */
export async function encryptBytes(dek: CryptoKey, data: ArrayBuffer): Promise<Blob> {
  const iv = rand(12);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: buf(iv) }, dek, data);
  return new Blob([buf(iv) as ArrayBuffer, ct], { type: 'application/octet-stream' });
}
export async function decryptBytes(dek: CryptoKey, data: ArrayBuffer): Promise<ArrayBuffer> {
  const u = new Uint8Array(data);
  return crypto.subtle.decrypt({ name: 'AES-GCM', iv: buf(u.slice(0, 12)) }, dek, buf(u.slice(12)));
}

/** Đánh giá sơ bộ độ mạnh mật khẩu kho (độ dài + đa dạng ký tự). */
export function passwordStrength(p: string): { ok: boolean; msg: string } {
  if (p.length < 12) return { ok: false, msg: 'Ít nhất 12 ký tự.' };
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(p)).length;
  if (kinds < 2 && p.length < 20) return { ok: false, msg: 'Thêm chữ hoa, số hoặc ký tự đặc biệt (hoặc dùng cụm từ dài ≥ 20 ký tự).' };
  return { ok: true, msg: p.length >= 16 ? 'Mạnh' : 'Được' };
}
