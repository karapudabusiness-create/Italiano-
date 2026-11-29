// Supabase Edge Function: wymowa włoska z cache w Storage (każde zdanie syntezujemy raz).
// - provider "google" (domyślny): Google Cloud TTS, sekret GOOGLE_TTS_API_KEY — słówka, zdania, dialogi
// - provider "eleven": ElevenLabs (model Flash, 0,5 kredytu/znak), sekret ELEVENLABS_API_KEY — rozmowy z AI
// Akcje pomocnicze dla ElevenLabs: "voices" (lista głosów), "usage" (zużycie limitu w miesiącu).
// Wyczerpany limit ElevenLabs → 429 { quota: true }, a aplikacja przechodzi na Google.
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

const GOOGLE_VOICE = Deno.env.get('TTS_VOICE') ?? 'it-IT-Neural2-A';
const ELEVEN_MODEL = Deno.env.get('ELEVENLABS_MODEL') ?? 'eleven_flash_v2_5';
const ELEVEN = 'https://api.elevenlabs.io/v1';

interface Body {
  text?: string;
  provider?: 'google' | 'eleven';
  voice?: string;
  action?: 'voices' | 'usage' | 'health';
  /** content = słówka, zdania, dialogi; chat = rozmowy z AI (mogą zużyć cały limit) */
  kind?: 'content' | 'chat';
  /** zwróć dźwięk od razu, bez zapisu w Storage (rozmowa na żywo — każde zdanie jest jednorazowe) */
  direct?: boolean;
}

/** Ile limitu może zużyć treść kursu — reszta zostaje na rozmowy z AI */
const CONTENT_SHARE = Number(Deno.env.get('ELEVENLABS_CONTENT_SHARE') ?? '0.9');

async function elevenVoices(key: string) {
  const r = await fetch(`${ELEVEN}/voices`, { headers: { 'xi-api-key': key } });
  if (!r.ok) throw new Error(`ElevenLabs: ${r.status}`);
  const d = await r.json();
  return ((d.voices ?? []) as { voice_id: string; name: string; labels?: Record<string, string> }[]).map((v) => ({
    id: v.voice_id,
    name: v.name,
    desc: [v.labels?.gender, v.labels?.accent, v.labels?.age, v.labels?.description].filter(Boolean).join(', '),
  }));
}

