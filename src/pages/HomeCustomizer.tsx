// Tùy chỉnh trang chính (ẩn / hiện / sắp xếp khối) và 4 mục thanh dưới trên điện thoại.
import { useState } from 'react';
import { usePerms } from '../lib/auth';
import { useUiPrefs } from '../lib/uiPrefs';
import { Modal, Spinner, useToast } from '../ui/kit';
import { NAV, navAllowed } from '../ui/Layout';
import { Icon, NAV_ICON } from '../ui/icons';

/** [mã, tên, cỡ trên máy tính (full = cả hàng, main = cột rộng, side = cột hẹp), chỉ quản trị] */
export const HOME_BLOCKS: [string, string, 'full' | 'main' | 'side', boolean][] = [
  ['loi_chao', 'Lời chào & điểm nổi bật hôm nay', 'full', false],
  ['thanh_vien', 'Thành viên', 'full', false],
  ['the_thong_tin', 'Lối tắt (ghi thu chi, ghi nhanh, thẻ thông tin…)', 'full', false],
  ['hom_nay', 'Hôm nay & sắp tới', 'main', false],
  ['tai_chinh', 'Khu vực riêng (tài chính, hóa đơn — cần xác thực)', 'side', false],
  ['viec', 'Việc nhà', 'main', false],
  ['tien_ich', 'Mua sắm · Tiêm chủng · Sinh nhật · Cột mốc của bé', 'side', false],
  ['ky_niem', 'Kỷ niệm gia đình', 'side', false],
  ['thong_bao', 'Thông báo mới', 'main', false],
  ['sao_luu', 'Tình trạng sao lưu', 'side', true],
];
/** Mã khối của phiên bản trang chính trước (để khối mới tự hiện cho người đã tùy chỉnh). */
export const LEGACY_HOME = ['loi_chao', 'the_thong_tin', 'hom_nay', 'tai_chinh', 'ky_niem', 'su_kien', 'thong_bao', 'thanh_vien', 'sao_luu'];
export const DEFAULT_HOME = HOME_BLOCKS.map((b) => b[0]);
export const DEFAULT_BOTTOM = NAV.filter((n) => n.mobile && n.to !== '/').map((n) => n.to);

export function HomeCustomizer({ onClose }: { onClose: () => void }) {
  const perms = usePerms();
  const toast = useToast();
  const { prefs, save } = useUiPrefs();
  const [tab, setTab] = useState<'home' | 'bottom'>('home');
  const blocks = HOME_BLOCKS.filter((b) => !b[3] || perms.isAdmin);
  const saved = prefs.home_blocks;
  const shown0 = (saved ? [...saved, ...DEFAULT_HOME.filter((k) => !saved.includes(k) && !LEGACY_HOME.includes(k))] : DEFAULT_HOME).filter((k) => blocks.some((b) => b[0] === k));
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
                onClick={() => setBottom(on ? bottom.filter((x) => x !== n.to) : [...bottom, n.to])}><Icon name={NAV_ICON[n.to] ?? 'circle'} size={16} /> {n.short ?? n.label}</button>;
            })}</div>
            <div className="bottom-preview">
              <span><Icon name="home" /><small>Tổng quan</small></span>
              {bottom.map((t) => { const n = NAV.find((x) => x.to === t)!; return <span key={t}><Icon name={NAV_ICON[t] ?? 'circle'} /><small>{n.short ?? n.label}</small></span>; })}
              <span><Icon name="menu" /><small>Thêm</small></span>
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
