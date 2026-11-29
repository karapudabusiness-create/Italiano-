import { supabase } from './supabase';

let logged = false;

/** Jedno otwarcie aplikacji = jeden wpis do statystyk odwiedzin (losowy identyfikator urządzenia, bez danych osobowych) */
export function logVisit() {
  if (logged || !supabase || navigator.webdriver) return;
  logged = true;
  let id = '';
  try {
    id = localStorage.getItem('italiano.visitor') ?? '';
    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem('italiano.visitor', id);
    }
  } catch {
    return;
  }
  void supabase.rpc('log_visit', { p_visitor: id }).then(
    () => undefined,
    () => undefined,
  );
}
