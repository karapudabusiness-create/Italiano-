import { FOCUS_MODES, type FocusId } from './profile';
import type { Card } from './catalog';
import { isNoun, splitArticle } from './catalog';
import type { CardState } from './srs';
import { isDue } from './srs';
import type { Progress } from './progress';

export type Mode =
  | 'intro' // prezentacja nowej karty
  | 'mcIt' // widzisz IT → wybierasz PL
  | 'mcPl' // widzisz PL → wybierasz IT
  | 'listen' // słyszysz IT → wybierasz PL
  | 'typePl' // PL → wpisz IT
  | 'article' // wybierz rodzajnik
  | 'cloze' // luka w zdaniu
  | 'order' // ułóż zdanie
  | 'dict' // dyktando
  | 'speak' // powiedz na głos
  | 'cjMc' // wybierz formę czasownika
  | 'cjType' // wpisz formę
  | 'trMc' // ES → wybierz IT
  | 'trType' // ES → wpisz IT
  | 'ffMc' // fałszywy przyjaciel: co znaczy?
  | 'ffType' // PL → wpisz włoskie słowo
  | 'gMc' // gramatyka: wybierz brakujący element
  | 'gType' // gramatyka: wpisz brakujący element
  | 'sentence'; // przetłumacz całe zdanie PL → IT

export interface Task {
  cardId: string;
  mode: Mode;
  person?: number; // dla odmiany
  isNew?: boolean;
  retry?: number;
}

export type SessionKind = 'rev' | 'new' | 'quick' | 'weak' | 'test' | 'placement' | 'milestone';

export interface Caps {
  tts: boolean;
  /** priorytety ucznia z formularza: ich ćwiczenia pojawiają się częściej */
  focus?: FocusId[];
}

const pick = <T,>(xs: T[], rnd = Math.random) => xs[Math.floor(rnd() * xs.length)];

export function clozeTarget(card: Card): string | null {
  if (!card.exIt) return null;
  const core = splitArticle(card.it.split(' / ')[0]).core.replace(/[?!…]/g, '').trim();
  if (!core || core.split(' ').length > 3) return null;
  const idx = card.exIt.toLowerCase().indexOf(core.toLowerCase());
  return idx >= 0 ? card.exIt.slice(idx, idx + core.length) : null;
}

export function orderable(card: Card) {
  const n = card.exIt?.split(/\s+/).length ?? 0;
  return n >= 3 && n <= 9;
}

/** Drabina trudności: im wyżej karta, tym bardziej produktywne ćwiczenie */
export function pickMode(card: Card, st: CardState | undefined, caps: Caps, rnd = Math.random): Mode {
  const stage = st?.stage ?? 0;
  if (card.kind === 'cj') return stage <= 1 ? 'cjMc' : 'cjType';
  if (card.kind === 'tr') return stage <= 1 ? 'trMc' : 'trType';
  if (card.kind === 'ff') return stage <= 2 ? 'ffMc' : 'ffType';
  if (card.kind === 'g') return stage <= 2 ? 'gMc' : 'gType';

  const options: Mode[] = [];
  if (stage <= 1) {
    options.push('mcIt', 'mcPl');
    if (caps.tts) options.push('listen');
  } else if (stage === 2) {
    options.push('typePl', 'typePl', 'mcPl');
    if (isNoun(card)) options.push('article');
  } else if (stage === 3) {
    options.push('typePl');
    if (clozeTarget(card)) options.push('cloze', 'cloze');
    if (orderable(card)) options.push('order');
    if (isNoun(card)) options.push('article');
    if (sentenceable(card)) options.push('sentence');
  } else {
    options.push('typePl', 'speak');
    if (sentenceable(card)) options.push('sentence', 'sentence');
    if (clozeTarget(card)) options.push('cloze');
    if (caps.tts) options.push('dict');
    if (orderable(card)) options.push('order');
  }
  for (const f of caps.focus ?? []) for (const m of FOCUS_MODES[f]) if (options.includes(m as Mode)) options.push(m as Mode, m as Mode);
  return pick(options, rnd);
}

export const PRODUCTIVE: Mode[] = ['typePl', 'cloze', 'dict', 'speak', 'cjType', 'trType', 'ffType', 'gType', 'sentence'];

/** Zdanie przykładowe nadaje się do tłumaczenia w całości (3–10 słów, z tłumaczeniem) */
export function sentenceable(card: Card) {
  const n = card.exIt?.split(/\s+/).length ?? 0;
  return !!card.exPl && n >= 3 && n <= 10;
}

interface BuildArgs {
  kind: SessionKind;
  cards: Map<string, Card>;
  order: string[]; // kolejność wprowadzania (odblokowane jednostki)
  progress: Progress;
  caps: Caps;
  newLeft: number;
  unitId?: string; // gdy uczeń wybrał konkretną lekcję
  weakCardIds?: string[];
  now?: number;
}

