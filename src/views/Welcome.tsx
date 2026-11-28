import { LoginForm } from '../components/LoginForm';

/** Ekran startowy dla niezalogowanych: logowanie albo nauka bez konta (tylko na tym urządzeniu) */
export function Welcome({ onSkip }: { onSkip: () => void }) {
  return (
    <div className="welcome">
      <div className="welcome-hero">
        <svg viewBox="0 0 180 180" className="welcome-ring" aria-hidden="true">
          <circle cx="90" cy="90" r="70" fill="none" stroke="rgba(255,255,255,.18)" strokeWidth="14" />
          <circle cx="90" cy="90" r="70" fill="none" stroke="#f5c518" strokeWidth="14" strokeLinecap="round" strokeDasharray="440" strokeDashoffset="120" transform="rotate(-90 90 90)" />
        </svg>
        <h1 className="welcome-title">Parliamo</h1>
        <p>Codziennie dawka włoskiego z aktywnym postępem.</p>
      </div>
      <div className="welcome-body">
        <p className="small muted">Zaloguj się, by uzyskać zapis w chmurze i odblokować rozmowy z AI.</p>
        <LoginForm />
        <button className="btn link skip" onClick={onSkip}>
          Kontynuuj bez logowania
        </button>
        <p className="small muted center-text">Bez konta postępy zapisują się tylko lokalnie na urządzeniu, a moduły AI są wyłączone.</p>
      </div>
    </div>
  );
}
