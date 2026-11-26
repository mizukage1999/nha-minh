// Đọc danh sách release (JSON từ stdin), in ra tag CẦN XÓA theo chính sách giữ bản sao lưu:
//  - nightly: giữ 30 bản mới nhất + bản đầu tiên của mỗi tháng trong 12 tháng gần nhất
//  - pre_upgrade: giữ 90 ngày
//  - manual: giữ 12 bản mới nhất
// Kiểm thử: node scripts/backup-rotate.test.mjs
export function toDelete(releases, now = new Date()) {
  const byKind = (k) => releases.filter((r) => r.tagName.startsWith(`${k}-`))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const del = [];
  const nightly = byKind('nightly');
  const keepMonthly = new Set();
  const seenMonth = new Map();
  for (const r of [...nightly].reverse()) {                 // cũ → mới: bản đầu tiên của tháng
    const m = r.createdAt.slice(0, 7);
    if (!seenMonth.has(m)) seenMonth.set(m, r.tagName);
  }
  const cutoff12 = new Date(now); cutoff12.setUTCMonth(cutoff12.getUTCMonth() - 12);
  for (const [m, tag] of seenMonth) if (new Date(`${m}-01T00:00:00Z`) >= cutoff12) keepMonthly.add(tag);
  nightly.forEach((r, i) => { if (i >= 30 && !keepMonthly.has(r.tagName)) del.push(r.tagName); });
  const cutoff90 = now.getTime() - 90 * 864e5;
  for (const r of byKind('pre_upgrade')) if (new Date(r.createdAt).getTime() < cutoff90) del.push(r.tagName);
  byKind('manual').forEach((r, i) => { if (i >= 12) del.push(r.tagName); });
  return del;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  let input = '';
  process.stdin.on('data', (c) => (input += c));
  process.stdin.on('end', () => { for (const t of toDelete(JSON.parse(input || '[]'))) console.log(t); });
}
