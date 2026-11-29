import type { Progress } from './progress';
import type { RoadmapTopic, Unit } from '../content/types';
import type { CardState } from './srs';

/** Odpowiedzi z formularza startowego */
export interface LearnerProfile {
  v: 1;
  /** kiedy zapisano odpowiedzi (do scalania między urządzeniami) */
  at: number;
  name: string;
  goals: string[];
  description: string;
  hasDeadline: boolean;
  stage?: StageId;
  deadline?: string; // YYYY-MM-DD
  level: LevelId;
  languages: { lang: string; level: string }[];
  minutes: number;
  focus: FocusId[];
}

/** Kamień milowy planu; result = wynik mini egzaminu (zaliczony od PASS_SCORE) */
export interface Milestone {
  title: string;
  by: string;
  result?: { at: number; score: number };
}
export const PASS_SCORE = 0.7;

/** Cotygodniowy przegląd postępów przez AI */
export interface WeeklyReview {
  at: number;
  summary: string;
  changes: string[];
  /** uczeń przeczytał przegląd (karta na ekranie Dziś znika) */
  seen?: boolean;
}

/** Program nauki ułożony przez AI na podstawie odpowiedzi */
export interface LearningPlan {
  at: number;
  /** 2–3 zdania do ucznia: jak będzie wyglądała nauka */
  summary: string;
  /** opis ucznia dołączany do wszystkich promptów AI */
  note: string;
  milestones: Milestone[];
  /** sytuacje do rozmów na żywo, po polsku */
  scenarios: string[];
  /**
   * Program kursu ułożony przez AI pod ucznia: kolejne lekcje w kolejności nauki.
   * Tekst = gotowa lekcja napisana ręcznie (id jednostki), obiekt = temat, który AI napisze od zera.
   * Brak = stały program kursu.
   */
  syllabus?: (string | RoadmapTopic)[];
  /** plan zapasowy, ułożony bez AI (brak sieci albo błąd AI) */
  fallback?: boolean;
  /** dlaczego część planu pochodzi z planu zapasowego (diagnostyka) */
  reason?: string;
  /** cotygodniowe przeglądy AI, najnowszy na końcu */
  reviews?: WeeklyReview[];
  /** kiedy był ostatni przegląd (albo próba przeglądu) */
  reviewedAt?: number;
}

export const GOALS = [
  'Podróże i wakacje',
  'Przeprowadzka, życie we Włoszech',
  'Praca',
  'Studia',
  'Rodzina lub partner',
  'Kultura: filmy, muzyka, książki',
  'Egzamin (CILS, CELI, PLIDA)',
  'Dla siebie',
  'Inne',
] as const;

export type StageId = 'a1' | 'a2' | 'b1' | 'b2' | 'exam';
export const STAGES: { id: StageId; label: string; badge: string; known: number }[] = [
  { id: 'a1', label: 'Podstawy na start', badge: 'A1', known: 400 },
  { id: 'a2', label: 'Codzienne sytuacje', badge: 'A2', known: 900 },
  { id: 'b1', label: 'Samodzielność w rozmowie', badge: 'B1', known: 1600 },
  { id: 'b2', label: 'Swobodna rozmowa', badge: 'B2', known: 2500 },
  { id: 'exam', label: 'Zdany egzamin', badge: 'cert.', known: 1600 },
];

export type LevelId = 'a0' | 'a1' | 'a2' | 'b1' | 'b2';
export const LEVELS: { id: LevelId; label: string; badge: string; sub: string }[] = [
  { id: 'a0', label: 'Zero', badge: 'A0', sub: 'Zaczynam od początku' },
  { id: 'a1', label: 'Pojedyncze słowa i zwroty', badge: 'A1', sub: 'Ciao, grazie, un caffè' },
  { id: 'a2', label: 'Proste rozmowy', badge: 'A2', sub: 'Przedstawię się, zamówię, zapytam' },
  { id: 'b1', label: 'Dogaduję się w większości sytuacji', badge: 'B1', sub: 'Radzę sobie w podróży i small talku' },
  { id: 'b2', label: 'Mówię swobodnie', badge: 'B2+', sub: 'Rozmowy na każdy temat' },
];

export const LANGS = ['Hiszpański', 'Angielski', 'Francuski', 'Portugalski', 'Rumuński', 'Łacina', 'Niemiecki', 'Inny'] as const;
export const NO_LANG = 'Żadnego';
export const LANG_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];

