import { useState } from 'react';
import { MIN_AGE, PRIVACY_URL, acceptPrivacy } from '../lib/consent';
import { supabase } from '../lib/supabase';
import { useApp } from '../lib/store';

/** Zgoda na politykę prywatności przed pierwszym korzystaniem (i po każdej istotnej zmianie polityki) */
export function Consent() {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const session = useApp((s) => s.session);
  return (
    <div className="consent">
      <div className="consent-box">
        <p className="onb-eyebrow">Prywatność</p>
        <h1 className="onb-title">Zanim zaczniemy</h1>
        <p className="onb-help">Parliamo zapisuje tylko to, co jest potrzebne do prowadzenia Twojego kursu.</p>
        <ul className="consent-list">
          <li>
            <b>Co zapisujemy:</b> e-mail do logowania, odpowiedzi z formularza startowego i Twoje postępy w nauce.
          </li>
          <li>
            <b>Komu to przekazujemy:</b> firmom, które obsługują dla nas bazę danych, AI (Claude) i głos (ElevenLabs: wymowa oraz zamiana Twoich wypowiedzi głosowych na tekst; nagrań nie przechowujemy). Nie sprzedajemy danych i nie ma reklam.
          </li>
          <li>
            <b>Twoja kontrola:</b> w Ustawieniach pobierzesz kopię danych albo usuniesz konto razem ze wszystkimi danymi.
          </li>
        </ul>
        <a className="consent-link" href={PRIVACY_URL} target="_blank" rel="noreferrer">
          Przeczytaj pełną politykę prywatności
        </a>
        <label className="consent-check">
          <input type="checkbox" checked={ok} onChange={(e) => setOk(e.target.checked)} />
          <span>
            Akceptuję politykę prywatności i potwierdzam, że mam ukończone {MIN_AGE} lat.
          </span>
        </label>
        <button
          className="btn primary consent-btn"
          disabled={!ok || busy}
          onClick={async () => {
            setBusy(true);
            await acceptPrivacy();
          }}
        >
          Akceptuję i przechodzę dalej
        </button>
        {session && supabase && (
          <button className="btn link" onClick={() => void supabase!.auth.signOut()}>
            Nie akceptuję, wyloguj mnie
          </button>
        )}
      </div>
    </div>
  );
}
