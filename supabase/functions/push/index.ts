// Supabase Edge Function: przypomnienia web push.
// Akcje: "key" (publiczny klucz VAPID), "test" (powiadomienie testowe dla zalogowanego),
// "tick" (wywołanie z harmonogramu pg_cron co 15 min — poranne i wieczorne przypomnienia).
// Klucze VAPID generują się same przy pierwszym użyciu i są trzymane w tabeli app_config.
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';
import webpush from 'npm:web-push@3.6.7';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-cron-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const APP_URL = Deno.env.get('APP_URL') ?? 'https://parliamo-three.vercel.app/';

async function config(admin: SupabaseClient, key: string) {
  const { data } = await admin.from('app_config').select('value').eq('key', key).maybeSingle();
  return data?.value as string | undefined;
}

async function vapid(admin: SupabaseClient) {
  let pub = await config(admin, 'vapid_public');
  let priv = await config(admin, 'vapid_private');
  if (!pub || !priv) {
    const keys = webpush.generateVAPIDKeys();
    // ignoreDuplicates: przy wyścigu dwóch wywołań wygrywa pierwsze, potem czytamy ponownie
    await admin.from('app_config').upsert(
      [
        { key: 'vapid_public', value: keys.publicKey },
        { key: 'vapid_private', value: keys.privateKey },
      ],
      { onConflict: 'key', ignoreDuplicates: true },
    );
    pub = await config(admin, 'vapid_public');
    priv = await config(admin, 'vapid_private');
  }
  webpush.setVapidDetails('mailto:italiano-app@users.noreply.github.com', pub!, priv!);
  return pub!;
}

interface Sub {
  endpoint: string;
  user_id: string;
  subscription: webpush.PushSubscription;
  tz: string;
  morning_hour: number;
  evening_hour: number;
  last_morning: string | null;
  last_evening: string | null;
}

async function send(admin: SupabaseClient, sub: Sub, title: string, body: string) {
  try {
    await webpush.sendNotification(sub.subscription, JSON.stringify({ title, body, url: APP_URL }), { TTL: 3600 });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await admin.from('push_subs').delete().eq('endpoint', sub.endpoint);
    return false;
  }
}

function localParts(tz: string, now = new Date()) {
  const f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' });
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour) };
}

interface ProgressDoc {
  cards?: Record<string, { due: number; reps: number }>;
  settings?: { goalMin?: number };
}
interface DayDoc {
  sec?: Record<string, number>;
}

async function tick(admin: SupabaseClient) {
  await vapid(admin);
  const { data: subs } = await admin.from('push_subs').select('*');
  let sent = 0;
  const now = Date.now();
  for (const sub of (subs ?? []) as Sub[]) {
    const { date, hour } = localParts(sub.tz);
    const morning = hour === sub.morning_hour && sub.last_morning !== date;
    const evening = hour === sub.evening_hour && sub.last_evening !== date;
    if (!morning && !evening) continue;
    const { data: prog } = await admin.from('progress').select('data').eq('user_id', sub.user_id).maybeSingle();
    const doc = (prog?.data ?? {}) as ProgressDoc;
    if (morning) {
      const due = Object.values(doc.cards ?? {}).filter((c) => c.reps > 0 && c.due <= now).length;
      const body = due > 0 ? `${due} kart czeka na powtórkę. 10 minut przy kawie i gotowe.` : 'Dziś nowa lekcja czeka. Zaczniesz od 10 minut?';
      if (await send(admin, sub, 'Buongiorno! ☕', body)) sent++;
      await admin.from('push_subs').update({ last_morning: date }).eq('endpoint', sub.endpoint);
    }
    if (evening) {
      const { data: day } = await admin.from('day_logs').select('data').eq('user_id', sub.user_id).eq('day', date).maybeSingle();
      const sec = Object.values(((day?.data ?? {}) as DayDoc).sec ?? {}).reduce((a, b) => a + (b || 0), 0);
      const goal = doc.settings?.goalMin ?? 60;
      const left = Math.max(0, goal - Math.floor(sec / 60));
      if (left > 0) {
        const body = left >= goal ? 'Dziś jeszcze bez nauki. Zrób choć szybkie 5 minut, żeby utrzymać serię.' : `Brakuje ${left} min do dzisiejszego celu. Dasz radę!`;
        if (await send(admin, sub, 'Buonasera! 🇮🇹', body)) sent++;
      }
      await admin.from('push_subs').update({ last_evening: date }).eq('endpoint', sub.endpoint);
    }
  }
  return sent;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  let body: { action?: string } = {};
  try {
    body = await req.json();
  } catch {
    /* puste body */
  }

  if (body.action === 'key') return json(200, { key: await vapid(admin) });

  if (body.action === 'tick') {
    const secret = await config(admin, 'cron_secret');
    if (!secret || req.headers.get('x-cron-secret') !== secret) return json(401, { error: 'unauthorized' });
    return json(200, { sent: await tick(admin) });
  }

  if (body.action === 'test') {
    const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
    });
    const { data: user } = await sb.auth.getUser();
    if (!user?.user) return json(401, { error: 'Zaloguj się.' });
    await vapid(admin);
    const { data: subs } = await admin.from('push_subs').select('*').eq('user_id', user.user.id);
    let ok = 0;
    for (const s of (subs ?? []) as Sub[]) if (await send(admin, s, 'Ciao Antoni! 👋', 'Przypomnienia działają. Do zobaczenia jutro rano!')) ok++;
    return json(200, { sent: ok, devices: subs?.length ?? 0 });
  }

  return json(400, { error: 'Nieznana akcja.' });
});
