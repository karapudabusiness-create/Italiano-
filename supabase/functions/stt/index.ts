// Supabase Edge Function: zamiana nagrania wypowiedzi ucznia na tekst (ElevenLabs Scribe).
// Powód: na iPhonie wbudowane rozpoznawanie mowy w Safari zawiesza się po odtworzeniu dźwięku,
// więc aplikacja nagrywa wypowiedź sama i wysyła ją tutaj. Nagrania nie zapisujemy — tylko przekazujemy dalej.
// Żądanie: POST z nagraniem w treści (audio/mp4, audio/webm…), nagłówek x-lang (domyślnie "it").
// Odpowiedź: { text }.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-lang',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

const MODELS = (Deno.env.get('STT_MODEL') ?? 'scribe_v2,scribe_v1').split(',').map((s) => s.trim()).filter(Boolean);
/** najwyżej ok. 40 s nagrania w skompresowanym formacie */
const MAX_BYTES = 2_500_000;
const DAILY_LIMIT = Number(Deno.env.get('AI_DAILY_LIMIT') ?? '400');

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const key = Deno.env.get('ELEVENLABS_API_KEY');
  if (!key) return json(503, { error: 'Brak sekretu ELEVENLABS_API_KEY.' });

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
  });
  // każde nagranie liczy się jak jedno zapytanie AI (ten sam dzienny limit); sprawdzenia równolegle z odczytem nagrania
  const [{ data: user }, { data: calls, error: usageErr }, body] = await Promise.all([sb.auth.getUser(), sb.rpc('bump_ai_usage'), req.arrayBuffer()]);
  if (!user?.user) return json(401, { error: 'Zaloguj się.' });
  if (!usageErr && typeof calls === 'number' && calls > DAILY_LIMIT) return json(429, { error: `Dzienny limit AI (${DAILY_LIMIT}) wyczerpany.`, limit: true });

  const audio = new Uint8Array(body);
  if (audio.length < 800) return json(200, { text: '' }); // cisza / pusty plik
  if (audio.length > MAX_BYTES) return json(413, { error: 'Nagranie jest za długie.' });
  const type = (req.headers.get('Content-Type') ?? 'audio/mp4').split(';')[0];
  const ext = type.includes('webm') ? 'webm' : type.includes('ogg') ? 'ogg' : type.includes('wav') ? 'wav' : 'm4a';
  const lang = (req.headers.get('x-lang') ?? 'it').replace(/[^a-z]/gi, '').slice(0, 3) || 'it';

  let last = '';
  for (const model of MODELS) {
    for (const withLang of [true, false]) {
      const form = new FormData();
      form.append('model_id', model);
      form.append('file', new Blob([audio], { type }), `mowa.${ext}`);
      if (withLang) form.append('language_code', lang);
      form.append('tag_audio_events', 'false');
      const r = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': key }, body: form });
      const d = await r.json().catch(() => ({}));
      if (r.ok) return json(200, { text: String(d.text ?? '').trim(), model });
      last = d?.detail?.message ?? (typeof d?.detail === 'string' ? d.detail : '') ?? '';
      if (r.status === 429 || r.status === 401) return json(r.status === 429 ? 429 : 502, { error: `ElevenLabs: ${last || r.status}` });
      // 400/422: nieznany model albo parametr języka — próbujemy dalej
      if (r.status !== 400 && r.status !== 422) return json(502, { error: `ElevenLabs (${r.status}): ${last}` });
    }
  }
  return json(502, { error: `Nie udało się zamienić mowy na tekst${last ? `: ${last}` : ''}.` });
});
