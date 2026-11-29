import { useEffect } from 'react';
import type { RoadmapTopic, Unit, VocabRow, ConjEntry, GramRow } from '../content/types';
import { splitArticle } from '../engine/catalog';
import { askJson, learnerContext } from '../lib/ai';
import { getState } from '../lib/store';
import { knowsSpanish } from '../engine/profile';
import { updateProgress } from '../lib/store';
import type { CourseView } from '../lib/useCourse';
import type { ErrorTag } from '../engine/check';
import type { Task } from '../engine/session';
import type { Card } from '../engine/catalog';

const str = (x: unknown, max = 300) => (typeof x === 'string' ? x.trim().slice(0, max) : '');

interface GenUnit {
  title: string;
  sub: string;
  note: string;
  items: { it: string; pl: string; es: string; ex?: string; ex_pl?: string }[];
  conj?: { v: string; pl: string; es: string; tense: string; forms: string[] }[];
  gram?: { sentence: string; answer: string; options: string[]; pl: string; why: string }[];
}

/** Lekcje, które właśnie się piszą: ten sam temat zamówiony drugi raz czeka na pierwsze zamówienie */
const inflight = new Map<string, Promise<Unit>>();

/** Generuje nową jednostkę z planu i dopisuje ją do kursu (zapisywana w chmurze razem z postępem) */
export function generateUnit(topic: RoadmapTopic, course: Pick<CourseView, 'cards' | 'unitTitles'>): Promise<Unit> {
  const running = inflight.get(topic.id);
  if (running) return running;
  const job = writeUnit(topic, course).finally(() => inflight.delete(topic.id));
  inflight.set(topic.id, job);
  return job;
}

async function writeUnit(topic: RoadmapTopic, course: Pick<CourseView, 'cards' | 'unitTitles'>): Promise<Unit> {
  const existing = new Set([...course.cards.values()].map((c) => c.it.toLowerCase()));
  const draft = await askJson<GenUnit>(
    learnerContext(course.cards, course.unitTitles) +
      '\nJesteś autorem kursu włoskiego. Tworzysz jedną lekcję w formacie JSON.',
    `Temat: ${topic.title} (${topic.level}). Zakres: ${topic.brief}

Zwróć JSON:
{"title":"tytuł po włosku","sub":"krótki opis po polsku","note":"wyjaśnienie gramatyki po polsku, 6–12 krótkich linijek oddzielonych \\n, z przykładami po włosku i porównaniem ${knowsSpanish(getState().progress.profile) ? 'z hiszpańskim' : 'z polskim'} tam, gdzie pomaga; ważne słowa w **pogrubieniu**","items":[{"it":"słowo lub zwrot po włosku (rzeczowniki z rodzajnikiem)","pl":"znaczenie po polsku","es":"odpowiednik hiszpański","ex":"krótkie naturalne zdanie przykładowe po włosku zawierające dokładnie to słowo/zwrot","ex_pl":"tłumaczenie zdania"}],"conj":[{"v":"bezokolicznik","pl":"znaczenie","es":"hiszp.","tense":"nazwa czasu, np. presente / passato prossimo","forms":["io…","tu…","lui/lei…","noi…","voi…","loro…"]}],"gram":[{"sentence":"zdanie po włosku z jedną luką ___","answer":"brakujący element","options":["4 opcje razem z poprawną; błędne odpowiedzi to typowe pomyłki${knowsSpanish(getState().progress.profile) ? ', także hiszpańskie formy' : ''}"],"pl":"tłumaczenie zdania","why":"krótka reguła po polsku"}]}

Zasady: 22–26 pozycji w items, najczęściej używane i praktyczne, bez powtórzeń tego, co uczeń już zna. Zdania przykładowe 4–9 słów, poziom ${topic.level}. "conj" 0–3 czasowniki, tylko gdy temat dotyczy odmiany; formy pełne (np. "sono andato/a" zapisz jako "sono andato"). Poprawna włoska ortografia z akcentami. "gram": 6–8 ćwiczeń na gramatykę tego tematu (luka ___ dokładnie raz).`,
    { tier: 'default', maxTokens: 5000, fast: true },
  );
  const res = await reviewUnit(draft, topic);
  const items: VocabRow[] = (res.items ?? [])
    .filter((x) => str(x.it) && str(x.pl) && !existing.has(str(x.it).toLowerCase()))
    .slice(0, 30)
    .map((x) => {
      const it = str(x.it, 80);
      const ex = str(x.ex, 160);
      // zdanie przykładowe musi zawierać słowo z karty (luka w zdaniu i tłumaczenie zdań na tym polegają)
      const core = splitArticle(it).core.toLowerCase();
      const okEx = ex && ex.toLowerCase().includes(core);
      return [it, str(x.pl, 120), str(x.es, 80), okEx ? ex : undefined, okEx ? str(x.ex_pl, 160) || undefined : undefined] as VocabRow;
    });
  const gram: GramRow[] = (res.gram ?? [])
    .filter((g) => str(g.sentence).split('___').length === 2 && str(g.answer) && Array.isArray(g.options) && g.options.map((o) => str(o)).includes(str(g.answer)))
    .slice(0, 8)
    .map((g) => [str(g.sentence, 160), str(g.answer, 40), g.options.slice(0, 4).map((o) => str(o, 40)).join('|'), str(g.pl, 160), str(g.why, 240)]);
  const conj: ConjEntry[] = (res.conj ?? [])
    .filter((c) => str(c.v) && Array.isArray(c.forms) && c.forms.length === 6)
    .slice(0, 3)
    .map((c) => ({ v: str(c.v, 40), pl: str(c.pl, 80), es: str(c.es, 40), tense: str(c.tense, 40) || 'presente', forms: c.forms.map((f) => str(f, 40)) as ConjEntry['forms'] }));
  if (items.length < 8) throw new Error('AI zwróciło za mało materiału. Spróbuj ponownie.');
  const unit: Unit = {
    id: topic.id,
    week: topic.week,
    level: topic.level,
    title: str(res.title, 80) || topic.title,
    sub: str(res.sub, 140) || topic.sub,
    note: str(res.note, 3000),
    items,
    conj,
    gram,
    source: 'ai',
  };
  updateProgress((p) => {
    p.aiUnits = [...p.aiUnits.filter((u) => u.id !== unit.id), unit];
  });
  return unit;
}

