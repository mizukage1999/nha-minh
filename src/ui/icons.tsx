// Bộ icon nét mảnh đồng bộ (24×24, nét 1.75, đầu tròn) — dùng cho menu và Dashboard.
import type { CSSProperties } from 'react';

const P: Record<string, string> = {
  home: 'M3 10.5 12 3l9 7.5M5.5 9v11h13V9M10 20v-6h4v6',
  inbox: 'M3 13h5l1.5 3h5L16 13h5M5 5h14l2 8v6H3v-6z',
  calendar: 'M4 6h16v15H4zM4 10h16M8 3v4M16 3v4',
  check: 'M4 12.5 9 17.5 20 6.5',
  checkCircle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM8 12.5l2.7 2.7L16.5 9.5',
  circle: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
  bell: 'M6 16V11a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20.5a2 2 0 0 0 4 0',
  sparkle: 'M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8zM19 16l.8 2.2 2.2.8-2.2.8L19 22l-.8-2.2L16 19l2.2-.8z',
  wallet: 'M3 7.5A2.5 2.5 0 0 1 5.5 5H19v4M3 7.5V18a2 2 0 0 0 2 2h15V9H5.5A2.5 2.5 0 0 1 3 7.5zM16.5 14.5h.01',
  receipt: 'M6 3h12v18l-2-1.5-2 1.5-2-1.5-2 1.5-2-1.5L6 21zM9 8h6M9 12h6M9 16h3',
  cart: 'M3 4h2.5l2.2 11h10.6L20.5 7H7M9.5 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM17 20a1 1 0 1 0 0-2 1 1 0 0 0 0 2z',
  idCard: 'M3 6h18v12H3zM7 10.5a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 0 0-3.6 0M6 15.5c.6-1.6 1.6-2.3 2.8-2.3s2.2.7 2.8 2.3M14 10h4M14 13.5h3',
  users: 'M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2.5 20c.8-3.6 3.3-5.5 6.5-5.5s5.7 1.9 6.5 5.5M16 4.5a3.3 3.3 0 0 1 0 6.3M18 14.8c1.9.7 3 2.4 3.5 5.2',
  tree: 'M12 21v-5M12 16l-4-3M12 16l4-3M8 13a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM16 13a3 3 0 1 1 0-6 3 3 0 0 1 0 6zM12 9a3 3 0 1 1 0-6 3 3 0 0 1 0 6z',
  heart: 'M12 20s-7.5-4.4-7.5-10A4.3 4.3 0 0 1 12 7.2 4.3 4.3 0 0 1 19.5 10c0 5.6-7.5 10-7.5 10zM8 12h2l1-2 2 4 1-2h2',
  file: 'M6 3h8l4 4v14H6zM14 3v4h4M9 12h6M9 16h6',
  lock: 'M5 11h14v10H5zM8 11V8a4 4 0 0 1 8 0v3M12 15v2',
  sofa: 'M4 11V8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v3M3 12a2 2 0 0 1 4 0v2h10v-2a2 2 0 0 1 4 0v6H3zM5 18v2M19 18v2',
  bowl: 'M3 11h18a9 9 0 0 1-18 0zM8 8c0-1.5 1-1.5 1-3M12 8c0-1.5 1-1.5 1-3M16 8c0-1.5 1-1.5 1-3M8 20h8',
  image: 'M3 5h18v14H3zM3 16l5-5 4 4 3-3 6 6M15.5 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z',
  baby: 'M12 20a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM12 6c0-1.7 1-3 2.5-3M9.5 12h.01M14.5 12h.01M10 15.5c1.2.8 2.8.8 4 0',
  hourglass: 'M6 3h12M6 21h12M7 3c0 5 5 5.5 5 9s-5 4-5 9M17 3c0 5-5 5.5-5 9s5 4 5 9',
  key: 'M14.5 9.5a4.5 4.5 0 1 1-1.3-3.2 4.5 4.5 0 0 1 1.3 3.2zM13 13l8 8M17 17l2-2M19 19l1.5-1.5',
  grid: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 14h10l1-14M9 7V4h6v3',
  scroll: 'M7 4h11a2 2 0 0 1 2 2v1h-4M7 4a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7M7 4a2 2 0 0 1 2 2v12M12 9h4M12 13h4',
  save: 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6',
  pulse: 'M3 12h4l2.5-6 4 12 2.5-6H21',
  shield: 'M12 3l8 3v6c0 4.5-3.3 7.8-8 9-4.7-1.2-8-4.5-8-9V6z M9 12l2 2 4-4',
  settings: 'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  menu: 'M4 7h16M4 12h16M4 17h16',
  syringe: 'M15 3l6 6M18 6l-9.5 9.5M13 6l5 5M11 8l-6 6v2.5L3 18.5l2.5 2.5 2-2H10l6-6M7 14l1.5 1.5M9.5 11.5 11 13',
  cake: 'M4 21h16M5 21v-7h14v7M5 16.5c1.5 1 3 1 4.5 0s3-1 4.5 0 3 1 4.5 0M12 14v-4M12 7.5c.8 0 1.3-.6 1.3-1.3S12 4 12 4s-1.3 1.5-1.3 2.2.5 1.3 1.3 1.3z',
  candle: 'M10 21h4V11h-4zM12 11V9M12 6.8c.8 0 1.3-.6 1.3-1.3S12 3 12 3s-1.3 1.8-1.3 2.5.5 1.3 1.3 1.3zM7 21h10',
  plus: 'M12 5v14M5 12h14',
  chevron: 'M9 6l6 6-6 6',
  logout: 'M15 4h4v16h-4M10 8l-4 4 4 4M6 12h10',
  pen: 'M4 20h4L19 9l-4-4L4 16zM13.5 6.5l4 4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  sun: 'M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10zM12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
  mail: 'M3 6h18v12H3zM3 7l9 6 9-6',
};
export type IconName = keyof typeof P;

export function Icon({ name, size = 20, style, className }: { name: IconName | string; size?: number; style?: CSSProperties; className?: string }) {
  const d = P[name] ?? P.circle;
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round"
      aria-hidden className={`icon ${className ?? ''}`} style={style}>
      {d.split('M').filter(Boolean).map((seg, i) => <path key={i} d={'M' + seg} />)}
    </svg>
  );
}

/** Icon cho từng đường dẫn menu. */
export const NAV_ICON: Record<string, IconName> = {
  '/': 'home', '/hop-thu': 'inbox', '/lich': 'calendar', '/cong-viec': 'checkCircle', '/thong-bao': 'bell', '/tro-ly': 'sparkle',
  '/tai-chinh': 'wallet', '/hoa-don': 'receipt', '/mua-sam': 'cart', '/the-thong-tin': 'idCard', '/thanh-vien': 'users', '/cay-gia-dinh': 'tree',
  '/suc-khoe': 'heart', '/giay-to': 'file', '/kho-bao-mat': 'lock', '/nha-cua': 'sofa', '/so-tay': 'bowl', '/album': 'image',
  '/hanh-trinh-cua-be': 'baby', '/hop-thoi-gian': 'hourglass', '/tai-khoan-gia-dinh': 'key', '/phan-quyen': 'grid', '/thung-rac': 'trash',
  '/nhat-ky': 'scroll', '/sao-luu': 'save', '/tinh-trang': 'pulse', '/bao-mat': 'shield', '/cai-dat': 'settings', '/tim-kiem': 'search', '/menu': 'menu',
};
