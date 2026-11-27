// Tải tệp lên: giữ BẢN GỐC nguyên vẹn + tạo bản xem nhỏ (WebP) ngay trên thiết bị.
// Quy trình: tính SHA-256 → xin chỗ (core.request_upload kiểm tra quyền + hạn mức + trùng lặp)
//            → tải lên Storage đúng đường dẫn được cấp → xác nhận (core.confirm_upload).
import { core, supabase } from './supabase';
import { unwrap } from './errors';
import { sha256Hex } from './security';

export const BUCKET = 'family-files';
export const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf',
  'video/mp4', 'video/quicktime', 'video/webm', 'audio/mpeg', 'audio/mp4', 'audio/webm', 'audio/ogg', 'application/octet-stream'];
export const ACCEPT_IMAGES = 'image/jpeg,image/png,image/webp,image/heic,image/heif';

interface Reserved { file_id: string; object_path: string; already_exists: boolean }

export async function uploadBlob(familyId: string, blob: Blob, name: string, kind: 'original' | 'thumb', parent: string | null,
  visibility: string): Promise<string> {
  const type = blob.type.split(';')[0];
  if (!ACCEPT.includes(type)) throw new Error('Loại tệp chưa được hỗ trợ (ảnh JPG/PNG/WebP/HEIC, PDF, video MP4/MOV/WebM, ghi âm).');
  if (blob.size > 50 * 1024 * 1024) throw new Error(`“${name}” lớn hơn 50 MB — giới hạn mỗi tệp của gói miễn phí.`);
  if (type !== blob.type) blob = new Blob([blob], { type });
  const sha = await sha256Hex(await blob.arrayBuffer());
  const rows = await unwrap(core().rpc('request_upload', {
    p_family: familyId, p_name: name, p_mime: blob.type, p_size: blob.size, p_sha256: sha,
    p_kind: kind, p_parent: parent, p_visibility: visibility,
  })) as Reserved[];
  const r = rows[0];
  if (r.already_exists) return r.file_id;
  const { error } = await supabase.storage.from(BUCKET).upload(r.object_path, blob, { contentType: blob.type, upsert: false });
  if (error) throw error;
  await unwrap(core().rpc('confirm_upload', { p_file: r.file_id }));
  return r.file_id;
}

/** Thu nhỏ ảnh thành WebP (cạnh dài tối đa `max`). Trả về null nếu trình duyệt không đọc được định dạng (vd HEIC). */
export async function makePreview(file: Blob, max = 512): Promise<Blob | null> {
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(bmp.width * scale); canvas.height = Math.round(bmp.height * scale);
    canvas.getContext('2d')!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    bmp.close();
    return await new Promise((res) => canvas.toBlob((b) => res(b), 'image/webp', 0.85));
  } catch {
    return null;
  }
}

/** Ảnh đại diện: lưu bản gốc + bản xem 512px. Trả về id bản xem (hoặc bản gốc nếu không tạo được bản xem). */
export async function uploadAvatar(familyId: string, file: File, visibility = 'family'): Promise<string> {
  const originalId = await uploadBlob(familyId, file, file.name, 'original', null, visibility);
  const preview = await makePreview(file, 512);
  if (!preview) return originalId;
  return uploadBlob(familyId, preview, file.name.replace(/\.[^.]+$/, '') + '-512.webp', 'thumb', originalId, visibility);
}

/** Ảnh hóa đơn / chứng từ: lưu bản gốc + bản xem 1600px. Trả về id bản gốc (để tải bản gốc). PDF chỉ lưu bản gốc. */
export async function uploadDocument(familyId: string, file: File, visibility = 'family'): Promise<string> {
  const originalId = await uploadBlob(familyId, file, file.name, 'original', null, visibility);
  if (file.type.startsWith('image/')) {
    const preview = await makePreview(file, 1600);
    if (preview) await uploadBlob(familyId, preview, file.name.replace(/\.[^.]+$/, '') + '-1600.webp', 'thumb', originalId, visibility);
  }
  return originalId;
}

const urlCache = new Map<string, { url: string; exp: number }>();

/** Đường dẫn xem tạm (1 giờ) — chỉ cấp khi người dùng có quyền đọc tệp. */
export async function fileUrl(fileId: string, download = false): Promise<string | null> {
  const key = `${fileId}:${download}`;
  const hit = urlCache.get(key);
  if (hit && hit.exp > Date.now()) return hit.url;
  const { data: f } = await core().from('files').select('object_path, original_name').eq('id', fileId).maybeSingle();
  if (!f) return null;
  const { data, error } = await supabase.storage.from(BUCKET)
    .createSignedUrl(f.object_path as string, 3600, download ? { download: f.original_name as string } : undefined);
  if (error || !data) return null;
  urlCache.set(key, { url: data.signedUrl, exp: Date.now() + 50 * 60 * 1000 });
  return data.signedUrl;
}

/** Ký nhiều đường dẫn xem tạm một lần (cho lưới ảnh). Trả về map fileId → url. */
export async function fileUrls(ids: (string | null | undefined)[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const need = [...new Set(ids.filter((x): x is string => !!x))].filter((id) => {
    const hit = urlCache.get(`${id}:false`);
    if (hit && hit.exp > Date.now()) { out[id] = hit.url; return false; }
    return true;
  });
  for (let i = 0; i < need.length; i += 100) {
    const chunk = need.slice(i, i + 100);
    const { data: rows } = await core().from('files').select('id, object_path').in('id', chunk);
    const paths = (rows ?? []) as { id: string; object_path: string }[];
    if (!paths.length) continue;
    const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths.map((p) => p.object_path), 3600);
    (data ?? []).forEach((d: { signedUrl: string | null; path: string | null }) => {
      const f = paths.find((p) => p.object_path === d.path);
      if (f && d.signedUrl) { out[f.id] = d.signedUrl; urlCache.set(`${f.id}:false`, { url: d.signedUrl, exp: Date.now() + 50 * 60 * 1000 }); }
    });
  }
  return out;
}

/** Tải bản gốc của một ảnh xem trước (nếu có). */
export async function originalUrl(fileId: string): Promise<string | null> {
  const { data } = await core().from('files').select('id, parent_file').eq('id', fileId).maybeSingle();
  if (!data) return null;
  return fileUrl((data.parent_file as string | null) ?? (data.id as string), true);
}
