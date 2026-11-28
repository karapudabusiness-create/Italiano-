import type { Card } from './catalog';
import type { Unit, RoadmapTopic } from '../content/types';
import type { DayLog, Progress } from './progress';
import { dayKey, totalSec } from './progress';
import { isKnown } from './srs';

export const LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;
export type Level = (typeof LEVELS)[number];

/** Średnia liczba kart w lekcji, której AI jeszcze nie wygenerowało (do szacunku całości poziomu) */
const CARDS_PER_TOPIC = 30;

export interface LevelEstimate {
  current: Level | 'start';
  next: Level;
  /** opanowanie poziomu next: 0..1 */
  progress: number;
  perLevel: { level: Level; known: number; total: number; share: number }[];
}

/**
 * Szacowany poziom: poziom uznajemy za osiągnięty, gdy opanowane jest ≥ 70% jego materiału
 * (łącznie z tematami z planu, których jeszcze nie wygenerowano).
 */
export function estimateLevel(units: Unit[], pending: RoadmapTopic[], cards: Map<string, Card>, P: Progress['cards']): LevelEstimate {
  const unitLevel = new Map(units.map((u) => [u.id, u.level]));
  const perLevel = LEVELS.map((level) => {
    const ids = [...cards.values()].filter((c) => unitLevel.get(c.unit) === level).map((c) => c.id);
    const known = ids.filter((id) => isKnown(P[id])).length;
    const total = ids.length + pending.filter((t) => t.level === level).length * CARDS_PER_TOPIC;
    return { level, known, total, share: total ? known / total : 0 };
  });
  let current: Level | 'start' = 'start';
  for (const l of perLevel) {
    if (l.total && l.share >= 0.7) current = l.level;
    else break;
  }
  const idx = current === 'start' ? 0 : Math.min(LEVELS.length - 1, LEVELS.indexOf(current) + 1);
  const next = LEVELS[idx];
  return { current, next, progress: perLevel[idx].share / 0.7 > 1 ? 1 : perLevel[idx].share / 0.7, perLevel };
}

/** Poniedziałek tygodnia zawierającego dany dzień */
export function weekStart(d = new Date()) {
  const x = new Date(d);
  x.setHours(12, 0, 0, 0);
  const dow = (x.getDay() + 6) % 7; // pon = 0
  x.setDate(x.getDate() - dow);
  return x;
}

export interface WeekStat {
  start: string; // YYYY-MM-DD (poniedziałek)
  label: string;
  minutes: number;
  activeDays: number; // dni z ≥ 15 min
  newCards: number;
  accuracy: number | null;
}

export function weeklyStats(logs: Record<string, DayLog>, weeks = 8, now = new Date()): WeekStat[] {
  const out: WeekStat[] = [];
  const start0 = weekStart(now);
  for (let w = weeks - 1; w >= 0; w--) {
    const s = new Date(start0);
    s.setDate(s.getDate() - w * 7);
    let minutes = 0,
      activeDays = 0,
      newCards = 0,
      answers = 0,
      correct = 0;
    for (let i = 0; i < 7; i++) {
      const d = new Date(s);
      d.setDate(d.getDate() + i);
      const l = logs[dayKey(d)];
      if (!l) continue;
      const m = totalSec(l) / 60;
      minutes += m;
      if (m >= 15) activeDays++;
      newCards += l.newCards;
      answers += l.answers;
      correct += l.correct;
    }
    out.push({
      start: dayKey(s),
      label: s.toLocaleDateString('pl-PL', { day: 'numeric', month: 'numeric' }),
      minutes: Math.round(minutes),
      activeDays,
      newCards,
      accuracy: answers ? correct / answers : null,
    });
  }
  return out;
}

export interface WeeklyGoals {
  minutes: number;
  days: number;
  newCards: number;
}

export function defaultWeeklyGoals(goalMin: number): WeeklyGoals {
  return { minutes: goalMin * 6, days: 6, newCards: Math.round((goalMin / 60) * 90) };
}
