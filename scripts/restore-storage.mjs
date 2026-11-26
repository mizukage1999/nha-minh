// Tải lại toàn bộ tệp từ thư mục storage/ của bản sao lưu lên bucket family-files (dự án mới hoặc dự án cũ).
// Dùng: SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/restore-storage.mjs <thư-mục-storage>
import { readdir, readFile } from 'node:fs/promises';
import { extname, join, relative } from 'node:path';

const [, , src] = process.argv;
const base = process.env.SUPABASE_URL; const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!src || !base || !key) { console.error('Thiếu tham số/biến môi trường'); process.exit(2); }
const MIME = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.heic': 'image/heic', '.heif': 'image/heif', '.pdf': 'application/pdf' };

async function* walk(dir) {
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) yield* walk(p); else yield p;
  }
}
let ok = 0, fail = 0;
for await (const file of walk(src)) {
  const path = relative(src, file).split('\\').join('/');
  const r = await fetch(`${base}/storage/v1/object/family-files/${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${key}`, apikey: key, 'Content-Type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'x-upsert': 'true' },
    body: await readFile(file),
  });
  if (r.ok) ok++; else { fail++; console.error(`Lỗi ${r.status}: ${path}`); }
}
console.log(`Khôi phục tệp: ${ok} thành công, ${fail} lỗi`);
process.exit(fail ? 1 : 0);
