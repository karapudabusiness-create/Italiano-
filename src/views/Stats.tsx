import { useEffect, useState } from 'react';
import { currentSubscription, disablePush, enablePush, isIosBrowserTab, pushSupported, testPush, updatePushHours } from '../lib/push';
import { speak } from '../lib/speech';
import { supabase, cloudEnabled } from '../lib/supabase';
import { exportBackup, importBackup, updateProgress, useApp } from '../lib/store';
import { useCourse } from '../lib/useCourse';
import { defaultWeeklyGoals, estimateLevel, weeklyStats } from '../engine/stats';
import { ROADMAP } from '../content/course';
import { accuracy, computePace, weakTags } from '../engine/pace';
import { dayKey, totalSec, type Mistake } from '../engine/progress';
import { isKnown } from '../engine/srs';
import { TAG_LABEL, type ErrorTag } from '../engine/check';
import type { SessionKind } from '../engine/session';

export function Stats({ start, trainIds }: { start: (k: SessionKind) => void; trainIds: (ids: string[]) => void }) {
  const progress = useApp((s) => s.progress);
  const logs = useApp((s) => s.logs);
  const course = useCourse();
  const pace = computePace(progress, logs);
  const weak = weakTags(logs);
  const acc = accuracy(progress.recent);

  const days = Array.from({ length: 14 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - (13 - i));
    const l = logs[dayKey(d)];
    return { label: d.toLocaleDateString('pl-PL', { weekday: 'narrow' }), date: d.getDate(), min: Math.round(totalSec(l) / 60), acc: l && l.answers ? l.correct / l.answers : null };
  });
  const maxMin = Math.max(progress.settings.goalMin, ...days.map((d) => d.min));
  const week = days.slice(-7);
  const weekMin = week.reduce((a, d) => a + d.min, 0);
  const seen = Object.keys(progress.cards).length;
  const lastTest = progress.tests[progress.tests.length - 1];
  const daysSinceTest = lastTest ? Math.floor((Date.now() - lastTest.at) / 86_400_000) : null;

  const byKind = (k: string) => {
    const ids = [...course.cards.values()].filter((c) => c.kind === k).map((c) => c.id);
    return { known: ids.filter((id) => isKnown(progress.cards[id])).length, seen: ids.filter((id) => progress.cards[id]).length, total: ids.length };
  };
  const skills = [
    { t: 'Słownictwo i zwroty', ...byKind('v') },
    { t: 'Odmiana czasowników', ...byKind('cj') },
    { t: 'Most ES→IT', ...byKind('tr') },
    { t: 'Fałszywi przyjaciele', ...byKind('ff') },
  ];

  return (
    <div className="view">
      <header className="top">
        <div>
          <p className="eyebrow">Statystyki i ustawienia</p>
          <h1 className="h1">Progressi</h1>
        </div>
      </header>

      <LevelCard />

      <section className="kpis">
        <div>
          <b>{pace.known}</b>
          <span>opanowanych</span>
        </div>
        <div>
          <b>{seen}</b>
          <span>wprowadzonych</span>
        </div>
        <div>
          <b>{acc === null ? '–' : Math.round(acc * 100) + '%'}</b>
          <span>skuteczność</span>
        </div>
        <div>
          <b>{weekMin}</b>
          <span>min w 7 dni</span>
        </div>
      </section>

      <section className="card">
        <p className="eyebrow">Minuty dziennie · 14 dni</p>
        <div className="cols">
          {days.map((d, i) => (
            <div key={i} className="col" title={`${d.min} min`}>
              <span className="col-v">{d.min || ''}</span>
              <i style={{ height: `${(d.min / maxMin) * 100}%` }} className={d.min >= progress.settings.goalMin ? 'hit' : ''} />
              <span className="col-l">{d.label}</span>
            </div>
          ))}
          <em className="goal-line" style={{ bottom: `calc(${(progress.settings.goalMin / maxMin) * 100}% * 0.78 + 22px)` }} />
        </div>
        <p className="small muted">Ciemniejszy słupek oznacza osiągnięty dzienny cel ({progress.settings.goalMin} min).</p>
      </section>

      <WeeksCard />

      <section className="card">
        <p className="eyebrow">Umiejętności</p>
        {skills.map((s) => (
          <div key={s.t} className="skill">
            <div className="row between">
              <span>{s.t}</span>
              <span className="small muted">
                {s.known}/{s.total}
              </span>
            </div>
            <div className="bar two">
              <i className="seen" style={{ width: `${(s.seen / Math.max(1, s.total)) * 100}%` }} />
              <i style={{ width: `${(s.known / Math.max(1, s.total)) * 100}%` }} />
            </div>
          </div>
        ))}
      </section>

      <section className="card">
        <p className="eyebrow">Najczęstsze błędy · 14 dni</p>
        {weak.length === 0 ? (
          <p className="muted small">Jeszcze brak danych.</p>
        ) : (
          weak.slice(0, 6).map(([t, n]) => (
            <div key={t} className="skill">
              <div className="row between">
                <span>{TAG_LABEL[t]}</span>
                <span className="small muted">{n}</span>
              </div>
              <div className="bar warn">
                <i style={{ width: `${(n / weak[0][1]) * 100}%` }} />
              </div>
            </div>
          ))
        )}
      </section>

      <Mistakes trainIds={trainIds} />

      <section className="card">
        <p className="eyebrow">Test tygodniowy</p>
        <p className="small">
          20 pytań z produkcji (bez podpowiedzi). Słaby wynik spowalnia tempo na 4 dni, bardzo dobry je przyspiesza.
          {daysSinceTest === null ? ' Nie robiłeś jeszcze testu.' : ` Ostatni: ${Math.round(lastTest!.score * 100)}%, ${daysSinceTest} dni temu.`}
        </p>
        {progress.tests.length > 1 && <p className="small muted">Historia: {progress.tests.slice(-6).map((t) => Math.round(t.score * 100) + '%').join(' → ')}</p>}
        <button className="btn primary" onClick={() => start('test')} disabled={seen < 20}>
          {seen < 20 ? 'Dostępny po wprowadzeniu 20 kart' : daysSinceTest !== null && daysSinceTest < 6 ? 'Zrób test (zalecany co 7 dni)' : 'Zrób test teraz'}
        </button>
      </section>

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

const NO_MISTAKES: Mistake[] = [];

function Mistakes({ trainIds }: { trainIds: (ids: string[]) => void }) {
  const stored = useApp((s) => s.progress.mistakes);
  // selektor musi zwracać stabilną referencję — `?? []` w środku tworzyłby nową tablicę przy każdym odczycie
  const mistakes = stored ?? NO_MISTAKES;
  const course = useCourse();
  const [tag, setTag] = useState<ErrorTag | 'all'>('all');
  const recent = mistakes.filter((m) => Date.now() - m.at < 30 * 86_400_000);
  const counts = new Map<ErrorTag, number>();
  recent.forEach((m) => m.tags.forEach((t) => counts.set(t, (counts.get(t) ?? 0) + 1)));
  const list = recent
    .filter((m) => tag === 'all' || m.tags.includes(tag))
    .slice()
    .reverse()
    .filter((m, i, arr) => arr.findIndex((x) => x.id === m.id) === i && course.cards.has(m.id));
  return (
    <section className="card">
      <p className="eyebrow">Zeszyt błędów · 30 dni</p>
      {recent.length === 0 ? (
        <p className="small muted">Na razie pusto. Tu zbierają się Twoje pomyłki z ćwiczeń.</p>
      ) : (
        <>
          <div className="hints">
            <button className={'chip' + (tag === 'all' ? ' on' : '')} onClick={() => setTag('all')}>
              Wszystkie ({recent.length})
            </button>
            {[...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => (
              <button key={t} className={'chip' + (tag === t ? ' on' : '')} onClick={() => setTag(t)}>
                {TAG_LABEL[t]} ({n})
              </button>
            ))}
          </div>
          <ul className="mistakes">
            {list.slice(0, 12).map((m) => (
              <li key={m.id + m.at}>
                <span className="small muted">{course.cards.get(m.id)?.pl}</span>
                <span>
                  {m.given ? <s>{m.given}</s> : <i className="muted">brak odpowiedzi</i>} → <b>{m.expected}</b>
                </span>
              </li>
            ))}
          </ul>
          <button className="btn primary" onClick={() => trainIds(list.map((m) => m.id).slice(0, 14))}>
            Trenuj te karty ({Math.min(14, list.length)})
          </button>
        </>
      )}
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

function LevelCard() {
  const course = useCourse();
  const P = useApp((s) => s.progress.cards);
  const tests = useApp((s) => s.progress.tests);
  const generated = new Set(course.units.map((u) => u.id));
  const est = estimateLevel(course.units, ROADMAP.filter((t) => !generated.has(t.id)), course.cards, P);
  const last = tests[tests.length - 1];
  return (
    <section className="card level">
      <p className="eyebrow">Szacowany poziom</p>
      <div className="row between">
        <p className="lvl-big">{est.current === 'start' ? 'Start' : est.current}</p>
        <p className="small muted">
          do {est.next}: <b>{Math.round(est.progress * 100)}%</b>
        </p>
      </div>
      <div className="bar thick">
        <i style={{ width: `${est.progress * 100}%` }} />
      </div>
      <div className="lvl-row">
        {est.perLevel.filter((l) => l.total > 0).map((l) => (
          <div key={l.level}>
            <span className="small">{l.level}</span>
            <div className="bar">
              <i style={{ width: `${Math.min(100, l.share * 100)}%` }} />
            </div>
            <span className="small muted">{l.known}/{l.total}</span>
          </div>
        ))}
      </div>
      <p className="small muted">
        Poziom liczę jako osiągnięty, gdy opanujesz 70% jego materiału, wliczając tematy z planu, których jeszcze nie wygenerowano.
        {last ? ` Ostatni test tygodniowy: ${Math.round(last.score * 100)}%.` : ''}
      </p>
    </section>
  );
}

function WeeksCard() {
  const logs = useApp((s) => s.logs);
  const settings = useApp((s) => s.progress.settings);
  const goal = (settings.weekly ?? defaultWeeklyGoals(settings.goalMin)).minutes;
  const weeks = weeklyStats(logs, 8);
  const max = Math.max(goal, ...weeks.map((w) => w.minutes));
  return (
    <section className="card">
      <p className="eyebrow">Tygodnie · minuty i nowe karty</p>
      <div className="cols weeks">
        {weeks.map((w) => (
          <div key={w.start} className="col" title={`${w.minutes} min, ${w.newCards} nowych kart`}>
            <span className="col-v">{w.minutes || ''}</span>
            <i style={{ height: `${(w.minutes / max) * 100}%` }} className={w.minutes >= goal ? 'hit' : ''} />
            <span className="col-l">{w.label}</span>
            <span className="col-l muted">{w.newCards ? `+${w.newCards}` : ''}</span>
          </div>
        ))}
      </div>
      <p className="small muted">Ciemny słupek oznacza osiągnięty cel tygodniowy ({goal} min). Pod datą: liczba nowych kart.</p>
    </section>
  );
}
