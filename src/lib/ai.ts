import { supabase } from './supabase';
import { getState, updateToday } from './store';
import type { Card } from '../engine/catalog';
import { knowsSpanish, langLine } from '../engine/profile';

export interface Msg {
  role: 'user' | 'assistant';
  content: string;
}

export class AiError extends Error {}

export interface AskOpts {
  tier?: 'quick' | 'default';
  maxTokens?: number;
  /** bez rozumowania modelu: szybsza odpowiedź przy długim wyniku w JSON */
  fast?: boolean;
}

export function aiAvailable() {
  return !!supabase && !!getState().session;
}

export async function ask(system: string, messages: Msg[] | string, opts: AskOpts = {}) {
  if (!supabase) throw new AiError('Chmura nie jest skonfigurowana.');
  if (!getState().session) throw new AiError('Zaloguj się, żeby korzystać z AI.');
  const msgs = typeof messages === 'string' ? [{ role: 'user' as const, content: messages }] : messages;
  const { data, error } = await supabase.functions.invoke<{ text?: string; error?: string }>('ai', {
    body: { system, messages: msgs, tier: opts.tier ?? 'default', maxTokens: opts.maxTokens, fast: opts.fast },
  });
  if (error) {
    let msg = error.message;
    try {
      const ctx = (error as { context?: Response }).context;
      if (ctx) msg = ((await ctx.json()) as { error?: string }).error ?? msg;
    } catch {
      /* zostaje ogólny komunikat */
    }
    throw new AiError(msg);
  }
  if (!data?.text) throw new AiError(data?.error ?? 'Pusta odpowiedź AI.');
  updateToday((d) => {
    d.aiTurns++;
  });
  return data.text;
}

/** Wyciąga pierwszy obiekt JSON z odpowiedzi (model czasem otacza go tekstem lub ```json) */
export function parseJson<T>(text: string): T {
  const cleaned = text.replace(/```json|```/g, '');
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end < start) throw new AiError('AI nie zwróciło danych w oczekiwanym formacie.');
  return JSON.parse(cleaned.slice(start, end + 1)) as T;
}

export async function askJson<T>(system: string, messages: Msg[] | string, opts: AskOpts = {}) {
  const sys = system + '\n\nOdpowiadaj WYŁĄCZNIE poprawnym obiektem JSON, bez komentarzy i bez bloków kodu.';
  const text = await ask(sys, messages, opts);
  try {
    return parseJson<T>(text);
  } catch {
    // jedna próba naprawy
    const fixed = await ask(sys, [
      ...(typeof messages === 'string' ? [{ role: 'user' as const, content: messages }] : messages),
      { role: 'assistant', content: text },
      { role: 'user', content: 'To nie był poprawny JSON. Zwróć ten sam wynik jako jeden poprawny obiekt JSON.' },
    ], opts);
    return parseJson<T>(fixed);
  }
}

/** Jedno zdanie o uczniu do krótkich promptów (ocena, poprawki) */
export function learnerLine() {
  const prof = getState().progress.profile;
  if (!prof) return 'Uczeń: Polak uczący się włoskiego.';
  const langs = prof.languages.length ? `, zna: ${langLine(prof)}` : '';
  return `Uczeń: ${prof.name}, Polak${langs}.`;
}

/** Wskazówka o porównaniach z innymi językami ucznia */
export function langHint() {
  const prof = getState().progress.profile;
  if (knowsSpanish(prof)) return 'Gdy błąd wynika z hiszpańskiego, powiedz to wprost i pokaż różnicę.';
  if (prof?.languages.length) return `Gdy to pomaga, porównuj z językami, które uczeń zna (${langLine(prof)}).`;
  return 'Porównuj z polskim, gdy to pomaga.';
}

/** Kontekst ucznia dołączany do każdego promptu, żeby AI trzymało się jego poziomu i znanych słów */
export function learnerContext(cards: Map<string, Card>, unitTitles: string[]) {
  const { progress } = getState();
  const st = progress.cards;
  const prof = progress.profile;
  const seen = [...cards.values()].filter((c) => st[c.id] && c.kind === 'v');
  const known = seen
    .sort((a, b) => (st[b.id].stage - st[a.id].stage))
    .slice(0, 120)
    .map((c) => c.it)
    .join(', ');
  const days = Math.max(1, Math.round((Date.now() - progress.createdAt) / 86_400_000));
  return [
    learnerLine() + ' Uczy się włoskiego od ' + days + ' dni.',
    prof ? 'O uczniu i jego celu: ' + (progress.plan?.note || prof.description) : '',
    prof?.goals.length ? 'Po co się uczy: ' + prof.goals.join(', ') + '.' : '',
    'Przerobione tematy: ' + (unitTitles.join('; ') || 'dopiero zaczyna') + '.',
    'Znane słowa i zwroty (używaj ich, dokładaj nowe oszczędnie): ' + (known || 'brak') + '.',
    'Wyjaśnienia pisz po polsku, krótko. ' + langHint(),
  ]
    .filter(Boolean)
    .join('\n');
}
