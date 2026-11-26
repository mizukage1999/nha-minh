// Tải toàn bộ tệp trong bucket family-files (dùng service role key, chỉ chạy trong job sao lưu).
// Dùng: node scripts/backup-storage.mjs <thư-mục-đích>
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';

const [, , dest] = process.argv;
const base = process.env.SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
const BUCKET = 'family-files';
if (!dest || !base || !key) { console.error('Thiếu tham số/biến môi trường'); process.exit(2); }
const headers = { Authorization: `Bearer ${key}`, apikey: key };

async function list(prefix) {
  const out = [];
  for (let offset = 0; ; offset += 1000) {
    const r = await fetch(`${base}/storage/v1/object/list/${BUCKET}`, {
      method: 'POST', headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ prefix, limit: 1000, offset }),
    });
    if (!r.ok) throw new Error(`Liệt kê ${prefix} lỗi ${r.status}`);
    const items = await r.json();
    out.push(...items);
    if (items.length < 1000) return out;
  }
}

async function walk(prefix) {
  let n = 0;
  for (const it of await list(prefix)) {
    const path = prefix ? `${prefix}/${it.name}` : it.name;
    if (it.id === null) { n += await walk(path); continue; }     // thư mục
    const r = await fetch(`${base}/storage/v1/object/${BUCKET}/${path}`, { headers });
    if (!r.ok) throw new Error(`Tải ${path} lỗi ${r.status}`);
    const file = join(dest, path);
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, Buffer.from(await r.arrayBuffer()));
    n++;
  }
  return n;
}

const total = await walk('');
console.log(`Đã tải ${total} tệp từ Storage`);
