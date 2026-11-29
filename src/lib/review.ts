import { UNITS } from '../content/course';
import { TAG_LABEL, type ErrorTag } from '../engine/check';
import { MIN_LESSON_LEVEL, applyReview, lessonsAhead, splitSyllabus, unitsForProfile, type Milestone } from '../engine/profile';
import type { CourseView } from './useCourse';
import { askJson, learnerContext } from './ai';
import { getState, updateProgress } from './store';

const WEEK = 7 * 86_400_000;

/** Czy pora na cotygodniowy przegląd: plan od tygodnia bez przeglądu i choć trochę nauki w tym czasie */
export function reviewDue(now = Date.now()) {
  const { progress, logs } = getState();
  const plan = progress.plan;
  if (!plan || !progress.profile) return false;
  if (now - (plan.reviewedAt ?? plan.at) < WEEK) return false;
  const answers = Object.values(logs)
    .filter((l) => now - new Date(l.day + 'T12:00:00').getTime() < WEEK)
    .reduce((a, l) => a + l.answers, 0);
  return answers >= 30;
}

/** Podsumowanie ostatnich 7 dni dla AI (same liczby i przykłady pomyłek) */
function weekText(now = Date.now()) {
  const { progress, logs } = getState();
  const days = Object.values(logs).filter((l) => now - new Date(l.day + 'T12:00:00').getTime() < WEEK);
  const sum = (f: (l: (typeof days)[number]) => number) => days.reduce((a, l) => a + f(l), 0);
  const answers = sum((l) => l.answers);
  const correct = sum((l) => l.correct);
  const minutes = Math.round(sum((l) => (l.sec.rev + l.sec.new + l.sec.ai + l.sec.quick) / 60));
  const tags = new Map<string, number>();
  days.forEach((l) => Object.entries(l.errors ?? {}).forEach(([t, n]) => tags.set(t, (tags.get(t) ?? 0) + (n ?? 0))));
  const topTags = [...tags.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, n]) => `${TAG_LABEL[t as ErrorTag] ?? t} (${n})`);
  const mistakes = (progress.mistakes ?? []).filter((m) => now - m.at < WEEK).slice(-10).map((m) => `„${m.given}” zamiast „${m.expected}”`);
  return [
    `Dni nauki: ${days.length} z 7, łącznie ok. ${minutes} min (cel: ${progress.profile?.minutes ?? '?'} min dziennie).`,
    `Odpowiedzi: ${answers}, poprawnych: ${answers ? Math.round((correct / answers) * 100) : 0}%. Nowe karty: ${sum((l) => l.newCards)}.`,
    `Najczęstsze typy błędów: ${topTags.join(', ') || 'brak'}.`,
    `Przykładowe pomyłki: ${mistakes.join('; ') || 'brak'}.`,
  ].join('\n');
}

let running = false;

/**
 * Cotygodniowy przegląd: AI ocenia tydzień i układa od nowa dalszą część programu
 * (lekcje już napisane albo zaczęte zostają), a uczeń dostaje krótkie podsumowanie.
 */
export type ReviewPhase = 'collect' | 'ask' | 'apply';

