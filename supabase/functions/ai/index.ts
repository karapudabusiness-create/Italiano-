// Supabase Edge Function: pośrednik do API Claude.
// Klucz ANTHROPIC_API_KEY jest sekretem projektu Supabase i nigdy nie trafia do przeglądarki.
// Wymaga zalogowanego użytkownika (JWT) i pilnuje dziennego limitu wywołań.
import { createClient } from 'npm:@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const MODELS: Record<string, string> = {
  quick: Deno.env.get('AI_MODEL_QUICK') ?? 'claude-haiku-5-5',
  default: Deno.env.get('AI_MODEL_DEFAULT') ?? 'claude-sonnet-5-5',
};
const DAILY_LIMIT = Number(Deno.env.get('AI_DAILY_LIMIT') ?? '400');

interface Body {
  system?: string;
  messages: { role: 'user' | 'assistant'; content: string }[];
  tier?: 'quick' | 'default';
  maxTokens?: number;
  /** strumień: zwraca sam tekst kawałek po kawałku (rozmowa na żywo) */
  stream?: boolean;
  /** bez rozumowania modelu od pierwszej próby: szybciej i bez ryzyka pustej odpowiedzi przy długim wyniku */
  fast?: boolean;
}

interface ApiResult {
  ok: boolean;
  status: number;
  text: string;
  stopReason?: string;
  blocks: string[];
  error?: string;
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

/** Jedno zapytanie (bez strumienia). noThinking: jawnie wyłącza rozumowanie modelu, żeby limit tokenów szedł na odpowiedź. */
/** zużyte tokeny JEDNEGO żądania (łącznie z ponowieniami), doliczane do limitu użytkownika.
 *  Osobny licznik na każde żądanie: wspólny licznik w module liczył podwójnie zapytania obsługiwane równocześnie. */
type Meter = { tokens: number };

async function callApi(meter: Meter, key: string, payload: Record<string, unknown>, noThinking: boolean): Promise<ApiResult> {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify(noThinking ? { ...payload, thinking: { type: 'disabled' } } : payload),
  });
  const data = await res.json().catch(() => ({}));
  meter.tokens += (data?.usage?.input_tokens ?? 0) + (data?.usage?.output_tokens ?? 0);
  const content = (data.content ?? []) as { type: string; text?: string }[];
  return {
    ok: res.ok,
    status: res.status,
    text: content.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''),
    stopReason: data.stop_reason,
    blocks: content.map((b) => b.type),
    error: data?.error?.message,
  };
}

/**
 * Odpowiedź z zabezpieczeniem przed pustym wynikiem: jeśli model zużył limit tokenów zanim napisał tekst
 * (np. na wewnętrzne rozumowanie), ponawiamy z większym limitem i wyłączonym rozumowaniem.
 */
