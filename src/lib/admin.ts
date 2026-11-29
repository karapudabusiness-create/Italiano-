import { useEffect, useState } from 'react';
import { supabase } from './supabase';
import { useApp } from './store';

export interface AdminUser {
  email: string;
  provider: string | null;
  created_at: string;
  last_sign_in_at: string | null;
  introduced: number;
  known: number;
  last_test: number | null;
  last_active: string | null;
  minutes7: number;
  minutes_total: number;
  days7: number;
  ai7: number;
  push: boolean;
}

export interface AdminStats {
  generated_at: string;
  totals: {
    accounts: number;
    signups7: number;
    active7: number;
    active30: number;
    minutes7: number;
    answers7: number;
    accuracy7: number | null;
    ai7: number;
    push: number;
  };
  daily: { day: string; active: number; minutes: number; signups: number }[];
  users: AdminUser[];
}

/**
 * Czy zalogowany użytkownik jest administratorem — rozstrzyga serwer (funkcja is_admin w bazie).
 * Interfejs tylko ukrywa wejście do panelu; same dane chroni funkcja admin_stats.
 */
export function useIsAdmin() {
  const session = useApp((s) => s.session);
  const [admin, setAdmin] = useState(false);
  useEffect(() => {
    let alive = true;
    if (!supabase || !session) {
      setAdmin(false);
      return;
    }
    void supabase.rpc('is_admin').then(({ data, error }) => {
      if (alive) setAdmin(!error && data === true);
    });
    return () => {
      alive = false;
    };
  }, [session]);
  return admin;
}

export async function fetchAdminStats(): Promise<AdminStats> {
  if (!supabase) throw new Error('Chmura nie jest skonfigurowana.');
  const { data, error } = await supabase.rpc('admin_stats');
  if (error) throw new Error(error.code === '42501' || /forbidden/.test(error.message) ? 'Brak dostępu.' : error.message);
  return data as AdminStats;
}

export interface AdminVisits {
  today: number;
  visitors7: number;
  visitors30: number;
  opens7: number;
  guests7: number;
  daily: { day: string; visitors: number; opens: number }[];
}

/** Odwiedziny aplikacji (unikalne urządzenia i otwarcia) — tylko dla administratora */
export async function fetchAdminVisits(): Promise<AdminVisits> {
  if (!supabase) throw new Error('Chmura nie jest skonfigurowana.');
  const { data, error } = await supabase.rpc('admin_visits');
  if (error) throw new Error(error.code === '42501' || /forbidden/.test(error.message) ? 'Brak dostępu.' : error.message);
  return data as AdminVisits;
}
