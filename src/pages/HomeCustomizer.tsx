// Tùy chỉnh trang chính (ẩn / hiện / sắp xếp khối) và 4 mục thanh dưới trên điện thoại.
import { useState } from 'react';
import { usePerms } from '../lib/auth';
import { useUiPrefs } from '../lib/uiPrefs';
import { Modal, Spinner, useToast } from '../ui/kit';
import { NAV, navAllowed } from '../ui/Layout';

/** [mã, tên, nửa cột trên máy tính, chỉ quản trị] */
export const HOME_BLOCKS: [string, string, boolean, boolean][] = [
  ['loi_chao', '👋 Lời chào', false, false],
  ['the_thong_tin', '🪪 Thẻ thông tin (đi tiêm, đi khám)', false, false],
  ['hom_nay', '📅 Hôm nay & việc của tôi', false, false],
  ['tai_chinh', '💰 Chi tiêu tháng, hóa đơn, cần mua', false, false],
  ['ky_niem', '🖼️ Ngày này năm xưa, hộp thời gian', false, false],
  ['su_kien', '🎂 Sinh nhật, ngày giỗ sắp tới', true, false],
  ['thong_bao', '🔔 Thông báo mới', true, false],
  ['thanh_vien', '👨‍👩‍👧 Số hồ sơ, tài khoản', true, false],
  ['sao_luu', '💾 Tình trạng sao lưu', true, true],
];
export const DEFAULT_HOME = HOME_BLOCKS.map((b) => b[0]);
export const DEFAULT_BOTTOM = NAV.filter((n) => n.mobile && n.to !== '/').map((n) => n.to);

export function HomeCustomizer({ onClose }: { onClose: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const { prefs, save } = useUiPrefs();
  const [tab, setTab] = useState<'home' | 'bottom'>('home');
  const blocks = HOME_BLOCKS.filter((b) => !b[3] || perms.isAdmin);
  const shown0 = (prefs.home_blocks ?? DEFAULT_HOME).filter((k) => blocks.some((b) => b[0] === k));
  const [shown, setShown] = useState<string[]>(shown0);
  const hidden = blocks.filter((b) => !shown.includes(b[0])).map((b) => b[0]);
  const navChoices = NAV.filter((n) => n.to !== '/' && navAllowed(n, perms) && !n.admin);
  const [bottom, setBottom] = useState<string[]>((prefs.bottom_nav ?? DEFAULT_BOTTOM).filter((t) => navChoices.some((n) => n.to === t)).slice(0, 4));
  const [busy, setBusy] = useState(false);
  const label = (k: string) => blocks.find((b) => b[0] === k)?.[1] ?? k;
  const move = (i: number, d: number) => { const a = [...shown]; const j = i + d; if (j < 0 || j >= a.length) return; [a[i], a[j]] = [a[j], a[i]]; setShown(a); };
  const done = async () => {
    setBusy(true);
    try { await save({ home_blocks: shown, bottom_nav: bottom }); toast.ok('Đã lưu — áp dụng cho mọi thiết bị của bạn'); onClose(); }
    catch (e) { toast.error(e); onClose(); } finally { setBusy(false); }
  };
  return (
    <Modal title="Tùy chỉnh trang chính" onClose={onClose}>
      <div className="stack">
        <div className="seg"><button className={tab === 'home' ? 'on' : ''} onClick={() => setTab('home')}>Các khối trên trang chính</button>
          <button className={tab === 'bottom' ? 'on' : ''} onClick={() => setTab('bottom')}>Thanh dưới (điện thoại)</button></div>
        {tab === 'home' ? (
          <>
            <p className="faint" style={{ margin: 0 }}>Bỏ chọn để ẩn, dùng ↑ ↓ để đổi thứ tự. Ẩn ở đây không xóa dữ liệu, chỉ không hiện trên trang chính.</p>
            <ul className="list custom-list">
              {shown.map((k, i) => (
                <li key={k} className="row">
                  <label className="check grow"><input type="checkbox" checked onChange={() => setShown(shown.filter((x) => x !== k))} /> {label(k)}</label>
                  <button className="btn ghost small" aria-label={`Đưa ${label(k)} lên`} disabled={i === 0} onClick={() => move(i, -1)}>↑</button>
                  <button className="btn ghost small" aria-label={`Đưa ${label(k)} xuống`} disabled={i === shown.length - 1} onClick={() => move(i, 1)}>↓</button>
                </li>))}
              {hidden.map((k) => (
                <li key={k} className="row hidden-row">
                  <label className="check grow"><input type="checkbox" checked={false} onChange={() => setShown([...shown, k])} /> {label(k)} <span className="faint">· đang ẩn</span></label>
                </li>))}
            </ul>
          </>
        ) : (
          <>
            <p className="faint" style={{ margin: 0 }}>Chọn tối đa 4 mục hay dùng nhất. “Tổng quan” và “Thêm” luôn có sẵn ở hai đầu.</p>
            <div className="chips">{navChoices.map((n) => {
              const on = bottom.includes(n.to);
              return <button key={n.to} type="button" className={`chip ${on ? 'on' : ''}`} aria-pressed={on} disabled={!on && bottom.length >= 4}
                onClick={() => setBottom(on ? bottom.filter((x) => x !== n.to) : [...bottom, n.to])}>{n.icon} {n.short ?? n.label}</button>;
            })}</div>
            <div className="bottom-preview">
              <span>🏠<small>Tổng quan</small></span>
              {bottom.map((t) => { const n = NAV.find((x) => x.to === t)!; return <span key={t}>{n.icon}<small>{n.short ?? n.label}</small></span>; })}
              <span>☰<small>Thêm</small></span>
            </div>
          </>
        )}
        <div className="form-actions">
          <button className="btn ghost small" onClick={() => { setShown(blocks.map((b) => b[0])); setBottom(DEFAULT_BOTTOM.filter((t) => navChoices.some((n) => n.to === t)).slice(0, 4)); }}>Về mặc định</button>
          <span className="spacer" />
          <button className="btn secondary" onClick={onClose}>Hủy</button>
          <button className="btn" disabled={busy} onClick={() => void done()}>{busy ? <Spinner /> : 'Lưu'}</button>
        </div>
      </div>
    </Modal>
  );
}
