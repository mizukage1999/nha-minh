// MODULE 16 — Cây gia đình nội ngoại: vẽ từ hồ sơ thành viên + quan hệ (cha/mẹ – con, vợ/chồng).
import { useMemo, useState } from 'react';
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { useRouter } from '../lib/router';
import { people } from '../lib/supabase';
import { Empty, ErrorBox, Loading, PageHead, useLoad } from '../ui/kit';
import { useThumbs } from './Album';

export interface TreePerson { id: string; full_name: string; nickname: string | null; gender: string | null; birth_date: string | null; death_date: string | null;
  is_deceased: boolean; side: string | null; relation_label: string | null; avatar_file_id: string | null; sort_order: number }
export interface TreeRel { id: string; a: string; b: string; kind: 'parent' | 'spouse' | 'sibling' | 'other'; label: string | null }

export const NODE_W = 150, NODE_H = 66, GAP_X = 22, GAP_Y = 84;

/** Xếp cây theo thế hệ. Trả về toạ độ từng người, các đường nối và người chưa nối vào cây. */
export function layoutTree(persons: TreePerson[], rels: TreeRel[]) {
  const ids = new Set(persons.map((p) => p.id));
  const R = rels.filter((r) => ids.has(r.a) && ids.has(r.b));
  const parents = new Map<string, string[]>(), spouses = new Map<string, string[]>();
  const push = (m: Map<string, string[]>, k: string, v: string) => m.set(k, [...(m.get(k) ?? []), v]);
  for (const r of R) {
    if (r.kind === 'parent') push(parents, r.b, r.a);
    if (r.kind === 'spouse') { push(spouses, r.a, r.b); push(spouses, r.b, r.a); }
  }
  const linked = new Set(R.filter((r) => r.kind === 'parent' || r.kind === 'spouse').flatMap((r) => [r.a, r.b]));
  const inTree = persons.filter((p) => linked.has(p.id));
  const gen = new Map(inTree.map((p) => [p.id, 0]));
  for (let iter = 0; iter < inTree.length * 2 + 2; iter++) {
    let changed = false;
    for (const [child, ps] of parents) for (const p of ps) {
      const want = (gen.get(p) ?? 0) + 1;
      if ((gen.get(child) ?? 0) < want) { gen.set(child, want); changed = true; }
    }
    for (const [a, ss] of spouses) for (const b of ss) {
      const m = Math.max(gen.get(a) ?? 0, gen.get(b) ?? 0);
      if (gen.get(a) !== m) { gen.set(a, m); changed = true; }
    }
    if (!changed) break;
  }
  const levels: string[][] = [];
  for (const p of inTree) { const g = gen.get(p.id) ?? 0; (levels[g] ??= []).push(p.id); }
  const byId = new Map(persons.map((p) => [p.id, p]));
  const x = new Map<string, number>();
  levels.forEach((lvl, g) => {
    const key = (id: string) => {
      const ps = parents.get(id) ?? [];
      if (g > 0 && ps.length) return ps.reduce((s, p) => s + (x.get(p) ?? 0), 0) / ps.length;
      const sp = (spouses.get(id) ?? []).find((s) => (parents.get(s) ?? []).length);
      if (g > 0 && sp) return (parents.get(sp)!.reduce((s, p) => s + (x.get(p) ?? 0), 0) / parents.get(sp)!.length) + 0.5;
      return byId.get(id)!.sort_order * 1000 + (byId.get(id)!.birth_date ? Number(byId.get(id)!.birth_date!.slice(0, 4)) : 9999) / 10000;
    };
    // gom vợ chồng đứng cạnh nhau
    const sorted = [...lvl].sort((a, b) => key(a) - key(b));
    const ordered: string[] = [];
    for (const id of sorted) {
      if (ordered.includes(id)) continue;
      ordered.push(id);
      for (const s of spouses.get(id) ?? []) if (lvl.includes(s) && !ordered.includes(s)) ordered.push(s);
    }
    let cursor = 0;
    ordered.forEach((id) => {
      const want = g > 0 && (parents.get(id) ?? []).length ? key(id) - (NODE_W + GAP_X) / 2 : cursor;
      const pos = Math.max(cursor, want);
      x.set(id, pos); cursor = pos + NODE_W + GAP_X;
    });
  });
  const minX = Math.min(0, ...x.values());
  const nodes = inTree.map((p) => ({ p, x: (x.get(p.id) ?? 0) - minX + 10, y: (gen.get(p.id) ?? 0) * (NODE_H + GAP_Y) + 10 }));
  const pos = new Map(nodes.map((n) => [n.p.id, n]));
  const lines: string[] = [];
  for (const r of R) if (r.kind === 'spouse' && pos.has(r.a) && pos.has(r.b)) {
    const [l, rr] = [pos.get(r.a)!, pos.get(r.b)!].sort((m, n) => m.x - n.x);
    if (l.y === rr.y) lines.push(`M${l.x + NODE_W},${l.y + NODE_H / 2} H${rr.x}`);
  }
  for (const [child, ps] of parents) {
    const c = pos.get(child); if (!c) continue;
    const pp = ps.map((p) => pos.get(p)).filter(Boolean) as { x: number; y: number }[];
    if (!pp.length) continue;
    const isCouple = pp.length === 2 && pp[0].y === pp[1].y;
    const sx = isCouple ? (Math.min(pp[0].x, pp[1].x) + NODE_W + Math.max(pp[0].x, pp[1].x)) / 2 : pp[0].x + NODE_W / 2;
    const sy = isCouple ? pp[0].y + NODE_H / 2 : pp[0].y + NODE_H;
    const midY = c.y - GAP_Y / 2;
    lines.push(`M${sx},${sy} V${midY} H${c.x + NODE_W / 2} V${c.y}`);
  }
  const width = Math.max(320, ...nodes.map((n) => n.x + NODE_W + 10));
  const height = Math.max(120, ...nodes.map((n) => n.y + NODE_H + 10));
  return { nodes, lines, width, height, loose: persons.filter((p) => !linked.has(p.id)) };
}

