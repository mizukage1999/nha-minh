// Biểu đồ nhỏ vẽ bằng SVG/CSS (không cần thư viện ngoài).
import { vnd, vndShort } from '../lib/money';

/** Cột đôi Thu (xanh) – Chi (nâu) theo kỳ. */
export function IncomeExpenseBars({ rows, single }: { rows: { label: string; income: number; expense: number }[]; single?: boolean }) {
  const max = Math.max(1, ...rows.flatMap((r) => [r.income, r.expense]));
  const W = 760, H = 220, pad = 56, slot = (W - pad - 8) / Math.max(rows.length, 1), bw = Math.min(single ? 40 : 22, slot / (single ? 1.8 : 2.6));
  const y = (v: number) => H - 26 - (v / max) * (H - 46);
  const ticks = [0, 0.5, 1].map((f) => f * max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Biểu đồ thu chi" style={{ width: '100%', height: 'auto' }}>
      {ticks.map((t) => (
        <g key={t}><line x1={pad} x2={W - 4} y1={y(t)} y2={y(t)} stroke="var(--line)" />
          <text x={pad - 4} y={y(t) + 4} fontSize="11" textAnchor="end" fill="var(--ink-3)">{vndShort(t)}</text></g>
      ))}
      {rows.map((r, i) => {
        const cx = pad + slot * i + slot / 2;
        return (
          <g key={r.label}>
            {!single && <rect x={cx - bw - 1} y={y(r.income)} width={bw} height={H - 26 - y(r.income)} rx="3" fill="var(--green)"><title>Thu {r.label}: {vnd(r.income)}</title></rect>}
            <rect x={single ? cx - bw / 2 : cx + 1} y={y(r.expense)} width={bw} height={H - 26 - y(r.expense)} rx="3" fill="var(--brown)"><title>{single ? '' : 'Chi '}{r.label}: {vnd(r.expense)}</title></rect>
            {single && r.expense > 0 && <text x={cx} y={y(r.expense) - 5} fontSize="11" textAnchor="middle" fill="var(--ink-2)">{vndShort(r.expense)}</text>}
            <text x={cx} y={H - 8} fontSize="11" textAnchor="middle" fill="var(--ink-2)">{r.label}</text>
          </g>
        );
      })}
    </svg>
  );
}

/** Thanh ngang tỉ lệ (danh mục, ngân sách). */
export function HBar({ value, max, tone }: { value: number; max: number; tone?: 'ok' | 'warn' | 'over' }) {
  const pct = max > 0 ? Math.min(100, (value / max) * 100) : 0;
  const color = tone === 'over' ? 'var(--red)' : tone === 'warn' ? 'var(--amber)' : 'var(--brown-soft)';
  return (
    <div style={{ background: 'var(--cream-2)', borderRadius: 99, height: 8, overflow: 'hidden' }} aria-hidden>
      <div style={{ width: `${pct}%`, background: color, height: '100%', borderRadius: 99 }} />
    </div>
  );
}
