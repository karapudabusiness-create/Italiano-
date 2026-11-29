import type { Progress } from './progress';
import type { Unit } from '../content/types';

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

/** Program nauki ułożony przez AI na podstawie odpowiedzi */
export interface LearningPlan {
  at: number;
  /** 2–3 zdania do ucznia: jak będzie wyglądała nauka */
  summary: string;
  /** opis ucznia dołączany do wszystkich promptów AI */
  note: string;
  milestones: { title: string; by: string }[];
  /** sytuacje do rozmów na żywo, po polsku */
  scenarios: string[];
  /** ułożone przez AI lokalnie (bez sieci), gdy AI było niedostępne */
  fallback?: boolean;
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
  return units.map((u) => (u.bridge || u.ff ? { ...u, bridge: undefined, ff: undefined } : u));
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
  // osoba zaczynająca od zera nie potrzebuje testu na start
  if (prof.level === 'a0') p.placementDone = true;
}

/** Plan bez AI: gdy nie ma połączenia albo AI zawiedzie, użytkownik i tak dostaje sensowny start */
export function fallbackPlan(prof: LearnerProfile, now = Date.now()): LearningPlan {
  const stage = STAGES.find((s) => s.id === prof.stage);
  const goals = prof.goals.join(', ').toLowerCase() || 'nauka dla siebie';
  const by = prof.hasDeadline && prof.deadline ? prof.deadline : addDays(new Date(now), 180);
  return {
    at: now,
    fallback: true,
    summary: `Uczysz się ${prof.minutes} minut dziennie z naciskiem na: ${prof.focus.map((f) => FOCUS.find((x) => x.id === f)?.label.toLowerCase()).join(' i ')}. Zaczynamy od podstaw codziennych sytuacji, a tempo dopasuje się do Twoich wyników.`,
    note: `Cel nauki: ${goals}.${stage ? ` Chce osiągnąć etap „${stage.label}” (${stage.badge})${prof.deadline ? ` do ${prof.deadline}` : ''}.` : ''} Opis ucznia: ${prof.description}`,
    milestones: [{ title: stage ? `${stage.label} (${stage.badge})` : 'Pierwsze swobodne rozmowy', by }],
    scenarios: [],
  };
}

/** Sprawdza i porządkuje plan zwrócony przez AI */
export function sanitizePlan(raw: Partial<LearningPlan> | null | undefined, prof: LearnerProfile, now = Date.now()): LearningPlan {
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
  return { at: now, summary, note, milestones: milestones.length ? milestones : fb.milestones, scenarios };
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
