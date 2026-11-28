// Supabase Edge Function: naturalna wymowa włoska (Google Cloud Text-to-Speech) z cache w Storage.
// Każde zdanie syntezujemy raz; kolejne odtworzenia biorą plik z publicznego bucketu "tts".
// Wymaga sekretu GOOGLE_TTS_API_KEY. Bez niego zwraca 503, a aplikacja używa głosu przeglądarki.
import { createClient } from 'npm:@supabase/supabase-js@2';

const encodeHex = (b: Uint8Array) => [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
const decodeBase64 = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const VOICE = Deno.env.get('TTS_VOICE') ?? 'it-IT-Neural2-A';

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const key = Deno.env.get('GOOGLE_TTS_API_KEY');
  if (!key) return json(503, { error: 'Brak sekretu GOOGLE_TTS_API_KEY.' });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: user } = await sb.auth.getUser();
  if (!user?.user) return json(401, { error: 'Zaloguj się.' });

  let text = '';
  try {
    text = String((await req.json()).text ?? '').trim().slice(0, 400);
  } catch {
    /* puste */
  }
  if (!text) return json(400, { error: 'Brak tekstu.' });

  const hash = encodeHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(VOICE + '|' + text))));
  const path = `${VOICE}/${hash}.mp3`;
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const publicUrl = admin.storage.from('tts').getPublicUrl(path).data.publicUrl;

  const head = await fetch(publicUrl, { method: 'HEAD' });
  if (head.ok) return json(200, { url: publicUrl, cached: true });

  const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${key}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      input: { text },
      voice: { languageCode: 'it-IT', name: VOICE },
      audioConfig: { audioEncoding: 'MP3', speakingRate: 0.95 },
    }),
  });
  const data = await res.json();
  if (!res.ok || !data.audioContent) return json(502, { error: data?.error?.message ?? 'Błąd syntezy mowy.' });

  const { error } = await admin.storage.from('tts').upload(path, decodeBase64(data.audioContent), {
    contentType: 'audio/mpeg',
    upsert: true,
    cacheControl: '31536000',
  });
  if (error) return json(500, { error: error.message });
  return json(200, { url: publicUrl, cached: false });
});
