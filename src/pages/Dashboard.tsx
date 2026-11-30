import { usePerms, useAuth } from '../lib/auth';
import { unwrap } from '../lib/errors';
import { fmtDate, fmtDateTime, relativeDays, todayVN } from '../lib/format';
import { currentSearch, Link } from '../lib/router';
import { core, people } from '../lib/supabase';
import type { BackupRow, NotificationRow, UpcomingEvent } from '../lib/types';
import { Badge, Empty, ErrorBox, Loading, useLoad } from '../ui/kit';
import { DashboardFinance } from './DashboardFinance';
import { DashboardMemories } from './DashboardMemories';
import { DashboardQuickCard, DashboardToday } from './DashboardToday';
import { DEFAULT_HOME, HOME_BLOCKS, HomeCustomizer } from './HomeCustomizer';
import { useUiPrefs } from '../lib/uiPrefs';
import { useState, type ReactNode } from 'react';

const EVENT_ICON: Record<string, string> = { birthday: '🎂', death_anniversary: '🕯️', wedding: '💍', anniversary: '🎉', other: '📌' };

function greeting() {
  const h = Number(new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Ho_Chi_Minh', hour: 'numeric', hour12: false }).format(new Date()));
  return h < 11 ? 'Chào buổi sáng' : h < 14 ? 'Chào buổi trưa' : h < 18 ? 'Chào buổi chiều' : 'Chào buổi tối';
}

export function Dashboard() {
  const { me } = useAuth();
  const { prefs } = useUiPrefs();
  const [customize, setCustomize] = useState(() => new URLSearchParams(currentSearch()).has('tuy-chinh'));
  const perms = usePerms();
  const events = useLoad(async () => (await unwrap(people().rpc('upcoming_events', { p_family: perms.familyId, p_days: 30 }))) as UpcomingEvent[], [perms.familyId]);
  const stats = useLoad(async () => {
    const [p, m] = await Promise.all([
      people().from('persons').select('id', { count: 'exact', head: true }),
      core().from('memberships').select('id', { count: 'exact', head: true }).eq('status', 'active'),
    ]);
    return { persons: p.count ?? 0, members: m.count ?? 0 };
  }, []);
  const notes = useLoad(async () => (await unwrap(core().from('notifications').select('*').is('read_at', null)
    .order('created_at', { ascending: false }).limit(5))) as NotificationRow[], []);
  const backup = useLoad(async () => perms.isAdmin
    ? ((await unwrap(core().from('backups').select('*').order('finished_at', { ascending: false }).limit(1))) as BackupRow[])[0] ?? null
    : null, [perms.isAdmin]);

  const sorted = [...(events.data ?? [])].sort((a, b) => a.days_left - b.days_left);
  const backupAgeH = backup.data ? (Date.now() - new Date(backup.data.finished_at).getTime()) / 3.6e6 : null;

  const blocks: Record<string, ReactNode> = {
    loi_chao: (
      <section className="hero">
        <div><h1>{greeting()}, {me?.membership?.display_name ?? ''} 👋</h1><p>Hôm nay {fmtDate(todayVN())} · chúc cả nhà một ngày vui</p></div>
        <svg className="hero-art" viewBox="0 0 120 84" aria-hidden>
          <circle cx="96" cy="20" r="12" fill="#FFD36E" /><circle cx="96" cy="20" r="18" fill="#FFD36E" opacity=".25" />
          <path d="M0 74 Q30 58 60 70 T120 66 V84 H0Z" fill="var(--g2)" opacity=".55" />
          <rect x="30" y="38" width="44" height="34" rx="3" fill="#FFF8EE" stroke="var(--brown)" strokeWidth="2" />
          <path d="M24 42 L52 18 L80 42" fill="none" stroke="var(--brown)" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" />
          <rect x="46" y="52" width="12" height="20" rx="2" fill="var(--accent)" /><rect x="35" y="45" width="8" height="8" rx="1.5" fill="#FFD36E" /><rect x="61" y="45" width="8" height="8" rx="1.5" fill="#FFD36E" />
        </svg>
      </section>
    ),
    the_thong_tin: <DashboardQuickCard />,
    hom_nay: <DashboardToday />,
    tai_chinh: <DashboardFinance />,
    ky_niem: <DashboardMemories />,
    su_kien: (
        <section className="card">
          <div className="card-head"><h2>Sinh nhật, ngày giỗ, kỷ niệm (30 ngày tới)</h2></div>
          {events.loading ? <Loading /> : events.error ? <ErrorBox error={events.error} onRetry={events.reload} /> :
            sorted.length === 0 ? <Empty icon="📅">Không có sự kiện nào trong 30 ngày tới. <Link to="/thanh-vien">Thêm ngày sinh, ngày giỗ</Link></Empty> : (
              <ul className="list">
                {sorted.map((e) => (
                  <li key={e.event_id}>
                    <span aria-hidden style={{ fontSize: '1.4rem' }}>{EVENT_ICON[e.kind]}</span>
                    <div className="grow">
                      <Link to={`/thanh-vien/${e.person_id}`} className="title">{e.title}</Link>
                      <div className="faint">{fmtDate(e.next_date)}{e.lunar_label ? ` · ${e.lunar_label}` : ''}
                        {e.kind === 'birthday' && e.occurrence ? ` · tròn ${e.occurrence} tuổi` : ''}
                        {e.kind === 'death_anniversary' && e.occurrence ? ` · giỗ lần ${e.occurrence}` : ''}</div>
                    </div>
                    <Badge tone={e.days_left <= 3 ? 'amber' : undefined}>{relativeDays(e.days_left)}</Badge>
                  </li>
                ))}
              </ul>
            )}
        </section>

    ),
    thong_bao: (
          <section className="card">
            <div className="card-head"><h2>Thông báo mới</h2><Link to="/thong-bao">Xem tất cả</Link></div>
            {notes.loading ? <Loading /> : (notes.data ?? []).length === 0 ? <p className="faint">Không có thông báo chưa đọc.</p> : (
              <ul className="list">{notes.data!.map((n) => (
                <li key={n.id}><div className="grow"><div className="title">{n.title}</div><div className="faint">{fmtDateTime(n.created_at)}</div></div></li>
              ))}</ul>
            )}
          </section>

    ),
    thanh_vien: (
          <section className="card">
            <div className="grid grid-3">
              <div className="stat"><span className="faint">Hồ sơ thành viên</span><b>{stats.data?.persons ?? '…'}</b></div>
              <div className="stat"><span className="faint">Tài khoản đang dùng</span><b>{stats.data?.members ?? '…'}</b></div>
            </div>
            <div className="form-actions" style={{ justifyContent: 'flex-start' }}>
              <Link to="/thanh-vien?them=1" className="btn small">+ Thêm hồ sơ</Link>
            </div>
          </section>

    ),
    sao_luu: perms.isAdmin ? (

            <section className="card">
              <div className="card-head"><h2>Tình trạng sao lưu</h2><Link to="/sao-luu">Chi tiết</Link></div>
              {backup.loading ? <Loading /> : !backup.data ? (
                <div className="alert warn">Chưa có bản sao lưu nào. Hoàn tất <b>docs/SETUP.md, bước 7</b> để bật sao lưu tự động hằng đêm.</div>
              ) : backup.data.status === 'success' && backup.data.verified && backupAgeH! < 36 ? (
                <div className="alert ok">Bản gần nhất: {fmtDateTime(backup.data.finished_at)} — đã khôi phục thử thành công.</div>
              ) : (
                <div className="alert error">Bản gần nhất {backup.data.status === 'success' ? 'đã cũ' : 'bị lỗi'} ({fmtDateTime(backup.data.finished_at)}). Kiểm tra mục Sao lưu.</div>
              )}
            </section>
    ) : null,
  };
  const order = (prefs.home_blocks ?? DEFAULT_HOME).filter((k) => k in blocks);
  return (
    <div>
      {perms.role && ['owner', 'admin'].includes(perms.role) && !perms.aal2 && (
        <div className="alert warn" style={{ marginBottom: 14 }}>Phiên này chưa xác thực 2 lớp nên đang ở quyền thường.</div>
      )}
      {me && me.has_mfa && me.recovery_codes_left < 3 && (
        <div className="alert warn" style={{ marginBottom: 14 }}>Bạn chỉ còn {me.recovery_codes_left} mã khôi phục. <Link to="/bao-mat">Tạo bộ mã mới</Link>.</div>
      )}

      <div className="home-grid">
        {order.map((k) => blocks[k] && <div key={k} className={`home-block ${HOME_BLOCKS.find((b) => b[0] === k)?.[2] ? 'half' : ''}`}>{blocks[k]}</div>)}
      </div>
      <div className="center" style={{ marginTop: 18 }}><button className="btn ghost small" onClick={() => setCustomize(true)}>⚙️ Tùy chỉnh trang chính</button></div>
      {customize && <HomeCustomizer onClose={() => setCustomize(false)} />}
    </div>
  );
}
