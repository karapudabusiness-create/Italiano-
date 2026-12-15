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
  const raw = cleaned.slice(start, end + 1);
  try {
    return JSON.parse(raw) as T;
  } catch {
    // częsty drobiazg modeli: przecinek przed } albo ]
    return JSON.parse(raw.replace(/,\s*([}\]])/g, '$1')) as T;
  }
}

export async function askJson<T>(system: string, messages: Msg[] | string, opts: AskOpts = {}) {
  const sys = system + '\n\nOdpowiadaj WYŁĄCZNIE poprawnym obiektem JSON, bez komentarzy i bez bloków kodu. W tekstach wewnątrz JSON nie używaj znaku " (cudzysłowy pisz jako „…”).';
  // dane w JSON nie potrzebują rozumowania modelu, za to potrzebują zapasu tokenów, żeby nie zostały ucięte w połowie
  opts = { fast: true, ...opts, maxTokens: Math.max(opts.maxTokens ?? 1200, 1200) };
  const text = await ask(sys, messages, opts);
  try {
    return parseJson<T>(text);
  } catch {
    // jedna próba naprawy
    const fixed = await ask(sys, [
      ...(typeof messages === 'string' ? [{ role: 'user' as const, content: messages }] : messages),
      { role: 'assistant', content: text },
      { role: 'user', content: 'To nie był poprawny (albo kompletny) JSON. Zwróć cały wynik od nowa jako jeden poprawny obiekt JSON, krócej, jeśli trzeba.' },
    ], { ...opts, maxTokens: Math.min((opts.maxTokens ?? 1200) * 2, 4000) });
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

export interface LearnerLevel {
  /** ile kart (słów, odmian, reguł) uczeń już wprowadził */
  known: number;
  /** poziom opisowy do promptów */
  cefr: 'pre-A1' | 'A1' | 'A1+' | 'A2' | 'A2+';
  /** początkujący: AI ma podawać tłumaczenia i podpowiedzi od razu */
  beginner: boolean;
}

/** Poziom ucznia z liczby opanowanych kart (prosto i przewidywalnie, bez zgadywania przez AI) */
export function learnerLevel(): LearnerLevel {
  const st = getState().progress.cards;
  const known = Object.values(st).filter((c) => c.stage >= 1 || c.reps >= 1).length;
  const cefr = known < 60 ? 'pre-A1' : known < 200 ? 'A1' : known < 450 ? 'A1+' : known < 900 ? 'A2' : 'A2+';
  return { known, cefr, beginner: known < 200 };
}

/** Twarde zasady dla AI: co uczeń na tym poziomie jest w stanie zrozumieć i powiedzieć */
export function levelRules(lv = learnerLevel()) {
  const base = `POZIOM UCZNIA: ${lv.cefr} (zna ok. ${lv.known} słów i form). Wszystko, co piszesz po włosku, i każde zadanie dla ucznia MUSI być wykonalne na tym poziomie.`;
  if (lv.cefr === 'pre-A1')
    return `${base}
Zasady: używaj prawie wyłącznie słów z listy znanych słów; najwyżej 1 nowe słowo naraz. Zdania 3–6 słów, tylko czas teraźniejszy, tylko 1. i 2. osoba (io, tu) i forma grzecznościowa Lei, jeśli była w przerobionych tematach. Żadnych czasów przeszłych, trybu warunkowego ani zdań złożonych. Zadania mają wymagać od ucznia 1–3 bardzo prostych zdań, które da się ułożyć ze znanych słów.`;
  if (lv.cefr === 'A1')
    return `${base}
Zasady: opieraj się na znanych słowach, najwyżej 2 nowe słowa w kwestii. Zdania do 8 słów, czas teraźniejszy; inne czasy tylko jeśli widać je w przerobionych tematach. Bez idiomów i zdań złożonych. Zadania dla ucznia: 2–4 proste zdania.`;
  if (lv.cefr === 'A1+')
    return `${base}
Zasady: głównie znane słowa, nowe oszczędnie (2–3 na kwestię). Zdania do 10–12 słów, gramatyka tylko z przerobionych tematów. Zadania: 3–5 prostych zdań.`;
  return `${base}
Zasady: proste, naturalne zdania (do ok. 15 słów), gramatyka z przerobionych tematów, nowe słowa dozwolone, ale wynikające z kontekstu.`;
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
  const verbs = [...cards.values()]
    .filter((c) => st[c.id] && c.kind === 'cj')
    .map((c) => `${c.it}${c.tense && c.tense !== 'presente' ? ` (${c.tense})` : ''}`)
    .slice(0, 40)
    .join(', ');
  return [
    learnerLine() + ' Uczy się włoskiego od ' + days + ' dni.',
    prof ? 'O uczniu i jego celu: ' + (progress.plan?.note || prof.description) : '',
    prof?.goals.length ? 'Po co się uczy: ' + prof.goals.join(', ') + '.' : '',
    'Przerobione tematy: ' + (unitTitles.join('; ') || 'dopiero zaczyna') + '.',
    'Znane słowa i zwroty (używaj ich, dokładaj nowe oszczędnie): ' + (known || 'brak') + '.',
    'Odmiany czasowników, które ćwiczył: ' + (verbs || 'jeszcze żadnych') + '.',
    levelRules(),
    'Wyjaśnienia pisz po polsku, krótko. ' + langHint(),
  ]
    .filter(Boolean)
    .join('\n');
}
