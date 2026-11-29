import { useState } from 'react';
import { LoginForm } from '../components/LoginForm';
import { MIN_AGE, PRIVACY_URL, PRIVACY_VERSION, consentPending, markConsentPending } from '../lib/consent';
import { getState } from '../lib/store';

/** Ekran startowy dla niezalogowanych: logowanie albo nauka bez konta (tylko na tym urządzeniu) */
export function Welcome({ onSkip }: { onSkip: () => void }) {
  // zgoda już raz zaznaczona na tym urządzeniu nie wymaga ponownego klikania
  const [ok, setOk] = useState(() => consentPending() || getState().progress.consent?.version === PRIVACY_VERSION);
  return (
    <div className="welcome">
      <div className="welcome-hero">
        <img className="welcome-logo" src={import.meta.env.BASE_URL + 'logo-white.png'} alt="" width={180} height={180} />
        <h1 className="sr-only">Parliamo</h1>
        <p>Codziennie dawka włoskiego z aktywnym postępem.</p>
      </div>
      <div className="welcome-body">
        <p className="small muted">Zaloguj się, by uzyskać zapis w chmurze i odblokować rozmowy z AI.</p>
        <label className="consent-mini">
          <input
            type="checkbox"
            checked={ok}
            onChange={(e) => {
              setOk(e.target.checked);
              markConsentPending(e.target.checked);
            }}
          />
          <span>
            Akceptuję{' '}
            <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
              politykę prywatności
            </a>{' '}
            i mam ukończone {MIN_AGE} lat.
          </span>
        </label>
        <LoginForm locked={!ok} />
        <button className="btn link skip" onClick={onSkip} disabled={!ok}>
          Kontynuuj bez logowania
        </button>
        <p className="small muted center-text">Bez konta postępy zapisują się tylko lokalnie na urządzeniu, a moduły AI są wyłączone.</p>

      </div>
    </div>
  );
}
