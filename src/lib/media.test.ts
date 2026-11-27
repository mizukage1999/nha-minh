import { describe, expect, it } from 'vitest';
import { readExifDate } from './media';

/** Dựng một JPEG tối thiểu có EXIF (big-endian): IFD0 → con trỏ ExifIFD → DateTimeOriginal. */
function jpegWithExif(date: string, useOriginal = true): ArrayBuffer {
  const s = date + '\0';                       // 20 byte ASCII
  const tiff: number[] = [];
  const u16 = (n: number) => tiff.push((n >> 8) & 255, n & 255);
  const u32 = (n: number) => { u16((n >>> 16) & 0xffff); u16(n & 0xffff); };
  u16(0x4d4d); u16(42); u32(8);                // header, IFD0 tại 8
  if (useOriginal) {
    u16(1); u16(0x8769); u16(4); u32(1); u32(26); u32(0);      // IFD0: 1 mục → ExifIFD tại 26
    u16(1); u16(0x9003); u16(2); u32(s.length); u32(44); u32(0); // ExifIFD: DateTimeOriginal → dữ liệu tại 44
  } else {
    u16(1); u16(0x0132); u16(2); u32(s.length); u32(26); u32(0); // IFD0: DateTime → dữ liệu tại 26
  }
  for (const ch of s) tiff.push(ch.charCodeAt(0));
  const app1 = [0x45, 0x78, 0x69, 0x66, 0, 0, ...tiff];
  const len = app1.length + 2;
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe1, (len >> 8) & 255, len & 255, ...app1, 0xff, 0xd9]).buffer;
}

describe('đọc ngày chụp EXIF', () => {
  it('DateTimeOriginal', () => expect(readExifDate(jpegWithExif('2025:11:27 09:15:30'))).toBe('2025-11-27T09:15:30+07:00'));
  it('chỉ có DateTime', () => expect(readExifDate(jpegWithExif('2024:02:10 18:00:00', false))).toBe('2024-02-10T18:00:00+07:00'));
  it('không phải JPEG', () => expect(readExifDate(new Uint8Array([0x89, 0x50, 0x4e, 0x47]).buffer)).toBeNull());
  it('ngày rỗng 0000', () => expect(readExifDate(jpegWithExif('0000:00:00 00:00:00'))).toBeNull());
});
