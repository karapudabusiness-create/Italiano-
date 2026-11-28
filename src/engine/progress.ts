import type { ErrorTag } from './check';
import type { CardState } from './srs';
import type { Unit } from '../content/types';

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
  targetKnown: number; // ile kart opanowanych na dzień wyjazdu
  ttsRate: number;
  showEsHint: boolean;
}

export interface TestResult {
  at: number;
  score: number; // 0..1
  n: number;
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
}

export const DEFAULT_SETTINGS: Settings = {
  goalMin: 60,
  targetDate: '2027-02-15',
  targetKnown: 900,
  ttsRate: 0.95,
  showEsHint: true,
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
