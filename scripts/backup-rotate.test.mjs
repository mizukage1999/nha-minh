import assert from 'node:assert/strict';
import { toDelete } from './backup-rotate.mjs';

const now = new Date('2026-11-26T00:00:00Z');
const rel = [];
for (let d = 0; d < 400; d++) {
  const t = new Date(now.getTime() - d * 864e5);
  rel.push({ tagName: `nightly-${t.toISOString().slice(0, 10)}`, createdAt: t.toISOString() });
}
rel.push({ tagName: 'pre_upgrade-old', createdAt: '2026-07-01T00:00:00Z' });
rel.push({ tagName: 'pre_upgrade-new', createdAt: '2026-11-01T00:00:00Z' });
const del = new Set(toDelete(rel, now));
const kept = rel.filter((r) => !del.has(r.tagName));
const keptNightly = kept.filter((r) => r.tagName.startsWith('nightly-'));
assert.ok(rel.slice(0, 30).every((r) => !del.has(r.tagName)), 'giữ 30 bản gần nhất');
assert.ok(keptNightly.length >= 30 && keptNightly.length <= 43, `số bản giữ hợp lý: ${keptNightly.length}`);
assert.ok(!del.has('nightly-2026-01-01'), 'giữ bản đầu tháng 1/2026');
assert.ok(del.has('nightly-2026-01-02'), 'xóa bản giữa tháng cũ');
assert.ok(del.has('pre_upgrade-old') && !del.has('pre_upgrade-new'), 'pre_upgrade giữ 90 ngày');
console.log('backup-rotate: đạt', keptNightly.length, 'bản nightly được giữ');
