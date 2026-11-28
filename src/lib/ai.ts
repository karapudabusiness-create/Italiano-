import { supabase } from './supabase';
import { getState, updateToday } from './store';
import type { Card } from '../engine/catalog';

export interface Msg {
  role: 'user' | 'assistant';
  content: string;
}

export class AiError extends Error {}

export function aiAvailable() {
  return !!supabase && !!getState().session;
}

export async function ask(system: string, messages: Msg[] | string, opts: { tier?: 'quick' | 'default'; maxTokens?: number } = {}) {
  if (!supabase) throw new AiError('Chmura nie jest skonfigurowana.');
  if (!getState().session) throw new AiError('Zaloguj się, żeby korzystać z AI.');
  const msgs = typeof messages === 'string' ? [{ role: 'user' as const, content: messages }] : messages;
  const { data, error } = await supabase.functions.invoke<{ text?: string; error?: string }>('ai', {
    body: { system, messages: msgs, tier: opts.tier ?? 'default', maxTokens: opts.maxTokens },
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

export async function askJson<T>(system: string, messages: Msg[] | string, opts: { tier?: 'quick' | 'default'; maxTokens?: number } = {}) {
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

/** Kontekst ucznia dołączany do każdego promptu, żeby AI trzymało się jego poziomu i znanych słów */
export function learnerContext(cards: Map<string, Card>, unitTitles: string[]) {
  const st = getState().progress.cards;
  const seen = [...cards.values()].filter((c) => st[c.id] && c.kind === 'v');
  const known = seen
    .sort((a, b) => (st[b.id].stage - st[a.id].stage))
    .slice(0, 120)
    .map((c) => c.it)
    .join(', ');
  const days = Math.max(1, Math.round((Date.now() - getState().progress.createdAt) / 86_400_000));
  return [
    'UCZEŃ: Polak (Antoni), zna hiszpański na poziomie B1+/B2, uczy się włoskiego od ' + days + ' dni.',
    'Cel: solidne A2 przed wyjazdem do Włoch w lutym, potem kontynuacja do B1/B2.',
    'Przerobione tematy: ' + (unitTitles.join('; ') || 'dopiero zaczyna') + '.',
    'Znane słowa i zwroty (używaj ich, dokładaj nowe oszczędnie): ' + (known || 'brak') + '.',
    'Wyjaśnienia pisz po polsku, krótko. Gdy błąd wynika z hiszpańskiego, powiedz to wprost i pokaż różnicę.',
  ].join('\n');
}
