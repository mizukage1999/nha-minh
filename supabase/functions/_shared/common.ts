// Dùng chung cho các Edge Function của NHÀ MÌNH (Deno, chạy trên Supabase).
import { createClient, type SupabaseClient } from 'jsr:@supabase/supabase-js@2';

const ALLOWED_ORIGIN = Deno.env.get('APP_ORIGIN') ?? '*';

export const cors = {
  'Access-Control-Allow-Origin': ALLOWED_ORIGIN,
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
}

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

/** Client chạy với quyền của người gọi (RLS áp dụng). */
export function userClient(req: Request): SupabaseClient {
  const auth = req.headers.get('Authorization');
  if (!auth) throw new HttpError(401, 'Chưa đăng nhập');
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

/** Client quyền máy chủ — chỉ dùng sau khi đã kiểm tra quyền người gọi. */
export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export interface WhoAmI {
  signed_in: boolean; user_id: string; email: string; aal: 'aal1' | 'aal2'; has_mfa: boolean;
  membership: null | { id: string; family_id: string; role: string; status: string; display_name: string };
}

export async function whoami(client: SupabaseClient): Promise<WhoAmI> {
  const { data, error } = await client.schema('core').rpc('whoami');
  if (error) throw new HttpError(401, 'Phiên đăng nhập không hợp lệ');
  const me = data as WhoAmI;
  if (!me.signed_in) throw new HttpError(401, 'Chưa đăng nhập');
  return me;
}

export function handle(fn: (req: Request) => Promise<Response>) {
  return async (req: Request): Promise<Response> => {
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
    if (req.method !== 'POST') return json({ error: 'Chỉ nhận POST' }, 405);
    try {
      return await fn(req);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      console.error(e);
      return json({ error: 'Lỗi máy chủ, vui lòng thử lại' }, 500);
    }
  };
}

/** Tìm tài khoản theo email (gia đình ít người nên duyệt danh sách là đủ). */
export async function findUserByEmail(admin: SupabaseClient, email: string) {
  for (let page = 1; page <= 20; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const u = data.users.find((x) => x.email?.toLowerCase() === email.toLowerCase());
    if (u) return u;
    if (data.users.length < 200) return null;
  }
  return null;
}

export async function removeAllFactors(admin: SupabaseClient, userId: string): Promise<number> {
  const { data, error } = await admin.auth.admin.mfa.listFactors({ userId });
  if (error) throw error;
  for (const f of data.factors) {
    const { error: e2 } = await admin.auth.admin.mfa.deleteFactor({ userId, id: f.id });
    if (e2) throw e2;
  }
  return data.factors.length;
}
