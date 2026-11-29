import { useState } from 'react';
import { MIN_AGE, PRIVACY_URL, PRIVACY_VERSION, consentPending, markConsentPending } from '../lib/consent';
import { getState } from '../lib/store';
import { supabase } from '../lib/supabase';

type Mode = 'in' | 'up' | 'reset' | 'sent';

/** Hasło przy zakładaniu konta: minimum i ocena siły (0 słabe, 1 średnie, 2 mocne) */
export const MIN_PASSWORD = 8;
export function passwordStrength(p: string): 0 | 1 | 2 {
  if (p.length < MIN_PASSWORD) return 0;
  const kinds = [/[a-ząćęłńóśźż]/, /[A-ZĄĆĘŁŃÓŚŹŻ]/, /\d/, /[^\w\s]/].filter((r) => r.test(p)).length;
  return kinds >= 3 && p.length >= 10 ? 2 : kinds >= 2 ? 1 : 0;
}

const redirect = () => window.location.origin + import.meta.env.BASE_URL;

const GoogleIcon = () => (
  <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z" />
    <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
  </svg>
);
const Icon = ({ d, size = 22 }: { d: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);

/** Ekran startowy: logowanie, zakładanie konta, reset hasła albo nauka bez konta (tylko na tym urządzeniu) */
export function Welcome({ onSkip }: { onSkip: () => void }) {
  const [mode, setMode] = useState<Mode>('in');
  // zgoda już raz zaznaczona na tym urządzeniu nie wymaga ponownego klikania
  const [ok, setOk] = useState(() => consentPending() || getState().progress.consent?.version === PRIVACY_VERSION);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [resetSent, setResetSent] = useState(false);
  const [askSkip, setAskSkip] = useState(false);
  const [resent, setResent] = useState(false);

  const setConsent = (v: boolean) => {
    setOk(v);
    markConsentPending(v);
  };
  const go = (m: Mode) => {
    setMode(m);
    setMsg(null);
    setResetSent(false);
  };

  const google = async () => {
    if (!supabase) return;
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: redirect() } });
    if (error) {
      setBusy(false);
      setMsg(error.message.includes('not enabled') ? 'Logowanie przez Google nie jest jeszcze włączone.' : error.message);
    }
  };

  const signIn = async () => {
    if (!supabase) return;
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.auth.signInWithPassword({ email, password: pass });
    setBusy(false);
    if (error) setMsg(error.message === 'Invalid login credentials' ? 'Zły e-mail lub hasło.' : error.message === 'Email not confirmed' ? 'Najpierw potwierdź adres e-mail linkiem z maila.' : error.message);
  };

  const strength = passwordStrength(pass);
  const signUpValid = /\S+@\S+\.\S+/.test(email) && pass.length >= MIN_PASSWORD && pass === pass2 && ok;
  const signUp = async () => {
    if (!supabase || !signUpValid) return;
    setBusy(true);
    setMsg(null);
    const { data, error } = await supabase.auth.signUp({ email, password: pass, options: { emailRedirectTo: redirect() } });
    setBusy(false);
    if (error) setMsg(/registered|exists/i.test(error.message) ? 'To konto już istnieje. Zaloguj się albo zresetuj hasło.' : error.message);
    else if (!data.session) go('sent');
  };

  const resend = async () => {
    if (!supabase) return;
    setBusy(true);
    const { error } = await supabase.auth.resend({ type: 'signup', email, options: { emailRedirectTo: redirect() } });
    setBusy(false);
    setResent(!error);
    setMsg(error ? error.message : null);
  };

  const sendReset = async () => {
    if (!supabase || !/\S+@\S+\.\S+/.test(email)) return;
    setBusy(true);
    setMsg(null);
    const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: redirect() + '?reset=1' });
    setBusy(false);
    if (error) setMsg(error.message);
    else setResetSent(true);
  };

  const consentBox = (
    <label className="consent-mini">
      <input type="checkbox" checked={ok} onChange={(e) => setConsent(e.target.checked)} />
      <span>
        Akceptuję{' '}
        <a href={PRIVACY_URL} target="_blank" rel="noreferrer">
          politykę prywatności
        </a>{' '}
        i mam ukończone {MIN_AGE} lat.
      </span>
    </label>
  );

  const skip = (
    <div className="auth-skip">
      {askSkip && consentBox}
      <button className="btn link" disabled={askSkip && !ok} onClick={() => (ok ? onSkip() : setAskSkip(true))}>
        Kontynuuj bez logowania
      </button>
      <span className="small muted center-text">Postępy tylko na tym urządzeniu, bez modułów AI</span>
    </div>
  );

  const passField = (label: string, value: string, set: (v: string) => void, auto: string, extra?: React.ReactNode) => (
    <label className="auth-field">
      <span>{label}</span>
      <span className="auth-pass">
        <input type={show ? 'text' : 'password'} value={value} onChange={(e) => set(e.target.value)} autoComplete={auto} required />
        <button type="button" className="auth-eye" aria-label={show ? 'Ukryj hasło' : 'Pokaż hasło'} aria-pressed={show} onClick={() => setShow((s) => !s)}>
          <Icon d={show ? <><path d="M3 3l18 18" /><path d="M10.6 5.1A10 10 0 0 1 12 5c6.4 0 10 7 10 7a17 17 0 0 1-3.2 4.1M6.6 6.6C3.9 8.3 2 12 2 12s3.6 7 10 7a9.7 9.7 0 0 0 4.4-1" /></> : <><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></>} />
        </button>
      </span>
      {extra}
    </label>
  );

  // --- po założeniu konta: sprawdź skrzynkę
  if (mode === 'sent')
    return (
      <div className="welcome auth-center">
        <div className="auth-box center-text">
          <span className="auth-badge">
            <Icon size={40} d={<><rect x="3" y="5" width="18" height="14" rx="2.5" /><path d="M3.5 7l8.5 6 8.5-6" /></>} />
          </span>
          <h1 className="auth-title">Sprawdź skrzynkę</h1>
          <p className="muted">
            Wysłaliśmy link aktywacyjny na adres
            <br />
            <b className="ink">{email}</b>
          </p>
          <ol className="auth-steps">
            <li>Otwórz mail od Parliamo.app</li>
            <li>Kliknij „Potwierdź adres”.</li>
            <li>Wrócisz tu zalogowany i zaczniesz formularz.</li>
          </ol>
          <p className="small muted">Nie widzisz maila? Zajrzyj do spamu lub ofert.</p>
          {resent && <p className="small ok-text">Wysłaliśmy mail jeszcze raz.</p>}
          {msg && <p className="small error">{msg}</p>}
          <button className="btn" disabled={busy || resent} onClick={resend}>
            Wyślij mail ponownie
          </button>
          <button className="btn link" onClick={() => go('in')}>
            Wróć do logowania
          </button>
        </div>
      </div>
    );

  // --- nie pamiętasz hasła
  if (mode === 'reset')
    return (
      <div className="welcome">
        <div className="auth-body">
          <button className="auth-back" aria-label="Wróć do logowania" onClick={() => go('in')}>
            <Icon d={<path d="M15 6l-6 6 6 6" />} />
          </button>
          <div className="auth-head">
            <p className="auth-eyebrow">Logowanie</p>
            <h1 className="auth-title">Nie pamiętasz hasła?</h1>
            <p className="muted">Podaj e-mail konta. Wyślemy link, którym ustawisz nowe hasło.</p>
          </div>
          <form
            className="stack-gap"
            onSubmit={(e) => {
              e.preventDefault();
              void sendReset();
            }}
          >
            <label className="auth-field">
              <span>E-mail</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
            </label>
            <button className="btn primary auth-primary" disabled={busy || resetSent}>
              Wyślij link
            </button>
          </form>
          {resetSent && (
            <p className="auth-success">Gotowe. Jeśli konto istnieje, link jest już w skrzynce. Ważny przez godzinę.</p>
          )}
          {msg && <p className="small error">{msg}</p>}
        </div>
      </div>
    );

  const up = mode === 'up';
  return (
    <div className="welcome">
      <div className={'welcome-hero auth-hero' + (up ? ' accent' : '')}>
        <img className="welcome-logo" src={import.meta.env.BASE_URL + 'logo-white.png'} alt="" width={up ? 84 : 104} height={up ? 84 : 104} />
        <h1 className="sr-only">Parliamo</h1>
      </div>
      <div className="auth-body">
        <div className="auth-tabs" role="tablist" aria-label="Logowanie lub zakładanie konta">
          <button role="tab" aria-selected={!up} className={!up ? 'on' : ''} onClick={() => go('in')}>
            Zaloguj się
          </button>
          <button role="tab" aria-selected={up} className={up ? 'on' : ''} onClick={() => go('up')}>
            Załóż konto
          </button>
        </div>

        {!up ? (
          <>
            <div className="auth-head">
              <p className="auth-eyebrow">Logowanie</p>
              <h2 className="auth-title">Witaj ponownie</h2>
              <p className="muted">Wracamy do nauki tam, gdzie skończyłeś.</p>
            </div>
            <button className="btn google" onClick={google} disabled={busy}>
              <GoogleIcon />
              Zaloguj przez Google
            </button>
            <p className="or small muted">albo e-mailem</p>
            <form
              className="stack-gap"
              onSubmit={(e) => {
                e.preventDefault();
                void signIn();
              }}
            >
              <label className="auth-field">
                <span>E-mail</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
              </label>
              {passField(
                'Hasło',
                pass,
                setPass,
                'current-password',
                <button type="button" className="btn link auth-forgot" onClick={() => go('reset')}>
                  Nie pamiętasz hasła?
                </button>,
              )}
              {msg && <p className="small error">{msg}</p>}
              <button className="btn primary auth-primary" disabled={busy}>
                Zaloguj się
              </button>
            </form>
          </>
        ) : (
          <>
            <div className="auth-head">
              <p className="auth-eyebrow accent">Nowe konto</p>
              <h2 className="auth-title">Zacznij naukę włoskiego</h2>
              <p className="muted">Kurs dopasowany do Twoich potrzeb.</p>
            </div>
            <ul className="auth-benefits">
              <li>
                <span className="auth-ic">
                  <Icon d={<><path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8z" /><path d="M19 15l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z" /></>} />
                </span>
                <span>
                  <b>Program ułożony przez AI</b>
                  <small>Lekcje pod Twój cel, poziom i sytuacje</small>
                </span>
              </li>
              <li>
                <span className="auth-ic">
                  <Icon d={<path d="M7 18a4.5 4.5 0 1 1 .9-8.9A6 6 0 0 1 19.5 11 3.5 3.5 0 0 1 18 18z" />} />
                </span>
                <span>
                  <b>Postępy w chmurze</b>
                  <small>Uczysz się na telefonie i komputerze</small>
                </span>
              </li>
              <li>
                <span className="auth-ic">
                  <Icon d={<><path d="M21 12a8 8 0 0 1-11.7 7.1L4 20l1-4.6A8 8 0 1 1 21 12z" /><path d="M9 11h.01M12 11h.01M15 11h.01" /></>} />
                </span>
                <span>
                  <b>Rozmowy z AI i naturalna wymowa</b>
                  <small>Ćwiczysz mówienie jak z prawdziwym Włochem</small>
                </span>
              </li>
            </ul>
            <button className="btn google" onClick={google} disabled={busy || !ok}>
              <GoogleIcon />
              Załóż konto przez Google
            </button>
            <p className="or small muted">albo e-mailem</p>
            <form
              className="stack-gap"
              onSubmit={(e) => {
                e.preventDefault();
                void signUp();
              }}
            >
              <label className="auth-field">
                <span>E-mail</span>
                <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" required />
              </label>
              {passField(
                'Hasło',
                pass,
                setPass,
                'new-password',
                <>
                  <span className="auth-strength" aria-live="polite">
                    <span className="auth-meter">
                      {[0, 1, 2].map((k) => (
                        <i key={k} className={pass && k <= strength ? `s${strength}` : ''} />
                      ))}
                    </span>
                    {pass && <span className={`auth-strength-t s${strength}`}>{pass.length < MIN_PASSWORD ? 'Za krótkie' : ['Słabe', 'Średnie', 'Mocne'][strength]}</span>}
                  </span>
                  <span className="small muted">Min. {MIN_PASSWORD} znaków. Dodaj cyfrę lub znak specjalny, żeby było mocne.</span>
                </>,
              )}
              {passField('Powtórz hasło', pass2, setPass2, 'new-password', pass2 && pass2 !== pass ? <span className="small error">Hasła się różnią.</span> : null)}
              {consentBox}
              {msg && <p className="small error">{msg}</p>}
              <button className="btn primary auth-primary" disabled={busy || !signUpValid}>
                Załóż konto
              </button>
            </form>
          </>
        )}
        {skip}
      </div>
    </div>
  );
}
