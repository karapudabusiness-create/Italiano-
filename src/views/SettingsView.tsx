import { useEffect, useState } from 'react';
import { supabase, cloudEnabled } from '../lib/supabase';
import { exportBackup, importBackup, updateProgress, useApp } from '../lib/store';
import { currentSubscription, disablePush, enablePush, isIosBrowserTab, pushSupported, testPush, updatePushHours } from '../lib/push';
import { speak } from '../lib/speech';
import { ElevenVoices } from '../components/ElevenVoices';
import { LoginForm } from '../components/LoginForm';
import { useIsAdmin } from '../lib/admin';
import { deleteAccount } from '../lib/account';
import { defaultWeeklyGoals } from '../engine/stats';
import { FOCUS, LEVELS, STAGES, knowsSpanish, langLine } from '../engine/profile';
import { ReviewModal } from '../components/ReviewModal';
import { useLimits } from '../lib/limits';
import { aiAvailable } from '../lib/ai';
import { useCourse } from '../lib/useCourse';

/** Zakładka Ustawienia: konto, przypomnienia, cele i głos, kopia zapasowa */
export function SettingsView({ openAdmin, editProfile }: { openAdmin: () => void; editProfile: () => void }) {
  const isAdmin = useIsAdmin();
  return (
    <div className="view">
      <header className="top">
        <div>
          <p className="eyebrow">Konto, przypomnienia, cele</p>
          <h1 className="h1">Impostazioni</h1>
        </div>
      </header>
      <Account />
      <ProfileCard edit={editProfile} />
      {isAdmin && (
        <section className="card accent">
          <p className="eyebrow">Administrator</p>
          <p className="small">Statystyki aplikacji i postępy użytkowników. Ta karta jest widoczna tylko dla Ciebie.</p>
          <button className="btn primary" onClick={openAdmin}>
            Otwórz panel administratora
          </button>
        </section>
      )}
      <Reminders />
      <Settings />
      <ElevenVoices />
      <Backup />
      <SignOut />
      <DeleteAccount />
      <p className="small muted version">
        <a href="/polityka-prywatnosci.html" target="_blank" rel="noreferrer">
          Polityka prywatności
        </a>{' '}
        · Wersja z {__BUILD__} UTC
      </p>
    </div>
  );
}

function ProfileCard({ edit }: { edit: () => void }) {
  const prof = useApp((s) => s.progress.profile);
  const plan = useApp((s) => s.progress.plan);
  const course = useCourse();
  const [reviewing, setReviewing] = useState(false);
  if (!prof) return null;
  const last = plan?.reviews?.at(-1);

  const stage = STAGES.find((x) => x.id === prof.stage);
  const level = LEVELS.find((x) => x.id === prof.level);
  return (
    <section className="card">
      <p className="eyebrow">Twój program nauki</p>
      {plan?.summary && <p>{plan.summary}</p>}
      <LimitsLine minutes={prof.minutes} />
      <dl className="profile-dl small">
        <dt>Cel</dt>
        <dd>{prof.goals.join(', ')}</dd>
        <dt>Termin</dt>
        <dd>{prof.hasDeadline && stage && prof.deadline ? `${stage.label} (${stage.badge}) do ${new Date(prof.deadline + 'T12:00:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'long', year: 'numeric' })}` : 'bez terminu'}</dd>
        <dt>Start</dt>
        <dd>{level ? `${level.label} (${level.badge})` : '—'}</dd>
        <dt>Języki</dt>
        <dd>{langLine(prof)}</dd>
        <dt>Dziennie</dt>
        <dd>{prof.minutes} min · {prof.focus.map((f) => FOCUS.find((x) => x.id === f)?.label.toLowerCase()).join(', ')}</dd>
      </dl>
      <p className="small muted">
        {last ? `Ostatni przegląd tygodnia: ${new Date(last.at).toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' })}. ` : ''}AI co tydzień ocenia Twoje wyniki i poprawia dalszą część programu.
      </p>
      {aiAvailable() && (
        <button className="btn ghost" disabled={reviewing} onClick={() => setReviewing(true)}>
          Zrób przegląd tygodnia teraz
        </button>
      )}
      {reviewing && <ReviewModal course={course} onClose={() => setReviewing(false)} />}
      <button className="btn" onClick={edit}>
        Zmień odpowiedzi i ułóż program od nowa
      </button>
      <p className="small muted">Postępy zostają. Zmienią się tempo, cele i tematy rozmów.</p>
    </section>
  );
}