export async function runWeeklyReview(course: CourseView, onPhase?: (p: ReviewPhase) => void): Promise<boolean> {
  if (running) return false;
  running = true;
  try {
    onPhase?.('collect');
    const { progress } = getState();
    const prof = progress.profile;
    const plan = progress.plan;
    if (!prof || !plan) return false;
    const min = MIN_LESSON_LEVEL[prof.level];
    const base = unitsForProfile(UNITS, prof);
    const ai = unitsForProfile(progress.aiUnits, prof);
    const split = plan.syllabus ? splitSyllabus(plan.syllabus, ai, progress.cards) : null;
    const title = (x: string | { title: string; level: string }) => (typeof x === 'string' ? `${x} ${base.find((u) => u.id === x)?.title ?? ''}` : `[${x.level}] ${x.title}`);
    const today = new Date().toISOString().slice(0, 10);
    const next = plan.milestones.find((m) => m.by >= today && !m.result);
    // dalsza część programu ma sięgać celu: tyle lekcji, ile zmieści się do terminu przy obecnym tempie
    const want = lessonsAhead(prof, prof.hasDeadline ? prof.deadline : undefined);
    const restLen = split?.rest.length ?? 0;
    const minTail = Math.max(2, Math.min(want, Math.ceil(restLen * 0.6)));
    onPhase?.('ask');
    const raw = await askJson<{ summary?: unknown; changes?: unknown; upcoming?: unknown }>(
      learnerContext(course.cards, course.unitTitles),
      `Dziś ${today}. Cotygodniowy przegląd nauki ucznia.\n${weekText()}\n\n${next ? `Najbliższy kamień milowy: „${next.title}” do ${next.by}.` : ''}\nLekcje już za nim: ${split?.done.map(title).join('; ') || 'brak'}.\nDalsza część programu: ${split?.rest.map(title).join('; ') || 'brak programu'}.\nGotowe lekcje do wykorzystania: ${base.map((u) => `${u.id} [${u.level}] ${u.title}`).join('; ')}.\n\nOceń tydzień i popraw DALSZĄ część programu: dołóż temat na powtarzające się błędy, uprość, gdy wyniki słabe, przyspiesz, gdy bardzo dobre. Wszystkie lekcje co najmniej ${min}. Zachowaj tematy, które nadal pasują. W "upcoming" zwróć CAŁĄ dalszą część programu, czyli ${want} kolejnych lekcji (nie tylko najbliższe), żeby program sięgał celu.\nJSON: {"summary":"2–3 zdania po polsku do ucznia (na Ty): jak minął tydzień i na czym skupimy się teraz","changes":["krótko po polsku, co zmieniasz w programie i dlaczego (0–3 pozycje)"],"upcoming":[{"unit":"id gotowej lekcji"},{"level":"A1|A2|B1|B2","title":"tytuł po włosku","sub":"do 8 słów po polsku","brief":"1–2 zdania: gramatyka, słownictwo, sytuacje"}]}`,
      { maxTokens: 3000, fast: true },
    );
    onPhase?.('apply');
    const nextPlan = applyReview(plan, raw, base, ai, progress.cards, min, Date.now(), minTail);
    updateProgress((p) => {
      if (!p.plan) return;
      p.plan = nextPlan ?? { ...p.plan, reviewedAt: Date.now() };
    });
    return !!nextPlan;
  } catch {
    // nieudany przegląd nie blokuje nauki; kolejna próba przy następnym otwarciu aplikacji
    return false;
  } finally {
    running = false;
  }
}

/** Mini egzamin do kamienia milowego: zdania do przetłumaczenia sprawdzające to, co obiecuje etap */
export async function milestoneExam(m: Milestone, course: CourseView) {
  const res = await askJson<{ items?: { pl: string; it: string; alt?: string[]; why?: string }[] }>(
    learnerContext(course.cards, course.unitTitles),
    `Przygotuj mini egzamin sprawdzający kamień milowy ucznia: „${m.title}”.
10 zdań do przetłumaczenia z polskiego na włoski, które dokładnie sprawdzają, czy uczeń to potrafi: sytuacje z tego etapu, od łatwiejszych do trudniejszych. Używaj przerobionego słownictwa. Zdania 3–10 słów.
JSON: {"items":[{"pl":"zdanie po polsku","it":"najbardziej naturalne tłumaczenie","alt":["inne poprawne warianty"],"why":"1 zdanie wskazówki po polsku"}]}`,
    { maxTokens: 2500, fast: true },
  );
  return (res.items ?? []).filter((x) => typeof x?.pl === 'string' && typeof x?.it === 'string' && x.pl.trim() && x.it.trim()).slice(0, 10);
}

/** Zapisuje wynik mini egzaminu przy kamieniu milowym (lepszy wynik zostaje) */
export function saveMilestoneResult(key: string, score: number) {
  updateProgress((p) => {
    if (!p.plan) return;
    p.plan = {
      ...p.plan,
      milestones: p.plan.milestones.map((m) =>
        milestoneKey(m) === key && (!m.result || score >= m.result.score) ? { ...m, result: { at: Date.now(), score } } : m,
      ),
    };
  });
}

export const milestoneKey = (m: Milestone) => `${m.by}|${m.title}`;
