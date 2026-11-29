import { useSyncExternalStore } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';
import type { ActivityKind, DayLog, Progress } from '../engine/progress';
import { dayKey, emptyDay, emptyProgress, mergeProgress, DEFAULT_SETTINGS } from '../engine/progress';
import type { ErrorTag } from '../engine/check';

/**
 * Stan aplikacji: działa offline (localStorage), a po zalogowaniu
 * synchronizuje się z Supabase (tabele progress i day_logs).
 * Konflikty: dokument postępu — wygrywa nowszy; dzienniki — scalane pole po polu (max).
 */
export interface AppState {
  progress: Progress;
  logs: Record<string, DayLog>;
  session: Session | null;
  /** czy już wiemy, czy użytkownik jest zalogowany (żeby nie mignął ekran logowania) */
  authReady: boolean;
  /** czy pobrano już dane z chmury dla zalogowanego użytkownika (formularz startowy czeka na to) */
  pulled: boolean;
  sync: 'offline' | 'syncing' | 'ok' | 'error' | 'local';
  syncError?: string;
}

const LS_P = 'italiano.progress.v1';
const LS_L = 'italiano.logs.v1';

function load<T>(k: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(k);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function hydrate(p: Progress): Progress {
  const base = emptyProgress(p.createdAt);
  return { ...base, ...p, settings: { ...DEFAULT_SETTINGS, ...(p.settings ?? {}) }, aiUnits: p.aiUnits ?? [] };
}

let state: AppState = {
  progress: hydrate(load<Progress>(LS_P, emptyProgress())),
  logs: load<Record<string, DayLog>>(LS_L, {}),
  session: null,
  authReady: !supabase,
  pulled: false,
  sync: supabase ? 'offline' : 'local',
};

const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function getState() {
  return state;
}

export function useApp<T>(sel: (s: AppState) => T): T {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => sel(state),
  );
}

function set(patch: Partial<AppState>) {
  state = { ...state, ...patch };
  emit();
}

// ---------- zapisy ----------
const dirtyDays = new Set<string>();
let progressDirty = false;
let saveTimer: number | undefined;

function persistLocal() {
  try {
    localStorage.setItem(LS_P, JSON.stringify(state.progress));
    localStorage.setItem(LS_L, JSON.stringify(state.logs));
  } catch {
    /* brak miejsca lub tryb prywatny — chmura nadal działa */
  }
}

function scheduleSave() {
  persistLocal();
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => void pushCloud(), 2500);
}

export function updateProgress(fn: (p: Progress) => Progress | void) {
  const draft = structuredClone(state.progress);
  const res = fn(draft) ?? draft;
  res.updatedAt = Date.now();
  progressDirty = true;
  set({ progress: res });
  scheduleSave();
}

export function updateToday(fn: (d: DayLog) => void) {
  const k = dayKey();
  const d = structuredClone(state.logs[k] ?? emptyDay(k));
  fn(d);
  dirtyDays.add(k);
  set({ logs: { ...state.logs, [k]: d } });
  scheduleSave();
}

// ---------- licznik aktywnego czasu ----------
// Liczymy tylko czas między interakcjami krótszymi niż 90 s, więc odejście od telefonu nie nabija minut.
let lastAct = 0;
let lastKind: ActivityKind = 'rev';
export function activity(kind: ActivityKind) {
  const now = Date.now();
  const gap = (now - lastAct) / 1000;
  if (lastAct && gap < 90 && kind === lastKind) {
    updateToday((d) => {
      d.sec[kind] += Math.round(gap);
    });
  }
  lastAct = now;
  lastKind = kind;
}
export function resetActivity() {
  lastAct = 0;
}

export function recordAnswer(ok: boolean, tags: ErrorTag[]) {
  updateToday((d) => {
    d.answers++;
    if (ok) d.correct++;
    for (const t of tags) if (!ok || t === 'akcent' || t === 'rodzajnik') d.errors[t] = (d.errors[t] ?? 0) + 1;
  });
  updateProgress((p) => {
    p.recent = [...p.recent, ok ? 1 : 0].slice(-120);
  });
}