function isQuota(status: number, body: unknown) {
  const s = JSON.stringify(body ?? '').toLowerCase();
  return status === 429 || s.includes('quota') || s.includes('credits');
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  let body: Body = {};
  try {
    body = await req.json();
  } catch {
    /* puste */
  }
  // diagnostyka bez logowania: czy klucze działają (zwraca tylko kody statusu, bez danych konta)
  if (body.action === 'health') {
    const ek = Deno.env.get('ELEVENLABS_API_KEY');
    const gk = Deno.env.get('GOOGLE_TTS_API_KEY');
    const check = async (url: string, init?: RequestInit) => (await fetch(url, init).catch(() => null))?.status ?? 0;
    // próbna synteza ElevenLabs (2 znaki, najwyżej raz na 10 minut, żeby nie dało się tym zużywać limitu)
    let elevenTts: unknown = 'pominięto';
    if (ek) {
      const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
      const { data: last } = await admin.from('app_config').select('value').eq('key', 'tts_health_at').maybeSingle();
      if (!last || Date.now() - Number(last.value) > 10 * 60_000) {
        await admin.from('app_config').upsert({ key: 'tts_health_at', value: String(Date.now()) });
        try {
          const v = (await elevenVoices(ek))[0]?.id;
          const r = await fetch(`${ELEVEN}/text-to-speech/${v}?output_format=mp3_22050_32`, {
            method: 'POST',
            headers: { 'xi-api-key': ek, 'Content-Type': 'application/json' },
            body: JSON.stringify({ text: 'Sì', model_id: ELEVEN_MODEL, language_code: 'it' }),
          });
          const detail = r.ok ? null : await r.json().catch(() => null);
          elevenTts = { status: r.status, model: ELEVEN_MODEL, error: detail?.detail?.status ?? detail?.detail?.message ?? detail?.detail ?? null };
        } catch (e) {
          elevenTts = { error: String(e) };
        }
      } else elevenTts = 'pominięto (test był niedawno)';
    }
    return json(200, {
      eleven_voices: ek ? await check(`${ELEVEN}/voices`, { headers: { 'xi-api-key': ek } }) : 'brak klucza',
      eleven_usage: ek ? await check(`${ELEVEN}/user/subscription`, { headers: { 'xi-api-key': ek } }) : 'brak klucza',
      eleven_tts: elevenTts,
      google: gk ? await check(`https://texttospeech.googleapis.com/v1/voices?languageCode=it-IT&key=${gk}`) : 'brak klucza',
    });
  }

  const provider = body.provider === 'eleven' ? 'eleven' : 'google';
  const key = provider === 'eleven' ? Deno.env.get('ELEVENLABS_API_KEY') : Deno.env.get('GOOGLE_TTS_API_KEY');
  if (!key) return json(503, { error: provider === 'eleven' ? 'Brak sekretu ELEVENLABS_API_KEY.' : 'Brak sekretu GOOGLE_TTS_API_KEY.' });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  const { data: user } = await sb.auth.getUser();
  if (!user?.user) return json(401, { error: 'Zaloguj się.' });

  if (provider === 'eleven' && body.action === 'voices') {
    try {
      return json(200, { voices: await elevenVoices(key) });
    } catch (e) {
      return json(502, { error: String(e) });
    }
  }
  if (provider === 'eleven' && body.action === 'usage') {
    const r = await fetch(`${ELEVEN}/user/subscription`, { headers: { 'xi-api-key': key } });
    const d = await r.json();
    if (!r.ok) return json(502, { error: d?.detail?.message ?? 'Błąd ElevenLabs.' });
    return json(200, { used: d.character_count, limit: d.character_limit, resetAt: d.next_character_count_reset_unix, tier: d.tier });
  }

  const text = String(body.text ?? '').trim().slice(0, provider === 'eleven' ? 600 : 400);
  if (!text) return json(400, { error: 'Brak tekstu.' });

  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

  // głos: Google — stały; ElevenLabs — wybrany w aplikacji albo pierwszy dostępny z biblioteki konta
  let voice = GOOGLE_VOICE;
  if (provider === 'eleven') {
    voice = String(body.voice ?? '').replace(/[^A-Za-z0-9]/g, '');
    if (!voice) {
      try {
        voice = (await elevenVoices(key))[0]?.id ?? '';
      } catch {
        voice = '';
      }
      if (!voice) return json(502, { error: 'Brak dostępnych głosów ElevenLabs.' });
    }
  }

  const hash = encodeHex(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(provider === 'eleven' ? `eleven|${voice}|${ELEVEN_MODEL}|${text}` : `${GOOGLE_VOICE}|${text}`))),
  );
  // ścieżka dla Google jak dotąd, żeby istniejące nagrania nadal działały
  const path = provider === 'eleven' ? `eleven/${voice}/${hash}.mp3` : `${GOOGLE_VOICE}/${hash}.mp3`;
  const publicUrl = admin.storage.from('tts').getPublicUrl(path).data.publicUrl;

  if (!body.direct) {
    const head = await fetch(publicUrl, { method: 'HEAD' });
    if (head.ok) return json(200, { url: publicUrl, cached: true });
  }

  let audio: Uint8Array;
  if (provider === 'eleven') {
    // dzienny limit znaków ElevenLabs na użytkownika (z deklarowanego czasu nauki); po nim aplikacja gra głosem Google
    const { data: lim } = await sb.rpc('user_limits');
    if (lim && lim.tts_chars != null && lim.used_chars + text.length > lim.tts_chars)
      return json(429, { error: 'Na dziś wykorzystałeś limit naturalnego głosu. Do jutra wymowa idzie głosem Google.', quota: true, user: true });
    if (body.kind === 'content') {
      const sub = await fetch(`${ELEVEN}/user/subscription`, { headers: { 'xi-api-key': key } }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
      if (sub && sub.character_limit > 0 && sub.character_count / sub.character_limit >= CONTENT_SHARE)
        return json(429, { error: 'Rezerwa limitu ElevenLabs zostaje na rozmowy z AI.', quota: true, reserve: true });
    }
    const r = await fetch(`${ELEVEN}/text-to-speech/${voice}?output_format=mp3_44100_64`, {
      method: 'POST',
      headers: { 'xi-api-key': key, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify({ text, model_id: ELEVEN_MODEL, language_code: 'it', voice_settings: { stability: 0.5, similarity_boost: 0.75 } }),
    });
    if (!r.ok) {
      const err = await r.json().catch(() => ({}));
      if (isQuota(r.status, err)) return json(429, { error: 'Limit ElevenLabs na ten miesiąc wyczerpany.', quota: true });
      return json(502, { error: err?.detail?.message ?? `Błąd ElevenLabs (${r.status}).` });
    }
    audio = new Uint8Array(await r.arrayBuffer());
    await sb.rpc('bump_usage', { p_tokens: 0, p_chars: text.length }).then(() => undefined, () => undefined);
  } else {
    const res = await fetch(`https://texttospeech.googleapis.com/v1/text:synthesize?key=${key}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        input: { text },
        voice: { languageCode: 'it-IT', name: GOOGLE_VOICE },
        audioConfig: { audioEncoding: 'MP3', speakingRate: 0.95 },
      }),
    });
    const data = await res.json();
    if (!res.ok || !data.audioContent) return json(502, { error: data?.error?.message ?? 'Błąd syntezy mowy.' });
    audio = decodeBase64(data.audioContent);
  }

  if (body.direct) return new Response(new Blob([audio as BlobPart]), { headers: { ...CORS, 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store' } });

  const { error } = await admin.storage.from('tts').upload(path, audio, { contentType: 'audio/mpeg', upsert: true, cacheControl: '31536000' });
  if (error) return json(500, { error: error.message });
  return json(200, { url: publicUrl, cached: false });
});