export const MINUTES: { min: number; label: string; sub: string }[] = [
  { min: 10, label: '10 minut', sub: 'Szybka codzienna powtórka' },
  { min: 20, label: '20 minut', sub: 'Spokojne, regularne postępy' },
  { min: 30, label: '30 minut', sub: 'Dobre tempo nauki' },
  { min: 45, label: '45 minut', sub: 'Szybkie postępy' },
  { min: 60, label: '60 minut lub więcej', sub: 'Najszybsza droga do celu' },
];

export type FocusId = 'speak' | 'listen' | 'read' | 'write' | 'grammar' | 'vocab';
export const FOCUS: { id: FocusId; label: string }[] = [
  { id: 'speak', label: 'Mówienie' },
  { id: 'listen', label: 'Rozumienie ze słuchu' },
  { id: 'read', label: 'Czytanie' },
  { id: 'write', label: 'Pisanie' },
  { id: 'grammar', label: 'Poprawna gramatyka' },
  { id: 'vocab', label: 'Dużo słownictwa' },
];
export const MAX_FOCUS = 2;

/** Ćwiczenia, które pojawiają się częściej przy danym priorytecie */
export const FOCUS_MODES: Record<FocusId, string[]> = {
  speak: ['speak'],
  listen: ['listen', 'dict'],
  read: ['mcIt', 'cloze'],
  write: ['typePl', 'sentence'],
  grammar: ['cloze', 'order', 'article'],
  vocab: ['mcPl', 'typePl'],
};

/** Treść ćwiczeń korzysta z hiszpańskiego (mosty, fałszywi przyjaciele, podpowiedzi) tylko dla tych, którzy go znają */
export function knowsSpanish(p?: LearnerProfile | null) {
  return !p || p.languages.some((l) => l.lang === 'Hiszpański');
}

export function langLine(p: LearnerProfile) {
  return p.languages.length ? p.languages.map((l) => `${l.lang.toLowerCase()} ${l.level}`).join(', ') : 'tylko polski';
}

/** Usuwa z kursu elementy oparte na hiszpańskim dla osób, które go nie znają */
export function unitsForProfile(units: Unit[], p?: LearnerProfile | null): Unit[] {
  if (knowsSpanish(p)) return units;
  return units
    .map((u) => (u.bridge || u.ff ? { ...u, bridge: undefined, ff: undefined } : u))
    .filter((u) => u.items?.length || u.conj?.length || u.gram?.length); // lekcja w całości o hiszpańskim znika
}

