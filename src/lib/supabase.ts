import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** null, gdy aplikacja działa bez chmury (np. lokalnie przed konfiguracją) */
export const supabase: SupabaseClient | null =
  url && anon ? createClient(url, anon, {
        // PKCE: po logowaniu przez Google wraca ?code= w adresie (nie #hash, którego używamy do zakładek)
        auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: 'pkce' },
      }) : null;

export const cloudEnabled = !!supabase;
export const SUPABASE_URL = url ?? '';
export const SUPABASE_ANON = anon ?? '';
