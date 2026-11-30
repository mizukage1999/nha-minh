// Tùy chỉnh giao diện của từng người (trang chính, thanh dưới điện thoại, màu) — lưu theo tài khoản,
// đổi trên điện thoại thì máy tính cũng thấy. Không lưu được (mất mạng, khung nhúng) thì giữ trên máy.
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { useAuth } from './auth';
import { applyPalette, getPalette } from './palette';
import { store } from './store';
import { core } from './supabase';

export interface UiPrefs { home_blocks: string[] | null; bottom_nav: string[] | null; palette: string | null }
const EMPTY: UiPrefs = { home_blocks: null, bottom_nav: null, palette: null };
const Ctx = createContext<{ prefs: UiPrefs; save: (p: Partial<UiPrefs>) => Promise<void> }>({ prefs: EMPTY, save: async () => {} });
const LOCAL = 'nm-ui-prefs';

export function UiPrefsProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth();
  const [prefs, setPrefs] = useState<UiPrefs>(() => { try { return { ...EMPTY, ...JSON.parse(store.get(LOCAL) ?? '{}') }; } catch { return EMPTY; } });
  useEffect(() => {
    if (!session) return;
    let alive = true;
    void core().from('user_settings').select('home_blocks, bottom_nav, palette').maybeSingle().then(({ data }) => {
      if (!alive || !data) return;
      const p = { ...EMPTY, ...(data as UiPrefs) };
      setPrefs(p); store.set(LOCAL, JSON.stringify(p));
      if (p.palette && p.palette !== getPalette()) { store.set('nm-palette', p.palette); applyPalette(p.palette); }
    }, () => {});
    return () => { alive = false; };
  }, [session]);
  const save = useCallback(async (patch: Partial<UiPrefs>) => {
    const next = { ...prefs, ...patch };
    setPrefs(next); store.set(LOCAL, JSON.stringify(next));
    if (!session) return;
    const { error } = await core().from('user_settings').upsert({ user_id: session.user.id, ...next, updated_at: new Date().toISOString() });
    if (error) throw new Error('Chưa lưu được lên tài khoản (đã giữ trên máy này): ' + error.message);
  }, [prefs, session]);
  return <Ctx.Provider value={{ prefs, save }}>{children}</Ctx.Provider>;
}
export const useUiPrefs = () => useContext(Ctx);