/** Drugi przebieg: AI-korektor sprawdza ortografię, akcenty, naturalność i zgodność zdań z kartami */
async function reviewUnit(draft: GenUnit, topic: RoadmapTopic): Promise<GenUnit> {
  try {
    const fixed = await askJson<GenUnit>(
      'Jesteś rodzimym użytkownikiem włoskiego i redaktorem podręczników. Sprawdzasz materiał kursu przed publikacją.',
      `Temat lekcji: ${topic.title} (${topic.level}). Oto szkic w JSON:\n${JSON.stringify(draft)}\n\nPopraw wszystkie błędy: ortografię i akcenty (è/é, perché, più, può), rodzajniki, naturalność zdań, poprawność tłumaczeń na polski i hiszpański. Każde "ex" musi zawierać DOKŁADNIE ten sam ciąg znaków co "it" (bez rodzajnika jest OK). W "gram" luka ___ występuje dokładnie raz, a "answer" jest jedną z "options". Formy w "conj" muszą być kompletne i poprawne. Usuń pozycje wątpliwe. Zwróć cały poprawiony obiekt w tym samym formacie.`,
      { tier: 'default', maxTokens: 6000, fast: true },
    );
    return fixed?.items?.length ? fixed : draft;
  } catch {
    return draft;
  }
}

interface Drill {
  items: { pl: string; it: string; alt?: string[]; tag?: string; why?: string }[];
}

/** Dodatkowe zdania pod najsłabszy obszar — jako jednorazowe karty "aiq" w sesji */
export async function weakDrill(tag: ErrorTag | null, course: CourseView, wrongExamples: string[]) {
  const res = await askJson<Drill>(
    learnerContext(course.cards, course.unitTitles),
    `Przygotuj 8 krótkich zdań do przetłumaczenia z polskiego na włoski, które trenują słaby punkt ucznia: ${tag ?? 'ogólne utrwalenie'}.
Ostatnie pomyłki ucznia: ${wrongExamples.slice(0, 10).join('; ') || 'brak danych'}.
Używaj znanego słownictwa. Zdania 3–8 słów.
JSON: {"items":[{"pl":"zdanie po polsku","it":"najbardziej naturalne tłumaczenie","alt":["inne poprawne warianty"],"why":"1 zdanie wskazówki po polsku"}]}`,
    { tier: 'quick', maxTokens: 1800 },
  );
  return (res.items ?? []).filter((x) => str(x.pl) && str(x.it)).slice(0, 10);
}

/** Zamienia zdania z weakDrill na tymczasowe karty i zadania sesji */
/** Tymczasowe karty ćwiczeń AI (nie trafiają do powtórek) */
export const TEMP_CARDS = new Map<string, Card>();

export function drillToTasks(items: Awaited<ReturnType<typeof weakDrill>>): Task[] {
  return items.map((x, i) => {
    const id = `aiq:${Date.now()}:${i}`;
    TEMP_CARDS.set(id, {
      id,
      kind: 'v',
      unit: 'aiq',
      it: [x.it, ...(x.alt ?? [])].map((s) => str(s, 200)).filter(Boolean).join(' / '),
      pl: str(x.pl, 200),
      es: '',
      exPl: str(x.why, 200),
    });
    return { cardId: id, mode: 'typePl' as const };
  });
}

/** Dodaje słowa z rozmowy AI jako nowe karty (jednostka "Z rozmów") */
export function addConversationWords(words: { it: string; pl: string; es?: string }[]) {
  updateProgress((p) => {
    const id = 'conv';
    const existing = p.aiUnits.find((u) => u.id === id);
    const have = new Set((existing?.items ?? []).map((r) => r[0].toLowerCase()));
    const rows: VocabRow[] = words
      .filter((w) => str(w.it) && str(w.pl) && !have.has(str(w.it).toLowerCase()))
      .map((w) => [str(w.it, 80), str(w.pl, 120), str(w.es, 80)]);
    const unit: Unit = existing ?? {
      id,
      week: 99,
      level: 'A2',
      title: 'Dalle conversazioni',
      sub: 'Słowa, które zapisałeś z rozmów z AI',
      note: 'Słowa z Twoich rozmów i tekstów. Wchodzą do powtórek jak każde inne.',
      items: [],
      source: 'ai',
    };
    unit.items = [...(unit.items ?? []), ...rows];
    p.aiUnits = [...p.aiUnits.filter((u) => u.id !== id), unit];
  });
}

/** Tematy, których nie udało się napisać w tle w tej sesji (bez ponawiania w kółko) */
const failed = new Set<string>();

/** Pisze w tle następną lekcję z programu, gdy uczeń się do niej zbliża */
export function useAutoWriteNext(course: CourseView, enabled: boolean) {
  const topic = course.nextTopicDue;
  useEffect(() => {
    if (!enabled || !topic || failed.has(topic.id)) return;
    generateUnit(topic, course).catch(() => failed.add(topic.id));
    // course zmienia się po każdej odpowiedzi; liczy się tylko to, który temat jest następny
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, topic?.id]);
}

/** Czy lekcja z tego tematu właśnie się pisze */
export const isWriting = (topicId: string) => inflight.has(topicId);
