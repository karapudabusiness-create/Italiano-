import type { ErrorTag } from './check';
import type { CardState } from './srs';
import type { Unit } from '../content/types';
import type { LearnerProfile, LearningPlan } from './profile';

export type ActivityKind = 'rev' | 'new' | 'ai' | 'quick';

/** Dziennik jednego dnia — zapisywany osobno, żeby historia była lekka i łatwa do analizy */
export interface DayLog {
  day: string; // YYYY-MM-DD (czas lokalny)
  sec: Record<ActivityKind, number>;
  answers: number;
  correct: number;
  newCards: number;
  aiTurns: number;
  errors: Partial<Record<ErrorTag, number>>;
}

export interface Settings {
  goalMin: number; // dzienny cel w minutach
  targetDate: string; // YYYY-MM-DD
  targetKnown: number; // ile kart opanowanych na termin celu
  ttsRate: number;
  showEsHint: boolean;
  voice: 'cloud' | 'device';
  /** głos ElevenLabs w rozmowach z AI (id); brak = pierwszy dostępny */
  elevenVoice?: string;
  /** dawniej wybór ElevenLabs/Google dla treści kursu; nieużywane — wszystko czyta ElevenLabs */
  contentVoice?: 'eleven' | 'google';
  pushMorning: number;
  pushEvening: number;
  /** cele tygodniowe; brak = domyślne wyliczone z celu dziennego */
  weekly?: { minutes: number; days: number; newCards: number };
}

export interface TestResult {
  at: number;
  score: number; // 0..1
  n: number;
}

export interface Mistake {
  id: string; // karta
  given: string;
  expected: string;
  tags: ErrorTag[];
  at: number;
}

export interface Progress {
  v: 1;
  createdAt: number;
  updatedAt: number;
  settings: Settings;
  cards: Record<string, CardState>;
  notesSeen: Record<string, true>;
  recent: number[]; // ostatnie 120 odpowiedzi: 1/0
  tests: TestResult[];
  paceMod?: { until: number; mult: number; reason: string };
  aiUnits: Unit[];
  /** test na start: zrobiony lub pominięty */
  placementDone?: boolean;
  /** zeszyt błędów: ostatnie pomyłki */
  mistakes?: Mistake[];
  /** odpowiedzi z formularza startowego; brak = formularz jeszcze nie wypełniony */
  profile?: LearnerProfile;
  /** program nauki ułożony na podstawie formularza */
  plan?: LearningPlan;
  /** akceptacja polityki prywatności (wersja i kiedy) */
  consent?: { version: string; at: number };
  /** „mimo to ucz się dalej”: dodatkowe nowe karty ponad dzienny limit, tylko na dany dzień */
  bonusNew?: { day: string; n: number };
}

export const DEFAULT_SETTINGS: Settings = {
  goalMin: 60,
  targetDate: '2027-02-15',
  targetKnown: 900,
  ttsRate: 0.95,
  showEsHint: true,
  voice: 'cloud',
  pushMorning: 8,
  pushEvening: 20,
};

export function emptyProgress(now = Date.now()): Progress {
  return {
    v: 1,
    createdAt: now,
    updatedAt: now,
    settings: { ...DEFAULT_SETTINGS },
    cards: {},
    notesSeen: {},
    recent: [],
    tests: [],
    aiUnits: [],
  };
}

export function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${dd}`;
}

export function emptyDay(day = dayKey()): DayLog {
  return { day, sec: { rev: 0, new: 0, ai: 0, quick: 0 }, answers: 0, correct: 0, newCards: 0, aiTurns: 0, errors: {} };
}

export function totalSec(d?: DayLog) {
  if (!d) return 0;
  return d.sec.rev + d.sec.new + d.sec.ai + d.sec.quick;
}

/** Seria = kolejne dni z co najmniej 15 minutami nauki (dzisiaj liczy się, jeśli już jest próg) */
export function streak(logs: Record<string, DayLog>, today = new Date()) {
  let n = 0;
  const d = new Date(today);
  if (totalSec(logs[dayKey(d)]) < 15 * 60) d.setDate(d.getDate() - 1);
  for (;;) {
    if (totalSec(logs[dayKey(d)]) >= 15 * 60) {
      n++;
      d.setDate(d.getDate() - 1);
    } else break;
  }
  return n;
}

/**
 * Scalanie dwóch wersji postępu (np. telefon i laptop) karta po karcie:
 * dla każdej karty wygrywa wersja z późniejszą powtórką, listy łączymy, ustawienia z nowszego dokumentu.
 */
export function mergeProgress(a: Progress, b: Progress): Progress {
  const newer = a.updatedAt >= b.updatedAt ? a : b;
  const older = newer === a ? b : a;
  const cards = { ...older.cards };
  for (const [id, st] of Object.entries(newer.cards)) {
    const o = cards[id];
    if (!o || st.last > o.last || (st.last === o.last && st.reps >= o.reps)) cards[id] = st;
  }
  const tests = [...older.tests, ...newer.tests]
    .filter((t, i, arr) => arr.findIndex((x) => x.at === t.at) === i)
    .sort((x, y) => x.at - y.at)
    .slice(-30);
  const units = new Map(older.aiUnits.map((u) => [u.id, u]));
  for (const u of newer.aiUnits) {
    const o = units.get(u.id);
    // jednostka "Z rozmów" rośnie na obu urządzeniach — łączymy słowa
    if (o && u.id === 'conv') {
      const have = new Set((u.items ?? []).map((r) => r[0]));
      units.set(u.id, { ...u, items: [...(u.items ?? []), ...(o.items ?? []).filter((r) => !have.has(r[0]))] });
    } else units.set(u.id, u);
  }
  return {
    ...newer,
    createdAt: Math.min(a.createdAt, b.createdAt),
    updatedAt: Math.max(a.updatedAt, b.updatedAt),
    cards,
    notesSeen: { ...older.notesSeen, ...newer.notesSeen },
    tests,
    aiUnits: [...units.values()],
    placementDone: a.placementDone || b.placementDone,
    // profil i plan wygrywają według czasu wypełnienia, nie czasu ostatniej zmiany dokumentu
    profile: (a.profile?.at ?? 0) >= (b.profile?.at ?? 0) ? a.profile ?? b.profile : b.profile,
    plan: (a.plan?.at ?? 0) >= (b.plan?.at ?? 0) ? a.plan ?? b.plan : b.plan,
    consent: (a.consent?.at ?? 0) >= (b.consent?.at ?? 0) ? a.consent ?? b.consent : b.consent,
    settings: (a.profile?.at ?? 0) !== (b.profile?.at ?? 0) ? ((a.profile?.at ?? 0) > (b.profile?.at ?? 0) ? a.settings : b.settings) : newer.settings,
    mistakes: [...(older.mistakes ?? []), ...(newer.mistakes ?? [])]
      .filter((m, i, arr) => arr.findIndex((x) => x.at === m.at && x.id === m.id) === i)
      .sort((x, y) => x.at - y.at)
      .slice(-150),
  };
}