/** Dzisiejsze zużycie limitów dopasowanych do czasu nauki z formularza */
function LimitsLine({ minutes }: { minutes: number }) {
  const lim = useLimits(minutes);
  if (!lim || lim.ai_tokens == null || lim.tts_chars == null) return null;
  const pct = (a: number, b: number) => Math.min(100, Math.round((a / Math.max(1, b)) * 100));
  const ai = pct(lim.used_tokens, lim.ai_tokens);
  const tts = pct(lim.used_chars, lim.tts_chars);
  return (
    <div className="limits small">
      <p className="muted">Dzienne limity dopasowane do {lim.minutes} min nauki dziennie:</p>
      <div className="limit-row">
        <span>AI</span>
        <div className={"bar" + (ai >= 90 ? " warn" : "")}><i style={{ width: `${ai}%` }} /></div>
        <b>{ai}%</b>
      </div>
      <div className="limit-row">
        <span>Naturalny głos</span>
        <div className={"bar" + (tts >= 90 ? " warn" : "")}><i style={{ width: `${tts}%` }} /></div>
        <b>{tts}%</b>
      </div>
      <p className="muted">Po wyczerpaniu: AI wraca jutro, a wymowa przechodzi na głos Google. Powtórki i lekcje działają zawsze.</p>
    </div>
  );
}

/** Wylogowanie: na dole Ustawień, tuż przed usunięciem konta */
function SignOut() {
  const session = useApp((s) => s.session);
  const [busy, setBusy] = useState(false);
  if (!session || !supabase) return null;
  return (
    <button
      className="btn signout-btn"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await supabase!.auth.signOut();
        setBusy(false);
      }}
    >
      {busy ? 'Wylogowuję…' : 'Wyloguj się'}
    </button>
  );
}

