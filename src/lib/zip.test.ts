import { describe, expect, it } from 'vitest';
import { buildZip, crc32 } from './zip';

describe('zip', () => {
  it('crc32 chuẩn', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });
  it('cấu trúc tệp zip hợp lệ', () => {
    const z = buildZip([{ name: 'hồ-sơ/a.json', data: new TextEncoder().encode('{"a":1}') }, { name: 'b.txt', data: new Uint8Array([1, 2, 3]) }]);
    const v = new DataView(z.buffer);
    expect(v.getUint32(0, true)).toBe(0x04034b50);
    expect(v.getUint32(z.length - 22, true)).toBe(0x06054b50);
    expect(v.getUint16(z.length - 22 + 10, true)).toBe(2);
  });
});
