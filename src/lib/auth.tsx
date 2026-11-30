// Trạng thái đăng nhập + "tôi là ai" (vai trò, gia đình, mức xác thực).
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import type { Session } from '@supabase/supabase-js';
import { core, supabase } from './supabase';
import { unwrap } from './errors';
import { deviceLabel } from './security';
import type { Role, WhoAmI } from './types';

interface AuthState {
  loading: boolean;
  session: Session | null;
  me: WhoAmI | null;
  /** Quyền theo module của tôi: "album:view", "baby:create"... (chỉ để ẩn/hiện nút). */
  grants: Set<string>;
  /** Mức xác thực hiện tại và mức cần đạt (có yếu tố 2 lớp → cần aal2). */
  aal: { current: string | null; next: string | null };
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const Ctx = createContext<AuthState>(null as unknown as AuthState);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [me, setMe] = useState<WhoAmI | null>(null);
  const [grants, setGrants] = useState<Set<string>>(new Set());
  const [aal, setAal] = useState<{ current: string | null; next: string | null }>({ current: null, next: null });
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    const { data } = await supabase.auth.getSession();
    setSession(data.session);
    if (!data.session) { setMe(null); setAal({ current: null, next: null }); return; }
    const [{ data: lvl }, who] = await Promise.all([
      supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
      unwrap(core().rpc('whoami')),
    ]);
    setAal({ current: lvl?.currentLevel ?? null, next: lvl?.nextLevel ?? null });
    setMe(who as WhoAmI);
    const fam = (who as WhoAmI).membership?.status === 'active' ? (who as WhoAmI).membership!.family_id : null;
    if (fam) {
      const rows = await core().rpc('my_permissions', { p_family: fam }).then((r) => (r.data ?? []) as { module_key: string; action: string }[], () => []);
      setGrants(new Set(rows.map((r) => `${r.module_key}:${r.action}`)));
    } else setGrants(new Set());
  }, []);

  useEffect(() => {
    let alive = true;
    refresh().finally(() => alive && setLoading(false));
    const { data: sub } = supabase.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN') {
        // Ghi nhận đăng nhập + báo nếu là thiết bị lạ (không chặn giao diện nếu lỗi).
        core().rpc('register_login', { p_device_label: deviceLabel() }).then(() => {}, () => {});
      }
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'MFA_CHALLENGE_VERIFIED' || event === 'USER_UPDATED') {
        setTimeout(() => { void refresh(); }, 0);   // tránh gọi API ngay trong callback của supabase-js
      }
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [refresh]);

  const signOut = useCallback(async () => {
    const fam = me?.membership?.family_id ?? null;
    await core().rpc('log_client_event', { p_family: fam, p_action: 'logout' }).then(() => {}, () => {});
    await supabase.auth.signOut({ scope: 'local' });
    setMe(null); setSession(null);
  }, [me]);

  return <Ctx.Provider value={{ loading, session, me, grants, aal, refresh, signOut }}>{children}</Ctx.Provider>;
}

export const useAuth = () => useContext(Ctx);

/** Tiện ích quyền cho giao diện. Đây CHỈ để ẩn/hiện nút — quyền thật do database kiểm tra. */
export function usePerms() {
  const { me, grants } = useAuth();
  const role: Role | null = me?.membership?.status === 'active' ? me.membership.role : null;
  const aal2 = me?.aal === 'aal2';
  return {
    role, aal2,
    familyId: me?.membership?.family_id ?? '',
    userId: me?.user_id ?? '',
    isOwner: role === 'owner' && aal2,
    isAdmin: (role === 'owner' || role === 'admin') && aal2,
    canCreate: role !== null && ['owner', 'admin', 'backup_admin', 'adult'].includes(role),
    /** Tài chính: có ít nhất mức "Xem tổng quan". Chi tiết từng mức: can('finance', 'view' | 'create' | 'edit'). */
    canFinance: grants.has('finance:summary'),
    canShopping: grants.has('shopping:view'),
    isChild: role === 'child',
    isAdult: role !== null && ['owner', 'admin', 'backup_admin', 'adult'].includes(role),
    /** Có quyền `action` trên `module` không (theo vai trò + module đã bật). */
    can: (module: string, action = 'view') => grants.has(`${module}:${action}`),
    canEmergency: (role === 'owner' || role === 'admin' || role === 'backup_admin') && aal2,
  };
}
