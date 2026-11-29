import { useState } from 'react';
import { supabase } from '../lib/supabase';
import { MIN_PASSWORD, passwordStrength } from './Welcome';

/** Ustawienie nowego hasła po kliknięciu linku z maila „Nie pamiętasz hasła?” */
export function NewPassword({ onDone }: { onDone: () => void }) {
  const [pass, setPass] = useState('');
  const [pass2, setPass2] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const valid = pass.length >= MIN_PASSWORD && pass === pass2;
  const strength = passwordStrength(pass);
  return (
    <div className="welcome auth-center">
      <form
        className="auth-box"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!supabase || !valid) return;
          setBusy(true);
          const { error } = await supabase.auth.updateUser({ password: pass });
          setBusy(false);
          if (error) setMsg(error.message);
          else onDone();
        }}
      >
        <div className="auth-head">
          <p className="auth-eyebrow">Logowanie</p>
          <h1 className="auth-title">Ustaw nowe hasło</h1>
          <p className="muted">Wpisz nowe hasło do swojego konta.</p>
        </div>
        <label className="auth-field">
          <span>Nowe hasło</span>
          <input type="password" value={pass} onChange={(e) => setPass(e.target.value)} autoComplete="new-password" required />
          {pass && (
            <span className={`small auth-strength-t s${strength}`}>{pass.length < MIN_PASSWORD ? `Za krótkie (min. ${MIN_PASSWORD} znaków)` : ['Słabe', 'Średnie', 'Mocne'][strength]}</span>
          )}
        </label>
        <label className="auth-field">
          <span>Powtórz hasło</span>
          <input type="password" value={pass2} onChange={(e) => setPass2(e.target.value)} autoComplete="new-password" required />
          {pass2 && pass2 !== pass && <span className="small error">Hasła się różnią.</span>}
        </label>
        {msg && <p className="small error">{msg}</p>}
        <button className="btn primary auth-primary" disabled={busy || !valid}>
          Zapisz hasło
        </button>
      </form>
    </div>
  );
}
