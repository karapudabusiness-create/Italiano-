// Supabase Edge Function: usunięcie własnego konta (RODO — prawo do usunięcia danych).
// Zalogowany użytkownik może usunąć wyłącznie swoje konto. Tabele z danymi (progress, day_logs, ai_usage,
// push_subs) mają klucz obcy "on delete cascade", więc znikają razem z kontem.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: user } = await sb.auth.getUser();
  if (!user?.user) return json(401, { error: 'Zaloguj się.' });

  let body: { action?: string; confirm?: string } = {};
  try {
    body = await req.json();
  } catch {
    /* puste */
  }
  if (body.action !== 'delete' || body.confirm !== 'USUŃ') return json(400, { error: 'Brak potwierdzenia usunięcia konta.' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  // dla pewności czyścimy też dane jawnie (gdyby któraś tabela nie miała kaskady)
  const uid = user.user.id;
  for (const table of ['push_subs', 'ai_usage', 'day_logs', 'progress']) await admin.from(table).delete().eq('user_id', uid);
  const { error } = await admin.auth.admin.deleteUser(uid);
  if (error) return json(500, { error: `Nie udało się usunąć konta: ${error.message}` });
  return json(200, { ok: true });
});