export function buildSession(a: BuildArgs): Task[] {
  const now = a.now ?? Date.now();
  const P = a.progress.cards;
  const known = (id: string) => P[id];
  const dueIds = Object.keys(P)
    .filter((id) => a.cards.has(id) && isDue(P[id], now))
    .sort((x, y) => P[x].due - P[y].due);
  const task = (id: string, isNew = false): Task => {
    const card = a.cards.get(id)!;
    const st = known(id);
    const mode = isNew ? 'intro' : pickMode(card, st, a.caps);
    return { cardId: id, mode, isNew, person: card.kind === 'cj' ? Math.floor(Math.random() * 6) : undefined };
  };

  if (a.kind === 'rev') return dueIds.slice(0, 30).map((id) => task(id));
  if (a.kind === 'quick') {
    const pool = dueIds.length >= 10 ? dueIds : [...dueIds, ...shuffle(Object.keys(P).filter((id) => a.cards.has(id) && !dueIds.includes(id)))];
    return pool.slice(0, 10).map((id) => task(id));
  }
  if (a.kind === 'weak') {
    const ids = (a.weakCardIds ?? [])
      .concat(
        Object.keys(P)
          .filter((id) => a.cards.has(id))
          .sort((x, y) => P[y].lapses - P[x].lapses || P[y].d - P[x].d),
      )
      .filter((v, i, arr) => arr.indexOf(v) === i)
      .slice(0, 14);
    return ids.map((id) => task(id));
  }
  if (a.kind === 'test') {
    const pool = shuffle(Object.keys(P).filter((id) => a.cards.has(id) && P[id].stage >= 2)).slice(0, 20);
    return pool.map((id) => {
      const card = a.cards.get(id)!;
      const mode: Mode =
        card.kind === 'cj' ? 'cjType' : card.kind === 'tr' ? 'trType' : card.kind === 'ff' ? 'ffType' : card.kind === 'g' ? 'gType' : clozeTarget(card) && Math.random() < 0.4 ? 'cloze' : sentenceable(card) && Math.random() < 0.3 ? 'sentence' : 'typePl';
      return { cardId: id, mode, person: card.kind === 'cj' ? Math.floor(Math.random() * 6) : undefined };
    });
  }

  // 'new': nowe karty + przeplatane powtórki
  const scope = a.unitId ? a.order.filter((id) => a.cards.get(id)?.unit === a.unitId) : a.order;
  const fresh = scope.filter((id) => !P[id]).slice(0, Math.min(8, a.newLeft));
  const reviews = dueIds.slice(0, 6).map((id) => task(id));
  const out: Task[] = [];
  fresh.forEach((id, i) => {
    out.push(task(id, true));
    if (reviews[i]) out.push(reviews[i]);
  });
  out.push(...reviews.slice(fresh.length));
  return out;
}

/** Co dać jako następne ćwiczenie dla świeżo wprowadzonej karty (w tej samej sesji) */
export function followUp(card: Card, caps: Caps): Mode[] {
  if (card.kind === 'cj') return ['cjMc', 'cjType'];
  if (card.kind === 'tr') return ['trMc', 'trType'];
  if (card.kind === 'ff') return ['ffMc'];
  if (card.kind === 'g') return ['gMc', 'gType'];
  return [pick(caps.tts ? ['mcIt', 'listen'] : ['mcIt']), 'mcPl', 'typePl'];
}

export function shuffle<T>(xs: T[]): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Jednostka odblokowana, gdy poprzednia jest wprowadzona w ≥ 80% */
export function unlockedUnits(unitIds: string[], cards: Map<string, Card>, P: Progress['cards']) {
  const res: string[] = [];
  for (const u of unitIds) {
    res.push(u);
    const ids = [...cards.values()].filter((c) => c.unit === u).map((c) => c.id);
    const seen = ids.filter((id) => P[id]).length;
    if (!ids.length || seen / ids.length < 0.8) break;
  }
  return res;
}

/** Test na start: po 4 karty z każdej jednostki, tylko ćwiczenia produktywne */
export function buildPlacement(unitIds: string[], cards: Map<string, Card>, perUnit = 4): Task[] {
  const out: Task[] = [];
  for (const u of unitIds) {
    const ids = shuffle([...cards.values()].filter((c) => c.unit === u).map((c) => c.id)).slice(0, perUnit);
    for (const id of ids) {
      const c = cards.get(id)!;
      const mode: Mode = c.kind === 'cj' ? 'cjType' : c.kind === 'tr' ? 'trType' : c.kind === 'ff' ? 'ffMc' : c.kind === 'g' ? 'gMc' : 'typePl';
      out.push({ cardId: id, mode, person: c.kind === 'cj' ? Math.floor(Math.random() * 6) : undefined });
    }
  }
  return out;
}

export interface PlacementOutcome {
  knownUnits: string[];
  markedCards: number;
}

/**
 * Wynik testu na start: trafione karty idą od razu wyżej na drabinie,
 * a jednostki z wynikiem ≥ 75% są oznaczane jako znane — ich karty trafią do lekkich powtórek
 * rozłożonych na najbliższy tydzień zamiast do „nowych”.
 */
export function applyPlacement(
  p: Progress,
  results: { id: string; ok: boolean }[],
  cards: Map<string, Card>,
  now = Date.now(),
): PlacementOutcome {
  const DAY = 86_400_000;
  const byUnit = new Map<string, { ok: number; n: number }>();
  for (const r of results) {
    const u = cards.get(r.id)?.unit;
    if (!u) continue;
    const s = byUnit.get(u) ?? { ok: 0, n: 0 };
    s.n++;
    if (r.ok) s.ok++;
    byUnit.set(u, s);
  }
  let marked = 0;
  for (const r of results) {
    if (!r.ok || p.cards[r.id]) continue;
    p.cards[r.id] = { s: 6, d: 3.5, due: now + 6 * DAY, last: now, stage: 3, reps: 1, lapses: 0, seen: now };
    marked++;
  }
  const knownUnits = [...byUnit.entries()].filter(([, s]) => s.n > 0 && s.ok / s.n >= 0.75).map(([u]) => u);
  for (const u of knownUnits) {
    const ids = [...cards.values()].filter((c) => c.unit === u && !p.cards[c.id]).map((c) => c.id);
    ids.forEach((id, i) => {
      const dueIn = 1 + (i % 7);
      p.cards[id] = { s: dueIn, d: 4.5, due: now + dueIn * DAY, last: now, stage: 2, reps: 1, lapses: 0, seen: now };
      marked++;
    });
  }
  p.placementDone = true;
  return { knownUnits, markedCards: marked };
}
