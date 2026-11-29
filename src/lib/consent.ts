import { supabase } from './supabase';
import { getState, updateProgress } from './store';

/** Wersja polityki prywatności; zmiana wersji = ponowna prośba o akceptację */
export const PRIVACY_VERSION = '2026-11-29';
export const PRIVACY_URL = '/polityka-prywatnosci.html';
export const MIN_AGE = 16;

export const needsConsent = () => getState().progress.consent?.version !== PRIVACY_VERSION;

/** zgoda zaznaczona na ekranie logowania: zapisujemy ją, gdy już wiadomo, czyje to konto */
const PENDING = 'italiano.consent.pending';
export function markConsentPending(on: boolean) {
  try {
    if (on) localStorage.setItem(PENDING, PRIVACY_VERSION);
    else localStorage.removeItem(PENDING);
  } catch {
    /* tryb prywatny */
  }
}
export function consentPending() {
  try {
    return localStorage.getItem(PENDING) === PRIVACY_VERSION;
  } catch {
    return false;
  }
}

/** Zapis akceptacji: w postępach (synchronizowanych) i w osobnym rejestrze zgód na serwerze */
export async function acceptPrivacy() {
  const at = Date.now();
  updateProgress((p) => {
    p.consent = { version: PRIVACY_VERSION, at };
  });
  markConsentPending(false);
  if (supabase && getState().session) {
    await supabase
      .from('consents')
      .insert({ version: PRIVACY_VERSION, age_confirmed: true })
      .then(
        () => undefined,
        () => undefined,
      );
  }
}
