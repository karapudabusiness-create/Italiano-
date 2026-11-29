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

const APP_URL = Deno.env.get('APP_URL') ?? 'https://parliamo1.vercel.app/';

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
  slots: DaySlots | null;
}

/** Plan przypomnień na dany dzień: minuty od północy (czas lokalny) i które już poszły */
interface DaySlots {
  date: string;
  at: number[];
  sent: boolean[];
}

/** Okna dnia (minuty od północy): rano, w ciągu dnia, popołudnie, wieczór */
const WINDOWS: [number, number][] = [
  [7 * 60 + 30, 9 * 60 + 30],
  [11 * 60 + 30, 13 * 60 + 30],
  [15 * 60 + 30, 17 * 60 + 30],
  [19 * 60 + 30, 21 * 60],
];
/** losowa pora w każdym oknie, co 5 minut */
const planDay = (date: string): DaySlots => ({
  date,
  at: WINDOWS.map(([a, b]) => a + Math.floor(Math.random() * ((b - a) / 5 + 1)) * 5),
  sent: WINDOWS.map(() => false),
});
const pick = <T,>(xs: T[]) => xs[Math.floor(Math.random() * xs.length)];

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
  const m = new Intl.DateTimeFormat('en-CA', { timeZone: tz, minute: '2-digit' }).format(now);
  return { date: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), minutes: Number(p.hour) * 60 + Number(m) };
}

interface ProgressDoc {
  cards?: Record<string, { due: number; reps: number }>;
  settings?: { goalMin?: number };
}
interface DayDoc {
  sec?: Record<string, number>;
}

/** Treść przypomnienia dla danej pory dnia, z postępów ucznia */
function message(slot: number, due: number, doneMin: number, goal: number): { title: string; body: string } | null {
  const left = Math.max(0, goal - doneMin);
  // cel na dziś zrobiony: bez dalszego przypominania
  if (left === 0 && slot > 0) return null;
  if (slot === 0)
    return {
      title: pick(['Buongiorno!', 'Buongiorno! ☕', 'Ciao!']),
      body: due > 0 ? `${due} kart czeka na powtórkę. 10 minut przy kawie i gotowe.` : pick(['Dziś nowa lekcja czeka. Zaczniesz od 10 minut?', 'Dobry dzień na kilka nowych włoskich słów.']),
    };
  if (slot === 1)
    return {
      title: pick(['Pausa italiana', 'Un momento?', 'Ciao!']),
      body: pick([
        due > 0 ? `Krótka przerwa? ${Math.min(due, 15)} szybkich powtórek zajmie 5 minut.` : 'Krótka przerwa? 5 minut włoskiego w sam raz.',
        'Masz chwilę? Jedna szybka sesja i słowa zostaną w głowie na dłużej.',
      ]),
    };
  if (slot === 2)
    return {
      title: pick(['Andiamo!', 'Forza!', 'Come va?']),
      body: doneMin > 0 ? `Masz już ${doneMin} z ${goal} min. Jeszcze ${left} i dzienny cel zrobiony.` : pick(['Porozmawiaj chwilę z AI po włosku: jedna scenka i gotowe.', 'Dziś jeszcze bez włoskiego. 10 minut wystarczy, żeby ruszyć.']),
    };
  return {
    title: pick(['Buonasera!', 'Buonasera! 🇮🇹', 'Ultima chiamata']),
    body: left >= goal ? 'Dziś jeszcze bez nauki. Zrób choć szybkie 5 minut, żeby utrzymać serię.' : `Brakuje ${left} min do dzisiejszego celu. Dasz radę!`,
  };
}

/** Co 15 minut: każdy dostaje 4 przypomnienia dziennie, w losowych porach z czterech okien dnia */
async function tick(admin: SupabaseClient) {
  await vapid(admin);
  const { data: subs } = await admin.from('push_subs').select('*');
  let sent = 0;
  const now = Date.now();
  for (const sub of (subs ?? []) as Sub[]) {
    const { date, minutes } = localParts(sub.tz);
    let plan = sub.slots?.date === date ? sub.slots : planDay(date);
    // pora minęła (najwyżej 45 min temu, żeby nie wysyłać zaległych po przerwie w działaniu)
    const dueSlot = plan.at.findIndex((t, k) => !plan.sent[k] && minutes >= t && minutes - t < 45);
    // pory, które minęły dawno, oznaczamy jako pominięte
    const sentFix = plan.sent.map((v, k) => v || minutes - plan.at[k] >= 45);
    plan = { ...plan, sent: sentFix };
    if (dueSlot >= 0) {
      plan.sent[dueSlot] = true;
      const { data: prog } = await admin.from('progress').select('data').eq('user_id', sub.user_id).maybeSingle();
      const doc = (prog?.data ?? {}) as ProgressDoc;
      const due = Object.values(doc.cards ?? {}).filter((c) => c.reps > 0 && c.due <= now).length;
      const { data: day } = await admin.from('day_logs').select('data').eq('user_id', sub.user_id).eq('day', date).maybeSingle();
      const sec = Object.values(((day?.data ?? {}) as DayDoc).sec ?? {}).reduce((a, b) => a + (b || 0), 0);
      const msg = message(dueSlot, due, Math.floor(sec / 60), doc.settings?.goalMin ?? 30);
      if (msg && (await send(admin, sub, msg.title, msg.body))) sent++;
    }
    if (JSON.stringify(plan) !== JSON.stringify(sub.slots)) await admin.from('push_subs').update({ slots: plan }).eq('endpoint', sub.endpoint);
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
