import type { RoadmapTopic, Unit, VocabRow, ConjEntry } from '../content/types';
import { askJson, learnerContext } from '../lib/ai';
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
}

/** Generuje nową jednostkę z planu i dopisuje ją do kursu (zapisywana w chmurze razem z postępem) */
export async function generateUnit(topic: RoadmapTopic, course: CourseView) {
  const existing = new Set([...course.cards.values()].map((c) => c.it.toLowerCase()));
  const res = await askJson<GenUnit>(
    learnerContext(course.cards, course.unitTitles) +
      '\nJesteś autorem kursu włoskiego. Tworzysz jedną lekcję w formacie JSON.',
    `Temat: ${topic.title} (${topic.level}). Zakres: ${topic.brief}

Zwróć JSON:
{"title":"tytuł po włosku","sub":"krótki opis po polsku","note":"wyjaśnienie gramatyki po polsku, 6–12 krótkich linijek oddzielonych \\n, z przykładami po włosku i porównaniem z hiszpańskim tam, gdzie pomaga; ważne słowa w **pogrubieniu**","items":[{"it":"słowo lub zwrot po włosku (rzeczowniki z rodzajnikiem)","pl":"znaczenie po polsku","es":"odpowiednik hiszpański","ex":"krótkie naturalne zdanie przykładowe po włosku zawierające dokładnie to słowo/zwrot","ex_pl":"tłumaczenie zdania"}],"conj":[{"v":"bezokolicznik","pl":"znaczenie","es":"hiszp.","tense":"nazwa czasu, np. presente / passato prossimo","forms":["io…","tu…","lui/lei…","noi…","voi…","loro…"]}]}

Zasady: 22–26 pozycji w items, najczęściej używane i praktyczne, bez powtórzeń tego, co uczeń już zna. Zdania przykładowe 4–9 słów, poziom ${topic.level}. "conj" 0–3 czasowniki, tylko gdy temat dotyczy odmiany; formy pełne (np. "sono andato/a" zapisz jako "sono andato"). Poprawna włoska ortografia z akcentami.`,
    { tier: 'default', maxTokens: 4000 },
  );
  const items: VocabRow[] = (res.items ?? [])
    .filter((x) => str(x.it) && str(x.pl) && !existing.has(str(x.it).toLowerCase()))
    .slice(0, 30)
    .map((x) => [str(x.it, 80), str(x.pl, 120), str(x.es, 80), str(x.ex, 160) || undefined, str(x.ex_pl, 160) || undefined]);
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
    source: 'ai',
  };
  updateProgress((p) => {
    p.aiUnits = [...p.aiUnits.filter((u) => u.id !== unit.id), unit];
  });
  return unit;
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
