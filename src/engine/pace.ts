import { isDue, isKnown } from './srs';
import type { DayLog, Progress } from './progress';
import { dayKey } from './progress';
import type { ErrorTag } from './check';

export interface Pace {
  quota: number; // ile nowych kart dziś łącznie
  left: number; // ile jeszcze można wprowadzić dziś
  due: number;
  accuracy: number | null;
  known: number;
  daysLeft: number;
  projected: number;
  onTrack: boolean;
  hasData: boolean;
  reason: string;
  /** limit nowych kart obniżony przez słabsze wyniki albo sporo powtórek */
  slowed: boolean;
  /** za dużo zaległych powtórek: dziś bez nowych kart */
  blockedByReviews: boolean;
}

const DAY = 86_400_000;

export function accuracy(recent: number[]) {
  if (recent.length < 20) return null;
  return recent.reduce((a, b) => a + b, 0) / recent.length;
}

/**
 * Adaptacja tempa: dzienny limit nowych kart zależy od skuteczności,
 * zaległych powtórek, wyniku testu tygodniowego i od tego, czy prognoza dogania cel.
 */
export function computePace(p: Progress, logs: Record<string, DayLog>, now = Date.now()): Pace {
  const states = Object.values(p.cards);
  const due = states.filter((s) => isDue(s, now)).length;
  const known = states.filter(isKnown).length;
  const acc = accuracy(p.recent);

  const target = new Date(p.settings.targetDate + 'T12:00:00').getTime();
  const daysLeft = Math.max(0, Math.ceil((target - now) / DAY));

  // średnie tempo opanowywania z ostatnich 7 dni (karty wprowadzone ≈ przyszłe opanowane)
  let introduced7 = 0;
  for (let i = 0; i < 7; i++) introduced7 += logs[dayKey(new Date(now - i * DAY))]?.newCards ?? 0;
  const perDay = introduced7 / 7;
  const projected = Math.round(known + perDay * 0.85 * daysLeft + (states.length - known) * 0.7);
  const hasData = introduced7 > 0;
  const onTrack = !hasData || projected >= p.settings.targetKnown;

  const base = Math.round((p.settings.goalMin / 60) * 16);
  let mult = 1;
  let reason = 'Standardowe tempo.';

  if (due > 150) {
    mult = 0;
    reason = `Masz ${due} zaległych powtórek. Najpierw je odrób, nowe karty wrócą jutro.`;
  } else if (acc !== null && acc < 0.75) {
    mult = 0.4;
    reason = `Skuteczność ${Math.round(acc * 100)}% to za mało. Zwalniam, żeby utrwalić materiał.`;
  } else if (acc !== null && acc < 0.83) {
    mult = 0.7;
    reason = `Skuteczność ${Math.round(acc * 100)}%. Nieco mniej nowych kart, więcej powtórek.`;
  } else if (due > 80) {
    mult = 0.6;
    reason = `Sporo powtórek (${due}). Ograniczam nowe karty.`;
  } else if (acc !== null && acc >= 0.92 && due < 40) {
    mult = 1.5;
    reason = `Skuteczność ${Math.round(acc * 100)}%. Idzie Ci świetnie, więc przyspieszam.`;
  } else if (acc !== null) {
    reason = `Skuteczność ${Math.round(acc * 100)}%, tempo bez zmian.`;
  } else {
    reason = 'Na start standardowe tempo. Dopasuję je po pierwszych 20 odpowiedziach.';
  }
  if (mult > 0 && !onTrack && (acc ?? 0.88) >= 0.85 && daysLeft > 0) {
    mult *= 1.2;
    reason += ' Prognoza jest poniżej celu, więc dokładam nowych kart.';
  }
  if (p.paceMod && p.paceMod.until > now && mult > 0) {
    mult *= p.paceMod.mult;
    reason += ' ' + p.paceMod.reason;
  }
  const bonus = p.bonusNew?.day === dayKey(new Date(now)) ? p.bonusNew.n : 0;
  const quota = Math.round(base * mult) + bonus;
  const today = logs[dayKey(new Date(now))];
  const left = Math.max(0, quota - (today?.newCards ?? 0));
  return { quota, left, due, accuracy: acc, known, daysLeft, projected, onTrack, hasData, reason, slowed: mult > 0 && mult < 1, blockedByReviews: mult === 0 };
}

/** Najczęstsze typy błędów z ostatnich 14 dni */
export function weakTags(logs: Record<string, DayLog>, now = Date.now()): [ErrorTag, number][] {
  const sum: Partial<Record<ErrorTag, number>> = {};
  for (let i = 0; i < 14; i++) {
    const l = logs[dayKey(new Date(now - i * DAY))];
    if (!l) continue;
    for (const [k, v] of Object.entries(l.errors)) sum[k as ErrorTag] = (sum[k as ErrorTag] ?? 0) + (v ?? 0);
  }
  return (Object.entries(sum) as [ErrorTag, number][]).sort((a, b) => b[1] - a[1]);
}
