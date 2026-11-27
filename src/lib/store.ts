// Đọc/ghi localStorage & sessionStorage an toàn: một số trình duyệt (chế độ riêng tư, khung nhúng) chặn và ném lỗi.
type Kind = 'local' | 'session';
const get = (k: Kind) => { try { return k === 'local' ? window.localStorage : window.sessionStorage; } catch { return null; } };
export const store = {
  get(key: string, kind: Kind = 'local'): string | null { try { return get(kind)?.getItem(key) ?? null; } catch { return null; } },
  set(key: string, value: string, kind: Kind = 'local') { try { get(kind)?.setItem(key, value); } catch { /* bỏ qua */ } },
  remove(key: string, kind: Kind = 'local') { try { get(kind)?.removeItem(key); } catch { /* bỏ qua */ } },
};
