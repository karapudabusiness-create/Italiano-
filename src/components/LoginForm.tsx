import { useState } from 'react';
import { supabase } from '../lib/supabase';

/** Logowanie: Google albo e-mail i hasło (używane na ekranie startowym i w Ustawieniach) */
/** locked: logowanie zablokowane, dopóki nie zaznaczono zgody na politykę prywatności */
export function LoginForm({ locked = false }: { locked?: boolean } = {}) {
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const google = async () => {
    setBusy(true);
    setMsg(null);
    const { error } = await supabase!.auth.signInWithOAuth({
      provider: 'google',
      options: { redirectTo: window.location.origin + import.meta.env.BASE_URL },
    });
    if (error) {
      setBusy(false);
      setMsg(error.message.includes('not enabled') ? 'Logowanie przez Google nie jest jeszcze włączone w Supabase.' : error.message);
    }
  };

  const submit = async () => {
    setBusy(true);
    setMsg(null);
    const fn = mode === 'in' ? supabase!.auth.signInWithPassword({ email, password: pass }) : supabase!.auth.signUp({ email, password: pass, options: { emailRedirectTo: window.location.href } });
    const { data, error } = await fn;
    setBusy(false);
    if (error) setMsg(error.message === 'Invalid login credentials' ? 'Zły e-mail lub hasło.' : error.message);
    else if (mode === 'up' && !data.session) setMsg('Konto założone. Potwierdź adres w mailu, który przyszedł, i wróć tu, żeby się zalogować.');
  };

  return (
    <div className="stack-gap">
      <button className="btn google" onClick={google} disabled={busy || locked}>
        <svg viewBox="0 0 48 48" width="20" height="20" aria-hidden="true">
          <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5z" />
          <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.9 1.2 8 3.1l5.7-5.7C34.1 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
          <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2c-2 1.5-4.5 2.4-7.2 2.4-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z" />
          <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5z" />
        </svg>
        Zaloguj przez Google
      </button>
      <p className="or small muted">albo e-mailem</p>
      <form
        className="stack-gap"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail" autoComplete="email" required />
        <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} placeholder="Hasło (min. 6 znaków)" autoComplete={mode === 'in' ? 'current-password' : 'new-password'} minLength={6} required />
        <button className="btn primary" disabled={busy || locked}>
          {mode === 'in' ? 'Zaloguj' : 'Załóż konto'}
        </button>
      </form>
      {msg && <p className="small">{msg}</p>}
      <button className="btn link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
        {mode === 'in' ? 'Nie masz konta? Załóż je' : 'Masz konto? Zaloguj się'}
      </button>
    </div>
  );
}

