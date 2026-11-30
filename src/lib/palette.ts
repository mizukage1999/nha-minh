// Bảng màu giao diện — chọn theo từng thiết bị (lưu trên máy, không cần máy chủ).
export const PALETTES: { key: string; name: string; colors: string[] }[] = [
  { key: 'kem', name: 'Sage (mặc định)', colors: ['#FAF7F1', '#5F7F67', '#C47A4F', '#D8B878'] },
  { key: 'la', name: 'Caramel ấm', colors: ['#FBF6EE', '#B06A36', '#E9825A', '#3F8F4E'] },
  { key: 'dao', name: 'Đào', colors: ['#FFF6F1', '#C8643F', '#E0679A', '#3F8F4E'] },
  { key: 'tram', name: 'Nâu trầm', colors: ['#F6EFE4', '#8B5E3C', '#B58A63', '#4F7A4A'] },
];
const KEY = 'nm-palette';
export function getPalette(): string { try { return localStorage.getItem(KEY) || 'kem'; } catch { return 'kem'; } }
export function applyPalette(k = getPalette()) {
  if (k === 'kem') document.documentElement.removeAttribute('data-palette'); else document.documentElement.setAttribute('data-palette', k);
  const bg = PALETTES.find((p) => p.key === k)?.colors[0] ?? '#FAF7F1';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', bg);
}
export function setPalette(k: string) { try { localStorage.setItem(KEY, k); } catch { /* trình duyệt chặn lưu: chỉ áp cho lần này */ } applyPalette(k); }
