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
}

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  if (req.method !== 'POST') return json(405, { error: 'Method not allowed' });

  const key = Deno.env.get('ANTHROPIC_API_KEY');
  if (!key) return json(500, { error: 'Brak sekretu ANTHROPIC_API_KEY w Supabase.' });

  const auth = req.headers.get('Authorization') ?? '';
  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    global: { headers: { Authorization: auth } },
  });
  const { data: user } = await sb.auth.getUser();
  if (!user?.user) return json(401, { error: 'Zaloguj się, żeby korzystać z AI.' });

  const { data: calls, error: usageErr } = await sb.rpc('bump_ai_usage');
  if (!usageErr && typeof calls === 'number' && calls > DAILY_LIMIT)
    return json(429, { error: `Dzienny limit AI (${DAILY_LIMIT}) wyczerpany.` });

  let body: Body;
  try {
    body = await req.json();
  } catch {
    return json(400, { error: 'Niepoprawne żądanie.' });
  }
  if (!Array.isArray(body.messages) || !body.messages.length) return json(400, { error: 'Brak wiadomości.' });

  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      model: MODELS[body.tier ?? 'default'] ?? MODELS.default,
      max_tokens: Math.min(body.maxTokens ?? 1200, 8000),
      system: body.system,
      messages: body.messages.slice(-30).map((m) => ({ role: m.role, content: String(m.content).slice(0, 8000) })),
      stream: !!body.stream,
    }),
  });

  if (body.stream) {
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
                if (ev.type === 'content_block_delta' && ev.delta?.type === 'text_delta') controller.enqueue(enc.encode(ev.delta.text));
              } catch {
                /* niepełna linia — pomijamy */
              }
            }
          }
        } finally {
          controller.close();
        }
      },
    });
    return new Response(out, { headers: { ...CORS, 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-cache' } });
  }

  const data = await res.json();
  if (!res.ok) return json(res.status, { error: data?.error?.message ?? 'Błąd API Claude.' });
  const text = (data.content ?? [])
    .filter((b: { type: string }) => b.type === 'text')
    .map((b: { text: string }) => b.text)
    .join('');
  return json(200, { text });
});
