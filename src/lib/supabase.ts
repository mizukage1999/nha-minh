import { createClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const configError = !url || !anonKey
  ? 'Chưa cấu hình VITE_SUPABASE_URL và VITE_SUPABASE_ANON_KEY (xem docs/SETUP.md, bước 6).'
  : null;

export const supabase = createClient(url ?? 'http://localhost', anonKey ?? 'missing', {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
});

export const core = () => supabase.schema('core');
export const people = () => supabase.schema('people');
export const finance = () => supabase.schema('finance');
export const bills = () => supabase.schema('bills');
export const shopping = () => supabase.schema('shopping');
export const album = () => supabase.schema('album');
export const baby = () => supabase.schema('baby');
export const timeCapsule = () => supabase.schema('time_capsule');
export const health = () => supabase.schema('health');
export const calendar = () => supabase.schema('calendar');
export const home = () => supabase.schema('home');
export const documents = () => supabase.schema('documents');
export const familyVault = () => supabase.schema('family_vault');
export const tasks = () => supabase.schema('tasks');
export const notebook = () => supabase.schema('notebook');
export const inbox = () => supabase.schema('inbox');
export const ai = () => supabase.schema('ai');