// ---------- chmura ----------
async function pushCloud() {
  if (!supabase || !state.session) return;
  const uid = state.session.user.id;
  set({ sync: 'syncing' });
  try {
    if (progressDirty) {
      progressDirty = false;
      // przed zapisem scalamy z wersją w chmurze, żeby nie nadpisać postępów z innego urządzenia
      const { data: remote } = await supabase.from('progress').select('data').eq('user_id', uid).maybeSingle();
      if (remote?.data) {
        const merged = mergeProgress(state.progress, hydrate(remote.data as Progress));
        if (JSON.stringify(merged.cards) !== JSON.stringify(state.progress.cards) || merged.aiUnits.length !== state.progress.aiUnits.length) {
          set({ progress: merged });
          persistLocal();
        } else state = { ...state, progress: { ...state.progress, updatedAt: merged.updatedAt } };
      }
      const { error } = await supabase
        .from('progress')
        .upsert({ user_id: uid, data: state.progress, updated_at: new Date(state.progress.updatedAt).toISOString() });
      if (error) throw error;
    }
    if (dirtyDays.size) {
      const rows = [...dirtyDays].map((day) => ({ user_id: uid, day, data: state.logs[day] }));
      dirtyDays.clear();
      const { error } = await supabase.from('day_logs').upsert(rows);
      if (error) throw error;
    }
    set({ sync: 'ok', syncError: undefined });
  } catch (e) {
    progressDirty = true;
    set({ sync: 'error', syncError: e instanceof Error ? e.message : String(e) });
  }
}

function mergeDay(a: DayLog | undefined, b: DayLog | undefined): DayLog {
  if (!a) return b!;
  if (!b) return a;
  const m = (x: number, y: number) => Math.max(x, y);
  const errors = { ...a.errors };
  for (const [k, v] of Object.entries(b.errors)) errors[k as ErrorTag] = m(errors[k as ErrorTag] ?? 0, v ?? 0);
  return {
    day: a.day,
    sec: { rev: m(a.sec.rev, b.sec.rev), new: m(a.sec.new, b.sec.new), ai: m(a.sec.ai, b.sec.ai), quick: m(a.sec.quick, b.sec.quick) },
    answers: m(a.answers, b.answers),
    correct: m(a.correct, b.correct),
    newCards: m(a.newCards, b.newCards),
    aiTurns: m(a.aiTurns, b.aiTurns),
    errors,
  };
}

export async function pullCloud() {
  if (!supabase || !state.session) return;
  const uid = state.session.user.id;
  set({ sync: 'syncing' });
  try {
    const [{ data: prog, error: e1 }, { data: days, error: e2 }] = await Promise.all([
      supabase.from('progress').select('data, updated_at').eq('user_id', uid).maybeSingle(),
      supabase.from('day_logs').select('day, data').eq('user_id', uid).order('day', { ascending: false }).limit(400),
    ]);
    if (e1) throw e1;
    if (e2) throw e2;
    let progress = state.progress;
    if (prog?.data) {
      const remote = hydrate(prog.data as Progress);
      progress = mergeProgress(progress, remote);
      if (JSON.stringify(progress) !== JSON.stringify(remote)) progressDirty = true;
    } else progressDirty = true; // pierwsze logowanie: wysyłamy to, co jest lokalnie
    const logs = { ...state.logs };
    for (const row of days ?? []) {
      const k = row.day as string;
      const merged = mergeDay(logs[k], row.data as DayLog);
      if (JSON.stringify(merged) !== JSON.stringify(row.data)) dirtyDays.add(k);
      logs[k] = merged;
    }
    for (const k of Object.keys(logs)) if (!(days ?? []).some((r) => r.day === k)) dirtyDays.add(k);
    set({ progress, logs, sync: 'ok', pulled: true });
    persistLocal();
    if (progressDirty || dirtyDays.size) await pushCloud();
  } catch (e) {
    set({ sync: 'error', syncError: e instanceof Error ? e.message : String(e), pulled: true });
  }
}

export async function initAuth() {
  if (!supabase) return;
  const { data } = await supabase.auth.getSession().catch(() => ({ data: { session: null } }));
  set({ session: data.session, authReady: true });
  if (data.session) void pullCloud();
  supabase.auth.onAuthStateChange((_ev, session) => {
    const was = state.session?.user.id;
    const changed = !!session && session.user.id !== was;
    set({ session, sync: session ? state.sync : 'offline', ...(changed ? { pulled: false } : {}) });
    if (changed) void pullCloud();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void pushCloud();
    else if (state.session) void pullCloud();
  });
}

export function exportBackup() {
  return JSON.stringify({ progress: state.progress, logs: state.logs });
}

export function importBackup(raw: string) {
  const parsed = JSON.parse(raw) as { progress: Progress; logs: Record<string, DayLog> };
  if (!parsed.progress?.cards) throw new Error('To nie wygląda na kopię zapasową aplikacji.');
  progressDirty = true;
  Object.keys(parsed.logs ?? {}).forEach((k) => dirtyDays.add(k));
  set({ progress: { ...hydrate(parsed.progress), updatedAt: Date.now() }, logs: parsed.logs ?? {} });
  scheduleSave();
}
