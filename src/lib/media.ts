// Ảnh & video cho Album / Hành trình của bé / Hộp thời gian.
// Nguyên tắc: BẢN GỐC luôn được giữ nguyên (tải về được); bản xem 1600px và ô lưới 400px tạo ngay trên thiết bị
// để duyệt nhanh, đỡ tốn dung lượng tải xuống.
import { makePreview, uploadBlob } from './files';

export interface UploadedMedia {
  media_type: 'photo' | 'video';
  file_id: string;
  preview_file_id: string | null;
  thumb_file_id: string | null;
  taken_at: string | null;
  width: number | null;
  height: number | null;
  duration_seconds: number | null;
}

/** Đọc ngày chụp (DateTimeOriginal) trong EXIF của ảnh JPEG. Không có thì trả null. */
export function readExifDate(buf: ArrayBuffer): string | null {
  const v = new DataView(buf);
  if (v.byteLength < 4 || v.getUint16(0) !== 0xffd8) return null;
  let off = 2;
  while (off + 4 < v.byteLength) {
    const marker = v.getUint16(off);
    const len = v.getUint16(off + 2);
    if (marker === 0xffe1 && v.getUint32(off + 4) === 0x45786966) {   // "Exif"
      const t = off + 10;                                                // đầu TIFF
      const le = v.getUint16(t) === 0x4949;
      const u16 = (o: number) => v.getUint16(t + o, le);
      const u32 = (o: number) => v.getUint32(t + o, le);
      const findTag = (ifd: number, tag: number): number | null => {
        if (t + ifd + 2 > v.byteLength) return null;
        const n = u16(ifd);
        for (let i = 0; i < n; i++) {
          const e = ifd + 2 + i * 12;
          if (t + e + 12 > v.byteLength) return null;
          if (u16(e) === tag) return e;
        }
        return null;
      };
      const ascii = (e: number) => {
        const count = u32(e + 4); const at = count > 4 ? u32(e + 8) : e + 8;
        let s = ''; for (let i = 0; i < count - 1 && t + at + i < v.byteLength; i++) s += String.fromCharCode(v.getUint8(t + at + i));
        return s;
      };
      const ifd0 = u32(4);
      const exifPtr = findTag(ifd0, 0x8769);
      let entry = exifPtr !== null ? findTag(u32(exifPtr + 8), 0x9003) : null;   // DateTimeOriginal
      if (entry === null) entry = findTag(ifd0, 0x0132);                           // DateTime
      if (entry === null) return null;
      const m = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})/.exec(ascii(entry));
      if (!m || m[1] === '0000') return null;
      return `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:${m[6]}+07:00`;
    }
    if ((marker & 0xff00) !== 0xff00) return null;
    off += 2 + len;
  }
  return null;
}

/** Ảnh bìa + thời lượng của video, chụp khung hình ở giây thứ 1. */
function videoPoster(file: Blob): Promise<{ poster: Blob | null; width: number; height: number; duration: number }> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const v = document.createElement('video');
    v.muted = true; v.playsInline = true; v.preload = 'metadata'; v.src = url;
    const done = (poster: Blob | null) => { URL.revokeObjectURL(url); resolve({ poster, width: v.videoWidth, height: v.videoHeight, duration: Number.isFinite(v.duration) ? v.duration : 0 }); };
    const timer = setTimeout(() => done(null), 8000);
    v.onloadedmetadata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 2); };
    v.onseeked = () => {
      clearTimeout(timer);
      const scale = Math.min(1, 1600 / Math.max(v.videoWidth, v.videoHeight, 1));
      const c = document.createElement('canvas');
      c.width = Math.round(v.videoWidth * scale); c.height = Math.round(v.videoHeight * scale);
      try { c.getContext('2d')!.drawImage(v, 0, 0, c.width, c.height); c.toBlob((b) => done(b), 'image/webp', 0.85); } catch { done(null); }
    };
    v.onerror = () => { clearTimeout(timer); done(null); };
  });
}

async function imageSize(file: Blob): Promise<{ width: number; height: number } | null> {
  try { const b = await createImageBitmap(file); const r = { width: b.width, height: b.height }; b.close(); return r; } catch { return null; }
}

/** Tải một ảnh hoặc video: bản gốc + bản xem + ô lưới. */
export async function uploadMedia(familyId: string, file: File, visibility = 'family'): Promise<UploadedMedia> {
  const base = file.name.replace(/\.[^.]+$/, '');
  if (file.type.startsWith('video/')) {
    const original = await uploadBlob(familyId, file, file.name, 'original', null, visibility);
    const { poster, width, height, duration } = await videoPoster(file);
    let preview: string | null = null, thumb: string | null = null;
    if (poster) {
      preview = await uploadBlob(familyId, poster, `${base}-poster.webp`, 'thumb', original, visibility);
      const small = await makePreview(poster, 400);
      if (small) thumb = await uploadBlob(familyId, small, `${base}-400.webp`, 'thumb', original, visibility);
    }
    return { media_type: 'video', file_id: original, preview_file_id: preview, thumb_file_id: thumb,
      taken_at: file.lastModified ? new Date(file.lastModified).toISOString() : null,
      width: width || null, height: height || null, duration_seconds: duration ? Math.round(duration * 10) / 10 : null };
  }
  if (!file.type.startsWith('image/')) throw new Error(`“${file.name}” không phải ảnh hoặc video.`);
  const head = await file.slice(0, 256 * 1024).arrayBuffer();
  const exif = file.type === 'image/jpeg' ? readExifDate(head) : null;
  const original = await uploadBlob(familyId, file, file.name, 'original', null, visibility);
  const size = await imageSize(file);
  const big = await makePreview(file, 1600);
  const small = await makePreview(file, 400);
  const preview = big ? await uploadBlob(familyId, big, `${base}-1600.webp`, 'thumb', original, visibility) : null;
  const thumb = small ? await uploadBlob(familyId, small, `${base}-400.webp`, 'thumb', original, visibility) : null;
  return { media_type: 'photo', file_id: original, preview_file_id: preview, thumb_file_id: thumb,
    taken_at: exif ?? (file.lastModified ? new Date(file.lastModified).toISOString() : null),
    width: size?.width ?? null, height: size?.height ?? null, duration_seconds: null };
}
