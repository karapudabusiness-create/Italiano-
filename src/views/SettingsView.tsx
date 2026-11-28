import { useEffect, useState } from 'react';
import { supabase, cloudEnabled } from '../lib/supabase';
import { exportBackup, importBackup, updateProgress, useApp } from '../lib/store';
import { currentSubscription, disablePush, enablePush, isIosBrowserTab, pushSupported, testPush, updatePushHours } from '../lib/push';
import { speak } from '../lib/speech';
import { defaultWeeklyGoals } from '../engine/stats';

/** Zakładka Ustawienia: konto, przypomnienia, cele i głos, kopia zapasowa */
export function SettingsView() {
  return (
    <div className="view">
      <header className="top">
        <div>
          <p className="eyebrow">Konto, przypomnienia, cele</p>
          <h1 className="h1">Impostazioni</h1>
        </div>
      </header>
      <Account />
      <Reminders />
      <Settings />
      <Backup />
      <p className="small muted version">Wersja z {__BUILD__} UTC</p>
    </div>
  );
}

function Account() {
  const session = useApp((s) => s.session);
  const sync = useApp((s) => s.sync);
  const syncError = useApp((s) => s.syncError);
  const [email, setEmail] = useState('');
  const [pass, setPass] = useState('');
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!cloudEnabled) return <section className="card"><p className="eyebrow">Konto</p><p className="small">Chmura nie jest skonfigurowana, postępy zapisują się tylko na tym urządzeniu.</p></section>;

  if (session)
    return (
      <section className="card">
        <p className="eyebrow">Konto</p>
        <p>
          Zalogowano jako <b>{session.user.email}</b>
        </p>
        <p className="small muted">Synchronizacja: {sync === 'ok' ? 'wszystko zapisane w chmurze' : sync === 'syncing' ? 'trwa…' : sync === 'error' ? `błąd (${syncError})` : sync}</p>
        <button className="btn ghost" onClick={() => supabase!.auth.signOut()}>
          Wyloguj
        </button>
      </section>
    );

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
    <section className="card">
      <p className="eyebrow">Konto i chmura</p>
      <p className="small">Zaloguj się, żeby postępy zapisywały się w chmurze i żeby działały moduły AI. Postępy zrobione przed zalogowaniem zostaną dołączone.</p>
      <button className="btn google" onClick={google} disabled={busy}>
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
        <button className="btn primary" disabled={busy}>
          {mode === 'in' ? 'Zaloguj' : 'Załóż konto'}
        </button>
      </form>
      {msg && <p className="small">{msg}</p>}
      <button className="btn link" onClick={() => setMode(mode === 'in' ? 'up' : 'in')}>
        {mode === 'in' ? 'Nie masz konta? Załóż je' : 'Masz konto? Zaloguj się'}
      </button>
    </section>
  );
}