function addDays(d: Date, n: number) {
  const x = new Date(d);
  x.setDate(x.getDate() + n);
  const y = x.getFullYear();
  const m = String(x.getMonth() + 1).padStart(2, '0');
  const dd = String(x.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

/** Odpowiedzi z formularza przekładają się na ustawienia silnika nauki */
export function applyProfile(p: Progress, prof: LearnerProfile, plan: LearningPlan | null, now = new Date()) {
  const stage = STAGES.find((s) => s.id === prof.stage);
  p.profile = prof;
  if (plan) p.plan = plan;
  p.settings = {
    ...p.settings,
    goalMin: prof.minutes,
    targetDate: prof.hasDeadline && prof.deadline ? prof.deadline : addDays(now, 365),
    targetKnown: stage?.known ?? (prof.level === 'b1' || prof.level === 'b2' ? 1600 : 900),
    showEsHint: knowsSpanish(prof),
    weekly: undefined,
  };
  // test na start sprawdza podstawy: niepotrzebny od zera i od B1 (program i tak zaczyna się wyżej)
  if (prof.level === 'a0' || prof.level === 'b1' || prof.level === 'b2') p.placementDone = true;
}

/** Plan bez AI: gdy nie ma połączenia albo AI zawiedzie, użytkownik i tak dostaje sensowny start */
export function fallbackPlan(prof: LearnerProfile, now = Date.now(), courseUnits?: Unit[], roadmap?: RoadmapTopic[]): LearningPlan {
  const stage = STAGES.find((s) => s.id === prof.stage);
  const goals = prof.goals.join(', ').toLowerCase() || 'nauka dla siebie';
  const by = prof.hasDeadline && prof.deadline ? prof.deadline : addDays(new Date(now), 180);
  return {
    at: now,
    fallback: true,
    summary: `Uczysz się ${prof.minutes} minut dziennie z naciskiem na: ${prof.focus.map((f) => FOCUS.find((x) => x.id === f)?.label.toLowerCase()).join(' i ')}. Zaczynamy od Twojego poziomu, a tempo dopasuje się do Twoich wyników.`,
    note: `Cel nauki: ${goals}.${stage ? ` Chce osiągnąć etap „${stage.label}” (${stage.badge})${prof.deadline ? ` do ${prof.deadline}` : ''}.` : ''} Opis ucznia: ${prof.description}`,
    milestones: [{ title: stage ? `${stage.label} (${stage.badge})` : 'Pierwsze swobodne rozmowy', by }],
    scenarios: [],
    ...(courseUnits && roadmap ? { syllabus: fallbackSyllabus(prof, courseUnits, roadmap) } : {}),
  };
}

/**
 * Program zapasowy bez AI dla osób, które już coś umieją: gotowe lekcje i tematy z planu kursu
 * od poziomu ucznia w górę (gdy wyżej nic nie ma, najbliższe tematy poniżej). Od zera = stały kurs.
 */
export function fallbackSyllabus(prof: LearnerProfile, courseUnits: Unit[], roadmap: RoadmapTopic[]): LearningPlan['syllabus'] {
  const min = MIN_LESSON_LEVEL[prof.level];
  if (min === 'A1') return undefined;
  for (let k = CEFR.indexOf(min); k >= 0; k--) {
    const lvl = CEFR[k];
    const list = [...courseUnits.filter((u) => atLeast(u.level, lvl)).map((u) => u.id), ...roadmap.filter((t) => atLeast(t.level, lvl))];
    if (list.length >= 3) return list;
  }
  return undefined;
}

/** Sprawdza i porządkuje plan zwrócony przez AI */
export function sanitizePlan(raw: Partial<LearningPlan> | null | undefined, prof: LearnerProfile, now = Date.now(), courseUnits: Unit[] = []): LearningPlan {
  const fb = fallbackPlan(prof, now);
  if (!raw || typeof raw !== 'object') return fb;
  const str = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  const date = (x: unknown) => (typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x) ? x : '');
  const summary = str(raw.summary, 600);
  const note = str(raw.note, 1200);
  if (!summary || !note) return fb;
  const milestones = (Array.isArray(raw.milestones) ? raw.milestones : [])
    .map((m) => ({ title: str(m?.title, 120), by: date(m?.by) }))
    .filter((m) => m.title && m.by)
    .sort((a, b) => a.by.localeCompare(b.by))
    .slice(0, 6);
  const scenarios = (Array.isArray(raw.scenarios) ? raw.scenarios : [])
    .map((s) => str(s, 140))
    .filter(Boolean)
    .slice(0, 12);
  const syllabus = sanitizeSyllabus((raw as { syllabus?: unknown }).syllabus, courseUnits, now);
  return { at: now, summary, note, milestones: milestones.length ? milestones : fb.milestones, scenarios, ...(syllabus ? { syllabus } : {}) };
}

const CEFR: Unit['level'][] = ['A1', 'A2', 'B1', 'B2'];

/** Najniższy poziom lekcji w programie: nikt nie dostaje materiału poniżej tego, co już umie */
export const MIN_LESSON_LEVEL: Record<LevelId, Unit['level']> = { a0: 'A1', a1: 'A1', a2: 'A2', b1: 'B1', b2: 'B2' };
export const atLeast = (lvl: Unit['level'], min: Unit['level']) => CEFR.indexOf(lvl) >= CEFR.indexOf(min);

/**
 * Porządkuje program od AI: gotowe lekcje tylko z istniejących, bez powtórzeń i w swojej kolejności
 * (budują jedna na drugiej), nowe tematy z kompletnym opisem. Za krótki program = brak (zostaje stały kurs).
 */
export function sanitizeSyllabus(
  raw: unknown,
  allUnits: Unit[],
  now = Date.now(),
  minLevel: Unit['level'] = 'A1',
  /** tail: dalsza część istniejącego programu (bez reguły pierwszej lekcji, wystarczą 2 pozycje); exclude: lekcje już w programie */
  opts: { tail?: boolean; exclude?: Set<string> } = {},
): LearningPlan['syllabus'] {
  if (!Array.isArray(raw)) return undefined;
  // gotowe lekcje i nowe tematy poniżej poziomu ucznia odpadają, nawet jeśli AI je wstawiło
  const courseUnits = allUnits.filter((u) => atLeast(u.level, minLevel) && !opts.exclude?.has(u.id));
  const known = new Map(courseUnits.map((u, i) => [u.id, i]));
  const str = (x: unknown, max: number) => (typeof x === 'string' ? x.trim().slice(0, max) : '');
  const tag = now.toString(36);
  const used = new Set<string>();
  const out: (string | RoadmapTopic)[] = [];
  raw.slice(0, 40).forEach((e, i) => {
    const ref = typeof e === 'string' ? e : (e as { unit?: unknown })?.unit;
    if (typeof ref === 'string') {
      if (known.has(ref) && !used.has(ref)) {
        used.add(ref);
        out.push(ref);
      }
      return;
    }
    const t = e as Partial<RoadmapTopic>;
    const level = CEFR.includes(t?.level as Unit['level']) ? (t.level as Unit['level']) : null;
    const title = str(t?.title, 90);
    const brief = str(t?.brief, 700);
    if (!level || !title || brief.length < 20 || !atLeast(level, minLevel)) return;
    out.push({ id: `p${tag}-${i}`, week: 0, level, title, sub: str(t.sub, 140), brief });
  });
  // gotowe lekcje zachowują swoją wzajemną kolejność
  const slots = out.map((x, i) => (typeof x === 'string' ? i : -1)).filter((i) => i >= 0);
  const refs = slots.map((i) => out[i] as string).sort((a, b) => known.get(a)! - known.get(b)!);
  slots.forEach((slot, k) => (out[slot] = refs[k]));
  // najlepiej, gdy pierwsza lekcja jest gotowa od razu: najwcześniejsza gotowa idzie na początek.
  // Gdy na poziomie ucznia gotowych nie ma, pierwszą lekcję AI pisze na ekranie ładowania.
  if (opts.tail) return out.length >= 2 ? out : undefined;
  if (typeof out[0] !== 'string') {
    const k = out.findIndex((x) => typeof x === 'string');
    if (k >= 0) out.unshift(out.splice(k, 1)[0]);
    else if (minLevel === 'A1' && courseUnits.length) out.unshift(courseUnits[0].id);
  }
  return out.length >= 6 ? out : undefined;
}

/**
 * Kurs według programu ucznia: dostępne lekcje w kolejności programu i tematy czekające na napisanie.
 * Gotowe lekcje z postępami, których nowy program nie zawiera, zostają (żeby nie zgubić powtórek).
 */
export function resolveSyllabus(
  syllabus: NonNullable<LearningPlan['syllabus']>,
  courseUnits: Unit[],
  aiUnits: Unit[],
  P: Record<string, CardState>,
  minutes = 60,
): { units: Unit[]; pending: RoadmapTopic[]; sequence: { unit?: Unit; topic?: RoadmapTopic; kept?: boolean }[] } {
  const byId = new Map([...courseUnits, ...aiUnits].map((u) => [u.id, u]));
  const inPlan = new Set(syllabus.map((x) => (typeof x === 'string' ? x : x.id)));
  const studied = (u: Unit) => Object.keys(P).some((id) => id.split(':')[1] === u.id);
  // gotowe lekcje spoza programu z postępami (zwykle poniżej poziomu ucznia): na końcu, tylko dla powtórek
  const kept = courseUnits.filter((u) => !inPlan.has(u.id) && studied(u));
  // lekcji tygodniowo: dzienny limit nowych kart (16 przy 60 min) × 7 dni / ok. 25 kart w lekcji
  const perWeek = Math.max(1, ((minutes / 60) * 16 * 7) / 25);
  const sequence: { unit?: Unit; topic?: RoadmapTopic; kept?: boolean }[] = [];
  // zaczęte lekcje AI spoza obecnego programu (np. z poprzedniego planu) idą na początek ścieżki:
  // to materiał, w którym uczeń właśnie jest, więc nie może wylądować za nienapisanymi tematami
  const carried = aiUnits.filter((u) => !inPlan.has(u.id) && u.id !== 'conv' && studied(u));
  const carriedIds = new Set(carried.map((u) => u.id));
  [...carried.map((u) => u.id), ...syllabus].forEach((x, i) => {
    const week = Math.floor(i / perWeek) + 1;
    const id = typeof x === 'string' ? x : x.id;
    const u = byId.get(id);
    if (u) sequence.push({ unit: { ...u, week } });
    else if (typeof x !== 'string') sequence.push({ topic: { ...x, week } });
  });
  // zaczęte wcześniej lekcje spoza programu: na końcu, tylko żeby nie zgubić ich powtórek
  kept.forEach((u) => sequence.push({ unit: u, kept: true }));
  const extra = aiUnits.filter((u) => !inPlan.has(u.id) && !carriedIds.has(u.id));
  extra.forEach((u) => sequence.push({ unit: u, kept: true }));
  return {
    units: sequence.flatMap((x) => (x.unit ? [x.unit] : [])),
    pending: sequence.flatMap((x) => (x.topic ? [x.topic] : [])),
    sequence,
  };
}

/** Kompletność odpowiedzi na kolejne pytania formularza */
export function profileStepValid(step: string, d: Partial<LearnerProfile>): boolean {
  switch (step) {
    case 'name':
      return !!d.name?.trim();
    case 'goals':
      return !!d.goals?.length;
    case 'description':
      return (d.description?.trim().length ?? 0) >= 10;
    case 'deadline':
      return typeof d.hasDeadline === 'boolean';
    case 'stage':
      return !!d.stage && !!d.deadline && d.deadline >= new Date().toISOString().slice(0, 10);
    case 'level':
      return !!d.level;
    case 'languages':
      return Array.isArray(d.languages) && d.languages.every((l) => !!l.level);
    case 'minutes':
      return !!d.minutes;
    case 'focus':
      return !!d.focus?.length && d.focus.length <= MAX_FOCUS;
    default:
      return false;
  }
}

/**
 * Dzieli program na część już ruszoną (napisane lub zaczęte lekcje — tych przegląd nie zmienia)
 * i dalszą, którą przegląd może ułożyć od nowa.
 */
export function splitSyllabus(syllabus: NonNullable<LearningPlan['syllabus']>, aiUnits: Unit[], P: Record<string, CardState>) {
  const written = new Set(aiUnits.map((u) => u.id));
  const started = new Set(Object.keys(P).map((id) => id.split(':')[1]));
  let last = -1;
  syllabus.forEach((x, i) => {
    const id = typeof x === 'string' ? x : x.id;
    if (written.has(id) || started.has(id)) last = i;
  });
  return { done: syllabus.slice(0, last + 1), rest: syllabus.slice(last + 1) };
}

/** Wynik przeglądu: nowa dalsza część programu (gdy AI podało sensowną), reszta bez zmian */
export function applyReview(
  plan: LearningPlan,
  review: { summary?: unknown; changes?: unknown; upcoming?: unknown },
  base: Unit[],
  aiUnits: Unit[],
  P: Record<string, CardState>,
  minLevel: Unit['level'],
  now = Date.now(),
  /** najmniej lekcji w nowej dalszej części: krótsza odpowiedź AI nie może obciąć programu */
  minTail = 2,
): LearningPlan | null {
  const summary = typeof review.summary === 'string' ? review.summary.trim().slice(0, 600) : '';
  if (!summary) return null;
  const changes = (Array.isArray(review.changes) ? review.changes : []).filter((c): c is string => typeof c === 'string' && !!c.trim()).map((c) => c.trim().slice(0, 200)).slice(0, 5);
  let syllabus = plan.syllabus;
  if (syllabus) {
    const { done } = splitSyllabus(syllabus, aiUnits, P);
    const exclude = new Set(done.map((x) => (typeof x === 'string' ? x : x.id)));
    const tail = sanitizeSyllabus(review.upcoming, base, now, minLevel, { tail: true, exclude });
    if (tail && tail.length >= minTail) syllabus = [...done, ...tail];
  }
  const entry: WeeklyReview = { at: now, summary, changes };
  return { ...plan, syllabus, reviewedAt: now, reviews: [...(plan.reviews ?? []), entry].slice(-8) };
}

/** Ile lekcji powinna mieć dalsza część programu: do terminu (albo pół roku) przy tempie z formularza */
export function lessonsAhead(prof: LearnerProfile, targetDate: string | undefined, now = Date.now()) {
  const perWeek = Math.max(1, ((prof.minutes / 60) * 16 * 7) / 25);
  const end = targetDate ? new Date(targetDate + 'T12:00:00').getTime() : now + 182 * 86_400_000;
  const weeks = Math.max(2, (end - now) / (7 * 86_400_000));
  return Math.max(6, Math.min(24, Math.round(weeks * perWeek)));
}
