import { supabase } from './supabase';
import { disablePush } from './push';

/**
 * Usuwa konto użytkownika i wszystkie jego dane (na serwerze i na tym urządzeniu),
 * a potem przeładowuje aplikację na ekran logowania.
 */
export async function deleteAccount() {
  if (!supabase) throw new Error('Chmura nie jest skonfigurowana.');
  await disablePush().catch(() => {});
  const { data, error } = await supabase.functions.invoke<{ ok?: boolean; error?: string }>('account', {
    body: { action: 'delete', confirm: 'USUŃ' },
  });
  if (error || !data?.ok) {
    let msg = data?.error ?? error?.message ?? 'Nie udało się usunąć konta.';
    try {
      const ctx = (error as { context?: Response } | null)?.context;
      if (ctx) msg = ((await ctx.json()) as { error?: string }).error ?? msg;
    } catch {
      /* zostaje ogólny komunikat */
    }
    throw new Error(msg);
  }
  // dane lokalne: postępy, cache nagrań, sesja logowania
  try {
    Object.keys(localStorage)
      .filter((k) => k.startsWith('italiano.') || k.startsWith('sb-'))
      .forEach((k) => localStorage.removeItem(k));
    sessionStorage.clear();
  } catch {
    /* tryb prywatny */
  }
  await supabase.auth.signOut({ scope: 'local' }).catch(() => {});
  location.replace(import.meta.env.BASE_URL);
}