async function complete(meter: Meter, key: string, payload: Record<string, unknown>, fast = false): Promise<ApiResult> {
  if (fast) {
    const f = await callApi(meter, key, payload, true);
    // model może nie przyjmować parametru thinking — wtedy zwykła ścieżka
    if (f.ok && f.stopReason === 'max_tokens') {
      const more = await callApi(meter, key, { ...payload, max_tokens: Math.min(Number(payload.max_tokens) * 3, 8000) }, true);
      return more.ok ? more : f;
    }
    if (f.ok || f.status !== 400) return f;
  }
  let r = await callApi(meter, key, payload, false);
  // pusta albo ucięta w połowie (limit tokenów) odpowiedź: ponawiamy z większym limitem i bez rozumowania
  if (!r.ok || (r.text.trim() && r.stopReason !== 'max_tokens')) return r;
  const bigger = { ...payload, max_tokens: Math.min(Number(payload.max_tokens) * 4, 8000) };
  r = await callApi(meter, key, bigger, true);
  // model może nie przyjmować parametru thinking — wtedy sam większy limit
  if (!r.ok && r.status === 400) r = await callApi(meter, key, bigger, false);
  return r;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return json(500, { error: 'Brak sekretu ANTHROPIC_API_KEY w Supabase.' });

  const auth = req.headers.get('Authorization') ?? '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  // logowanie i oba limity sprawdzamy równolegle (wcześniej trzy zapytania po kolei opóźniały każdą odpowiedź)
  const [{ data: user }, { data: calls, error: usageErr }, { data: lim }] = await Promise.all([
    sb.auth.getUser(),
    sb.rpc('bump_ai_usage'),
    sb.rpc('user_limits'), // limit tokenów na dziś, wyliczony z deklarowanego czasu nauki
  ]);
  if (!user?.user) return json(401, { error: 'Zaloguj się, żeby korzystać z AI.' });
  if (!usageErr && typeof calls === 'number' && calls > DAILY_LIMIT)
    return json(429, { error: `Dzienny limit AI (${DAILY_LIMIT}) wyczerpany.`, limit: true });
  if (lim && lim.ai_tokens != null && lim.used_tokens >= lim.ai_tokens)
    return json(429, { error: 'Na dziś wykorzystałeś limit AI dopasowany do Twojego planu nauki. Wróci jutro, a powtórki i lekcje działają dalej.', limit: true });
  const meter: Meter = { tokens: 0 };
  // doliczenie zużycia po odpowiedzi; błąd zapisu nie psuje odpowiedzi
  const charge = () => {
    const t = meter.tokens;
    meter.tokens = 0; // rozliczone dokładnie raz
    return t > 0 ? sb.rpc('bump_usage', { p_tokens: t, p_chars: 0 }).then(() => undefined, () => undefined) : Promise.resolve();
  };

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'Niepoprawne żądanie.' });
  }
  if (!Array.isArray(body.messages) || !body.messages.length) return json(400, { error: 'Brak wiadomości.' });

  const model = MODELS[body.tier ?? 'default'] ?? MODELS.default;
  const payload: Record<string, unknown> = {
    model,
    max_tokens: Math.min(body.maxTokens ?? 1200, 8000),
    system: body.system,
    messages: body.messages.slice(-30).map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) })),
  };

  if (body.stream) {
    // rozmowa na żywo: bez rozumowania modelu, żeby pierwsze słowa przyszły od razu
    const send = (noThinking: boolean) =>
      fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        headers: { 'x-api-key': key, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
        body: JSON.stringify(noThinking ? { ...payload, stream: true, thinking: { type: 'disabled' } } : { ...payload, stream: true }),
      });
    let res = await send(body.fast === true);
    if (res.status === 400 && body.fast === true) res = await send(false); // model bez parametru thinking
    if (!res.ok || !res.body) {
      const err = await res.json().catch(() => ({}));
      return json(res.status || 502, { error: err?.error?.message ?? 'Błąd API Claude.' });
    }
    // zamieniamy zdarzenia SSE z API na czysty tekst — klient czyta go strumieniowo
    const reader = res.body.getReader();
    const dec = new TextDecoder();
    const enc = new TextEncoder();
    const out = new ReadableStream({
      async start(controller) {
        let buf = '';
        let gotText = false;
        try {
          for (;;) {
            const { done, value } = await reader.read();
            if (done) break;
            buf += dec.decode(value, { stream: true });
            let i;
            while ((i = buf.indexOf('\n')) >= 0) {
              const line = buf.slice(0, i).trim();
              buf = buf.slice(i + 1);
              if (!line.startsWith('data:')) continue;
              try {
                const ev = JSON.parse(line.slice(5));
                if (ev.type === 'message_start') meter.tokens += ev.message?.usage?.input_tokens ?? 0;
                if (ev.type === 'message_delta') meter.tokens += ev.usage?.output_tokens ?? 0;
                if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta' && ev.delta.text) {
                  gotText = true;
                  controller.enqueue(enc.encode(ev.delta.text));
                }
              } catch {
                /* niepełna linia — pomijamy */
              }
            }
          }
          // strumień bez tekstu (np. limit zużyty na rozumowanie) — dopytujemy zwykłym zapytaniem
          if (!gotText) {
            const r = await complete(meter, key, payload);
            if (r.text.trim()) controller.enqueue(enc.encode(r.text));
          }
        } finally {
          controller.close();
          await charge();
        }
      },
    });
    return new Response(out, { headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' } });
  }

  const r = await complete(meter, key, payload, body.fast === true);
  await charge();
  if (!r.ok) return json(r.status, { error: r.error ?? 'Błąd API Claude.' });
  if (!r.text.trim())
    return json(502, { error: `Model nie zwrócił tekstu (${model}, powód: ${r.stopReason ?? '?'}, bloki: ${r.blocks.join(', ') || 'brak'}).` });
  return json(200, { text: r.text });
});
