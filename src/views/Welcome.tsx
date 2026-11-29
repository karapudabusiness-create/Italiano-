import { LoginForm } from '../components/LoginForm';

/** Ekran startowy dla niezalogowanych: logowanie albo nauka bez konta (tylko na tym urządzeniu) */
export function Welcome({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="welcome">
      <div className="welcome-hero">
        <img className="welcome-logo" src={import.meta.env.BASE_URL + 'logo-white.png'} alt="" width={180} height={180} />
        <h1 className="sr-only">Parliamo</h1>
        <p>Codziennie dawka włoskiego z aktywnym postępem.</p>
      </div>
      <div className="welcome-body">
        <p className="small muted">Zaloguj się, by uzyskać zapis w chmurze i odblokować rozmowy z AI.</p>
        <LoginForm />
        <button className="btn link skip" onClick={onSkip}>
          Kontynuuj bez logowania
        </button>
        <p className="small muted center-text">Bez konta postępy zapisują się tylko lokalnie na urządzeniu, a moduły AI są wyłączone.</p>
        <p className="small muted center-text">
          <a href="/polityka-prywatnosci.html" target="_blank" rel="noreferrer">
            Polityka prywatności
          </a>
        </p>
      </div>
    </div>
  );
}
