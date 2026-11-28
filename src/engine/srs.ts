/**
 * Powtórki w rozłożeniu w czasie, uproszczony model w stylu FSRS:
 * - stabilność S (dni): po S dniach szansa przypomnienia spada do ~90%,
 * - trudność D (1–10): rośnie przy błędach i spowalnia wzrost S.
 * Ocena: 1 = źle, 2 = z trudem (akcent / literówka / wolno), 3 = dobrze, 4 = łatwo.
 */
export type Rating = 1 | 2 | 3 | 4;

export interface CardState {
  s: number; // stabilność w dniach
  d: number; // trudność 1..10
  due: number; // timestamp ms
  last: number; // ostatnia powtórka (ms)
  stage: number; // szczebel drabiny ćwiczeń 0..5
  reps: number;
  lapses: number;
  seen: number; // timestamp pierwszego wprowadzenia
}

const DAY = 86_400_000;
const INITIAL_S: Record<Rating, number> = { 1: 0.15, 2: 0.6, 3: 1.5, 4: 3.5 };
export const TARGET_RETENTION = 0.9;

export function retrievability(st: CardState, now: number) {
  const t = Math.max(0, (now - st.last) / DAY);
  return Math.pow(1 + t / (9 * st.s), -1);
}

export function newCardState(now: number): CardState {
  return { s: 0, d: 5, due: now, last: now, stage: 0, reps: 0, lapses: 0, seen: now };
}

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export function review(prev: CardState, rating: Rating, now: number): CardState {
  const st = { ...prev };
  if (st.reps === 0 || st.s === 0) {
    st.s = INITIAL_S[rating];
    st.d = clamp(5 - (rating - 3) * 1.2, 1, 10);
  } else {
    const r = retrievability(st, now);
    st.d = clamp(st.d - (rating - 3) * 0.6, 1, 10);
    if (rating === 1) {
      st.lapses += 1;
      st.s = Math.max(0.1, st.s * 0.25 * Math.pow(11 - st.d, 0.2));
    } else {
      const mod = rating === 2 ? 0.5 : rating === 4 ? 1.4 : 1;
      // wzrost tym większy, im bardziej już zapominałeś (niska R) i im łatwiejsza karta
      const growth = 1 + 3 * ((11 - st.d) / 10) * Math.pow(st.s, -0.15) * (Math.exp((1 - r) * 2.2) - 0.6) * mod;
      st.s = st.s * Math.max(1.1, growth);
    }
  }
  st.s = clamp(st.s, 0.1, 365);
  st.reps += 1;
  st.last = now;
  // przy docelowej retencji 0,9 interwał ≈ S
  const intervalDays = rating === 1 ? 0 : st.s;
  st.due = now + (rating === 1 ? 10 * 60_000 : intervalDays * DAY);
  st.stage = rating === 1 ? Math.max(1, st.stage - 1) : Math.min(5, st.stage + 1);
  return st;
}

export function isDue(st: CardState, now: number) {
  return st.reps > 0 && st.due <= now;
}

/** "Opanowane" = umiesz to wyprodukować (szczebel ≥ 3) i pamiętasz co najmniej kilka dni */
export function isKnown(st: CardState | undefined) {
  return !!st && st.stage >= 3 && st.s >= 3;
}