function Reminders() {
  const session = useApp((s) => s.session);
  const st = useApp((s) => s.progress.settings);
  const [on, setOn] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void currentSubscription().then((s) => setOn(!!s)).catch(() => setOn(false));
  }, []);
  const setHours = (patch: { pushMorning?: number; pushEvening?: number }) => {
    updateProgress((p) => {
      p.settings = { ...p.settings, ...patch };
    });
    if (on) void updatePushHours(patch.pushMorning ?? st.pushMorning, patch.pushEvening ?? st.pushEvening);
  };
  const run = async (fn: () => Promise<unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await fn();
      setMsg(ok);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(false);
      setOn(!!(await currentSubscription().catch(() => null)));
    }
  };
  const hours = Array.from({ length: 24 }, (_, h) => h);
  return (
    <section className="card">
      <p className="eyebrow">Przypomnienia</p>
      <p className="small">Rano: ile kart czeka na powtórkę. Wieczorem: ile minut brakuje do celu (tylko jeśli go jeszcze nie zrobiłeś).</p>
      {isIosBrowserTab() ? (
        <p className="small muted">Na iPhonie przypomnienia działają tylko w aplikacji dodanej do ekranu początkowego. Otwórz ją stamtąd i włącz je tutaj.</p>
      ) : !pushSupported() ? (
        <p className="small muted">Ta przeglądarka nie obsługuje powiadomień.</p>
      ) : !session ? (
        <p className="small muted">Zaloguj się, żeby włączyć przypomnienia.</p>
      ) : (
        <>
          <label className="field">
            <span>Poranne</span>
            <select value={st.pushMorning} onChange={(e) => setHours({ pushMorning: Number(e.target.value) })}>
              {hours.map((h) => (
                <option key={h} value={h}>{`${h}:00`}</option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Wieczorne</span>
            <select value={st.pushEvening} onChange={(e) => setHours({ pushEvening: Number(e.target.value) })}>
              {hours.map((h) => (
                <option key={h} value={h}>{`${h}:00`}</option>
              ))}
            </select>
          </label>
          <div className="row">
            {on ? (
              <>
                <button className="btn small" disabled={busy} onClick={() => run(async () => { const r = await testPush(); if (!r?.sent) throw new Error('Nie dotarło. Sprawdź, czy powiadomienia są włączone w telefonie.'); }, 'Wysłano. Powiadomienie powinno pojawić się za chwilę.')}>
                  Wyślij testowe
                </button>
                <button className="btn small ghost" disabled={busy} onClick={() => run(disablePush, 'Przypomnienia wyłączone na tym urządzeniu.')}>
                  Wyłącz
                </button>
              </>
            ) : (
              <button className="btn small primary" disabled={busy || on === null} onClick={() => run(() => enablePush(st.pushMorning, st.pushEvening), 'Przypomnienia włączone na tym urządzeniu.')}>
                Włącz przypomnienia
              </button>
            )}
          </div>
        </>
      )}
      {msg && <p className="small">{msg}</p>}
    </section>
  );
}

function Settings() {
  const s = useApp((st) => st.progress.settings);
  const set = (patch: Partial<typeof s>) =>
    updateProgress((p) => {
      p.settings = { ...p.settings, ...patch };
    });
  return (
    <section className="card">
      <p className="eyebrow">Ustawienia</p>
      <label className="field">
        <span>Dzienny cel (min)</span>
        <input type="number" min={10} max={180} step={5} value={s.goalMin} onChange={(e) => set({ goalMin: Math.max(10, Number(e.target.value) || 60) })} />
      </label>
      <label className="field">
        <span>Cel tygodniowy (min)</span>
        <input type="number" min={30} max={1500} step={10} value={(s.weekly ?? defaultWeeklyGoals(s.goalMin)).minutes} onChange={(e) => set({ weekly: { ...(s.weekly ?? defaultWeeklyGoals(s.goalMin)), minutes: Math.max(30, Number(e.target.value) || 360) } })} />
      </label>
      <label className="field">
        <span>Dni nauki w tygodniu</span>
        <input type="number" min={1} max={7} value={(s.weekly ?? defaultWeeklyGoals(s.goalMin)).days} onChange={(e) => set({ weekly: { ...(s.weekly ?? defaultWeeklyGoals(s.goalMin)), days: Math.min(7, Math.max(1, Number(e.target.value) || 6)) } })} />
      </label>
      <label className="field">
        <span>Nowe karty w tygodniu</span>
        <input type="number" min={10} max={500} step={5} value={(s.weekly ?? defaultWeeklyGoals(s.goalMin)).newCards} onChange={(e) => set({ weekly: { ...(s.weekly ?? defaultWeeklyGoals(s.goalMin)), newCards: Math.max(10, Number(e.target.value) || 90) } })} />
      </label>
      <label className="field">
        <span>Data wyjazdu</span>
        <input type="date" value={s.targetDate} onChange={(e) => e.target.value && set({ targetDate: e.target.value })} />
      </label>
      <label className="field">
        <span>Cel: opanowane karty</span>
        <input type="number" min={100} max={5000} step={50} value={s.targetKnown} onChange={(e) => set({ targetKnown: Math.max(100, Number(e.target.value) || 900) })} />
      </label>
      <label className="field">
        <span>Tempo mowy</span>
        <input type="range" min={0.6} max={1.2} step={0.05} value={s.ttsRate} onChange={(e) => set({ ttsRate: Number(e.target.value) })} />
      </label>
      <label className="field">
        <span>Głos</span>
        <select value={s.voice} onChange={(e) => set({ voice: e.target.value as 'cloud' | 'device' })}>
          <option value="cloud">Naturalny (chmura)</option>
          <option value="device">Systemowy telefonu</option>
        </select>
      </label>
      <button className="btn small ghost" onClick={() => speak('Buongiorno! Vorrei un cappuccino, per favore.', s.ttsRate)}>
        Posłuchaj próbki
      </button>
      <label className="field check">
        <input type="checkbox" checked={s.showEsHint} onChange={(e) => set({ showEsHint: e.target.checked })} />
        <span>Pokazuj hiszpańskie odpowiedniki przy nowych słowach</span>
      </label>
    </section>
  );
}

function Backup() {
  const [msg, setMsg] = useState<string | null>(null);
  const [raw, setRaw] = useState('');
  return (
    <section className="card">
      <p className="eyebrow">Kopia zapasowa</p>
      <p className="small muted">Dodatkowe zabezpieczenie poza chmurą: skopiuj dane i zachowaj je w notatkach.</p>
      <div className="row">
        <button
          className="btn small"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(exportBackup());
              setMsg('Skopiowano do schowka.');
            } catch {
              setRaw(exportBackup());
              setMsg('Schowek niedostępny, więc skopiuj tekst z pola poniżej.');
            }
          }}
        >
          Kopiuj dane
        </button>
        <button
          className="btn small ghost"
          onClick={() => {
            try {
              importBackup(raw);
              setMsg('Przywrócono dane.');
            } catch (e) {
              setMsg(e instanceof Error ? e.message : 'Błąd');
            }
          }}
          disabled={!raw.trim()}
        >
          Przywróć z pola
        </button>
      </div>
      <textarea rows={3} value={raw} onChange={(e) => setRaw(e.target.value)} placeholder="Wklej kopię, żeby przywrócić" />
      {msg && <p className="small">{msg}</p>}
    </section>
  );
}
