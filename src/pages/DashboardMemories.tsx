// Khối Tổng quan Giai đoạn 3: "Ngày này năm xưa" và hộp thời gian sắp mở.
import { usePerms } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate } from '../lib/format';
import { Link } from '../lib/router';
import { album, timeCapsule } from '../lib/supabase';
import { useLoad } from '../ui/kit';
import { useThumbs } from './Album';

export function DashboardMemories() {
  const perms = usePerms();
  const canAlbum = perms.can('album'), canCap = perms.can('time_capsule');
  const data = useLoad(async () => {
    const [otd, caps] = await Promise.all([
      canAlbum ? unwrap(album().rpc('on_this_day', { p_family: perms.familyId })) as Promise<{ item_id: string; years_ago: number; thumb_file_id: string | null }[]> : Promise.resolve([]),
      canCap ? unwrap(timeCapsule().rpc('list', { p_family: perms.familyId })) as Promise<{ capsule_id: string; title: string; open_on: string; sealed_at: string | null; is_open: boolean; days_left: number }[]> : Promise.resolve([]),
    ]);
    return { otd, caps: caps.filter((c) => c.sealed_at && (c.is_open ? c.days_left > -30 : c.days_left <= 60)) };
  }, [perms.familyId, canAlbum, canCap]);
  const thumbs = useThumbs((data.data?.otd ?? []).slice(0, 6).map((o) => o.thumb_file_id));
  if (!data.data || (data.data.otd.length === 0 && data.data.caps.length === 0)) return null;
  const { otd, caps } = data.data;
  return (
    <section className="card memory-card" style={{ marginBottom: 14 }}>
      {otd.length > 0 && <>
        <div className="card-head"><h2>📅 Ngày này năm xưa</h2><Link to="/album">Xem album</Link></div>
        <div className="strip">{otd.slice(0, 6).map((o) => (
          <Link key={o.item_id} to={`/album?anh=${o.item_id}`} className="strip-item">
            {thumbs[o.thumb_file_id ?? ''] ? <img src={thumbs[o.thumb_file_id!]} alt="" /> : <span className="tile-ph">🖼️</span>}<span>{o.years_ago} năm trước</span>
          </Link>))}</div>
      </>}
      {caps.map((c) => <p key={c.capsule_id} style={{ margin: '8px 0 0' }}>{c.is_open ? '📬' : '⏳'} <Link to="/hop-thoi-gian">{c.title}</Link> — {c.is_open ? 'đã mở, đọc ngay' : `mở ngày ${fmtDate(c.open_on)} (còn ${c.days_left} ngày)`}</p>)}
    </section>
  );
}