function Account() {
  const session = useApp((s) => s.session);
  const sync = useApp((s) => s.sync);
  const syncError = useApp((s) => s.syncError);
  if (!cloudEnabled) return <section className="card"><p className="eyebrow">Konto</p><p className="small">Chmura nie jest skonfigurowana, postępy zapisują się tylko na tym urządzeniu.</p></section>;

  if (session)
    return (
      <section className="card">
        <p className="eyebrow">Konto</p>
        <p>
          Zalogowano jako <b>{session.user.email}</b>
        </p>
        <p className="small muted">Synchronizacja: {sync === 'ok' ? 'wszystko zapisane w chmurze' : sync === 'syncing' ? 'trwa…' : sync === 'error' ? `błąd (${syncError})` : sync}</p>
      </section>
    );

  return (
    <section className="card">
      <p className="eyebrow">Konto i chmura</p>
      <p className="small">Zaloguj się, żeby postępy zapisywały się w chmurze i żeby działały moduły AI. Postępy zrobione przed zalogowaniem zostaną dołączone.</p>
      <LoginForm />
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
  const spanish = useApp((st) => knowsSpanish(st.progress.profile));
  const set = (patch: Partial<typeof s>) =>
    updateProgress((p) => {
      p.settings = { ...p.settings, ...patch };
    });
  const weekly = s.weekly ?? defaultWeeklyGoals(s.goalMin);
  const setWeekly = (patch: Partial<typeof weekly>) => set({ weekly: { ...weekly, ...patch } });
  return (
    <>
      <section className="card">
        <p className="eyebrow">Cele</p>
        <div className="fields">
          <label className="fld">
            <span>Dziennie (min)</span>
            <input type="number" inputMode="numeric" min={10} max={180} step={5} value={s.goalMin} onChange={(e) => set({ goalMin: Math.max(10, Number(e.target.value) || 60) })} />
          </label>
          <label className="fld">
            <span>Tygodniowo (min)</span>
            <input type="number" inputMode="numeric" min={30} max={1500} step={10} value={weekly.minutes} onChange={(e) => setWeekly({ minutes: Math.max(30, Number(e.target.value) || 360) })} />
          </label>
          <label className="fld">
            <span>Dni nauki / tydzień</span>
            <input type="number" inputMode="numeric" min={1} max={7} value={weekly.days} onChange={(e) => setWeekly({ days: Math.min(7, Math.max(1, Number(e.target.value) || 6)) })} />
          </label>
          <label className="fld">
            <span>Nowe karty / tydzień</span>
            <input type="number" inputMode="numeric" min={10} max={500} step={5} value={weekly.newCards} onChange={(e) => setWeekly({ newCards: Math.max(10, Number(e.target.value) || 90) })} />
          </label>
          <label className="fld wide">
            <span>Termin celu</span>
            <input type="date" value={s.targetDate} onChange={(e) => e.target.value && set({ targetDate: e.target.value })} />
          </label>
          <label className="fld wide">
            <span>Cel na termin: opanowane karty</span>
            <input type="number" inputMode="numeric" min={100} max={5000} step={50} value={s.targetKnown} onChange={(e) => set({ targetKnown: Math.max(100, Number(e.target.value) || 900) })} />
          </label>
        </div>
      </section>

      <section className="card">
        <p className="eyebrow">Wymowa i nauka</p>
        <label className="fld">
          <span>Głos</span>
          <select value={s.voice} onChange={(e) => set({ voice: e.target.value as 'cloud' | 'device' })}>
            <option value="cloud">Naturalny (chmura)</option>
            <option value="device">Systemowy telefonu</option>
          </select>
        </label>
        <label className="fld">
          <span>
            Tempo mowy: <b>{Math.round(s.ttsRate * 100)}%</b>
          </span>
          <input type="range" min={0.6} max={1.2} step={0.05} value={s.ttsRate} onChange={(e) => set({ ttsRate: Number(e.target.value) })} />
        </label>
        <button className="btn small ghost" onClick={() => speak('Buongiorno! Vorrei un cappuccino, per favore.', s.ttsRate)}>
          ▶ Posłuchaj próbki
        </button>
        {spanish && <label className="field check">
          <input type="checkbox" checked={s.showEsHint} onChange={(e) => set({ showEsHint: e.target.checked })} />
          <span>Pokazuj hiszpańskie odpowiedniki przy nowych słowach</span>
        </label>}
      </section>
    </>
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

/** Usunięcie konta: dwa kroki (rozwinięcie + wpisanie „USUŃ”), żeby nie zrobić tego przypadkiem */
function DeleteAccount() {
  const session = useApp((st) => st.session);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!session) return null;
  if (!open)
    return (
      <button className="btn danger-btn" onClick={() => setOpen(true)}>
        Usuń konto
      </button>
    );
  return (
    <div className="danger">
      <p>
        <b>Usunięcie konta jest nieodwracalne.</b> Skasujemy Twoje konto i wszystkie dane: postępy, historię nauki, statystyki, lekcje wygenerowane przez AI i
        przypomnienia, na serwerze i na tym urządzeniu.
      </p>
      <p className="small">Jeśli chcesz zachować kopię, najpierw użyj „Kopiuj dane” w karcie Kopia zapasowa.</p>
      <label className="fld">
        <span>
          Wpisz <b>USUŃ</b>, aby potwierdzić
        </span>
        <input value={text} onChange={(e) => setText(e.target.value)} autoCapitalize="characters" autoComplete="off" />
      </label>
      {err && <p className="error">{err}</p>}
      <div className="row">
        <button className="btn ghost" onClick={() => { setOpen(false); setText(''); setErr(null); }} disabled={busy}>
          Anuluj
        </button>
        <button
          className="btn danger-btn"
          disabled={busy || text.trim().toUpperCase() !== 'USUŃ'}
          onClick={async () => {
            setBusy(true);
            setErr(null);
            try {
              await deleteAccount();
            } catch (e) {
              setErr(e instanceof Error ? e.message : 'Nie udało się usunąć konta.');
              setBusy(false);
            }
          }}
        >
          {busy ? 'Usuwam…' : 'Usuń konto na zawsze'}
        </button>
      </div>
    </div>
  );
}