export function FamilyTreePage() {
  const perms = usePerms();
  const { navigate } = useRouter();
  const [side, setSide] = useState<'all' | 'noi' | 'ngoai'>('all');
  const [zoom, setZoom] = useState(1);
  const data = useLoad(async () => (await unwrap(people().rpc('tree_data', { p_family: perms.familyId })) as { persons: TreePerson[]; relationships: TreeRel[] }[])[0], [perms.familyId]);
  const persons = useMemo(() => (data.data?.persons ?? []).filter((p) => side === 'all' || !p.side || p.side === side || p.side === 'nha_minh'), [data.data, side]);
  const tree = useMemo(() => layoutTree(persons, data.data?.relationships ?? []), [persons, data.data]);
  const avatars = useThumbs(persons.map((p) => p.avatar_file_id));
  if (!perms.can('family_tree')) return <Empty icon="🔒">Bạn chưa được cấp quyền xem cây gia đình.</Empty>;
  if (data.loading) return <Loading />;
  if (data.error) return <ErrorBox error={data.error} onRetry={data.reload} />;
  return (
    <div>
      <PageHead title="Cây gia đình" sub="Vẽ tự động từ Hồ sơ thành viên. Thêm quan hệ (cha/mẹ – con, vợ/chồng) trong từng hồ sơ để cây đầy đủ." >
        <button className="btn secondary" onClick={() => navigate('/thanh-vien')}>Quản lý hồ sơ</button>
      </PageHead>
      <div className="row" style={{ marginBottom: 10 }}>
        <div className="seg">{([['all', 'Cả hai bên'], ['noi', 'Bên nội'], ['ngoai', 'Bên ngoại']] as const).map(([k, l]) =>
          <button key={k} className={side === k ? 'on' : ''} aria-pressed={side === k} onClick={() => setSide(k)}>{l}</button>)}</div>
        <span className="spacer" />
        <button className="btn ghost small" aria-label="Thu nhỏ" onClick={() => setZoom(Math.max(0.4, zoom - 0.15))}>−</button>
        <span className="faint">{Math.round(zoom * 100)}%</span>
        <button className="btn ghost small" aria-label="Phóng to" onClick={() => setZoom(Math.min(1.6, zoom + 0.15))}>+</button>
      </div>
      {tree.nodes.length === 0 ? (
        <div className="card"><Empty icon="🌳">Chưa có quan hệ nào. Mở một hồ sơ → “Quan hệ” → thêm cha/mẹ, con, vợ/chồng.</Empty></div>
      ) : (
        <div className="card tree-wrap">
          <svg width={tree.width * zoom} height={tree.height * zoom} viewBox={`0 0 ${tree.width} ${tree.height}`} role="img" aria-label="Sơ đồ cây gia đình">
            {tree.lines.map((d, i) => <path key={i} d={d} fill="none" stroke="var(--sand)" strokeWidth="2" />)}
            {tree.nodes.map(({ p, x, y }) => (
              <g key={p.id} className="tree-node" transform={`translate(${x},${y})`} role="link" tabIndex={0} aria-label={p.full_name}
                onClick={() => navigate(`/thanh-vien/${p.id}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/thanh-vien/${p.id}`)}>
                <rect width={NODE_W} height={NODE_H} rx="12" className={`tree-box ${p.gender ?? ''} ${p.is_deceased ? 'deceased' : ''}`} />
                {p.avatar_file_id && avatars[p.avatar_file_id]
                  ? <image href={avatars[p.avatar_file_id]} x="8" y="13" width="40" height="40" style={{ clipPath: 'circle(20px at 20px 20px)' }} preserveAspectRatio="xMidYMid slice" />
                  : <circle cx="28" cy="33" r="19" className="tree-avatar" />}
                {!p.avatar_file_id && <text x="28" y="38" textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--brown)">{(p.nickname || p.full_name).split(' ').pop()!.slice(0, 2)}</text>}
                <text x="54" y="26" fontSize="12.5" fontWeight="700" fill="var(--ink)">{trim(p.nickname || p.full_name, 13)}</text>
                <text x="54" y="42" fontSize="11" fill="var(--ink-3)">{trim(p.relation_label ?? '', 15)}</text>
                <text x="54" y="56" fontSize="10.5" fill="var(--ink-3)">{years(p)}</text>
              </g>
            ))}
          </svg>
        </div>
      )}
      {tree.loose.length > 0 && (
        <div className="card"><h3>Chưa nối vào cây ({tree.loose.length})</h3>
          <div className="chips">{tree.loose.map((p) => <button key={p.id} className="chip" onClick={() => navigate(`/thanh-vien/${p.id}`)}>{p.nickname || p.full_name}</button>)}</div>
          <p className="faint">Mở hồ sơ để thêm quan hệ với người khác trong gia đình.</p>
        </div>
      )}
    </div>
  );
}

const trim = (s: string, n: number) => (s.length > n ? s.slice(0, n - 1) + '…' : s);
function years(p: TreePerson) {
  const b = p.birth_date?.slice(0, 4), d = p.death_date?.slice(0, 4);
  if (p.is_deceased) return `${b ?? '?'} – ${d ?? '?'} ✝`;
  return b ? `Sinh ${b}` : '';
}
