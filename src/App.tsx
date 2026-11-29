import { lazy, Suspense, useEffect, useState } from 'react';
import { Today } from './views/Today';
import type { SessionKind, Task } from './engine/session';
import { useApp } from './lib/store';
import { cloudEnabled } from './lib/supabase';
import { Welcome } from './views/Welcome';
import { Splash } from './components/Splash';
import { Onboarding } from './views/Onboarding';
import { Consent } from './views/Consent';
import { PushPrompt } from './components/PushPrompt';
import { NewPassword } from './views/NewPassword';
import { PRIVACY_VERSION, acceptPrivacy, consentPending } from './lib/consent';
import { useCourse } from './lib/useCourse';
import { useAutoWriteNext } from './views/aiTasks';
import { aiAvailable } from './lib/ai';
import { reviewDue, runWeeklyReview } from './lib/review';
import { logVisit } from './lib/visits';
import { stopSpeaking } from './lib/speech';

/** Minimalny czas ekranu ładowania od otwarcia aplikacji (ms) */
const SPLASH_MS = 1200;

// pozostałe ekrany ładowane na żądanie — pierwszy ekran otwiera się szybciej na słabym internecie
const Course = lazy(() => import('./views/Course').then((m) => ({ default: m.Course })));
const Ai = lazy(() => import('./views/Ai').then((m) => ({ default: m.Ai })));
const Stats = lazy(() => import('./views/Stats').then((m) => ({ default: m.Stats })));
const SettingsView = lazy(() => import('./views/SettingsView').then((m) => ({ default: m.SettingsView })));
// panel administratora ładowany tylko po wejściu w niego (dane i tak wydaje serwer wyłącznie administratorowi)
const Admin = lazy(() => import('./views/Admin').then((m) => ({ default: m.Admin })));
const SessionView = lazy(() => import('./views/Session').then((m) => ({ default: m.SessionView })));

const Loading = () => <p className="muted loading">Ładuję…</p>;

type Tab = 'oggi' | 'corso' | 'ai' | 'progressi' | 'ustawienia' | 'admin';

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'oggi', label: 'Dziś', icon: <path d="M12 3a9 9 0 1 0 9 9M12 7v5l3 2" /> },
  { id: 'corso', label: 'Kurs', icon: <path d="M4 5h7a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-5a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h5z" /> },
  { id: 'ai', label: 'AI', icon: <path d="M4 5h16v11H9l-5 4zM8 10h8M8 13h5" /> },
  { id: 'progressi', label: 'Postępy', icon: <path d="M5 20V11M12 20V5M19 20v-6" /> },
];

interface Active {
  kind: SessionKind;
  unitId?: string;
  tasks?: Task[];
  weakIds?: string[];
  milestone?: string;
  key: number;
}

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || 'oggi');
  const [active, setActive] = useState<Active | null>(null);
  const [prevTab, setPrevTab] = useState<Tab>('oggi');
  const openSettings = () => {
    if (tab === 'ustawienia' || tab === 'admin') return setTab(prevTab);
    setPrevTab(tab);
    setTab('ustawienia');
  };

  useEffect(() => {
    history.replaceState(null, '', '#' + tab);
    window.scrollTo(0, 0);
  }, [tab]);

  const [splashDone, setSplashDone] = useState(() => performance.now() >= SPLASH_MS);
  useEffect(() => {
    if (splashDone) return;
    const t = setTimeout(() => setSplashDone(true), SPLASH_MS - performance.now());
    return () => clearTimeout(t);
  }, [splashDone]);
  const session = useApp((s) => s.session);
  const authReady = useApp((s) => s.authReady);
  // „bez logowania” obowiązuje do zamknięcia aplikacji — przy kolejnym uruchomieniu ekran logowania wraca
  const [skipped, setSkipped] = useState(() => {
    try {
      return sessionStorage.getItem('italiano.skipLogin') === '1';
    } catch {
      return false;
    }
  });

  const pulled = useApp((s) => s.pulled);
  const consentVersion = useApp((s) => s.progress.consent?.version);
  // link z maila „Nie pamiętasz hasła?” otwiera aplikację z ?reset=1: najpierw nowe hasło
  const [recovery, setRecovery] = useState(() => new URLSearchParams(window.location.search).get('reset') === '1');
  const profile = useApp((s) => s.progress.profile);
  const [redo, setRedo] = useState(false);
  // formularz zostaje na ekranie od ułożenia profilu aż do „Zaczynamy” na ekranie z gotowym programem
  const [onboarding, setOnboarding] = useState(false);

  // zgoda zaznaczona na ekranie logowania: zapis po wejściu (z kontem po pobraniu danych z chmury, bez konta od razu).
  // Sprawdzane przy każdym renderze, bo wejście bez konta nie zmienia żadnej z obserwowanych wartości.
  useEffect(() => {
    if (consentVersion !== PRIVACY_VERSION && consentPending() && (!cloudEnabled || !session || pulled)) void acceptPrivacy();
  });

  // zmiana zakładki ucisza głos z poprzedniego ekranu (np. próbkę z Ustawień)
  useEffect(() => {
    stopSpeaking();
  }, [tab]);

  // statystyki odwiedzin: raz na otwarcie, gdy wiadomo już, czy użytkownik jest zalogowany
  useEffect(() => {
    if (authReady) logVisit();
  }, [authReady]);

  // otwarta sesja zakrywa cały ekran: strona pod spodem nie przewija się (i nie pokazuje paska przewijania)
  useEffect(() => {
    document.documentElement.classList.toggle('locked', !!active);
    return () => document.documentElement.classList.remove('locked');
  }, [active]);

  const start = (kind: SessionKind, unitId?: string, tasks?: Task[], weakIds?: string[]) => setActive({ kind, unitId, tasks, weakIds, key: Date.now() });

  // 1) ekran ładowania (logo + nazwa), 2) logowanie, jeśli trzeba, 3) aplikacja
  if (!splashDone || (cloudEnabled && !authReady)) return <Splash />;
  if (cloudEnabled && !session && !skipped)
    return (
      <Welcome
        onSkip={() => {
          try {
            sessionStorage.setItem('italiano.skipLogin', '1');
          } catch {
            /* tryb prywatny */
          }
          setSkipped(true);
        }}
      />
    );

  // 4) formularz startowy — dopiero gdy wiadomo, czy użytkownik nie wypełnił go już na innym urządzeniu
  if (recovery && session)
    return (
      <NewPassword
        onDone={() => {
          window.history.replaceState(null, '', window.location.pathname + window.location.hash);
          setRecovery(false);
        }}
      />
    );
  if (cloudEnabled && session && !pulled) return <Splash />;
  // zgoda zaznaczona na ekranie logowania zapisuje się sama; osobny ekran tylko dla kont sprzed polityki
  // (albo po jej zmianie), które nie przechodzą już przez ekran logowania
  if (consentVersion !== PRIVACY_VERSION && !consentPending()) return <Consent />;
  if (!profile || redo || onboarding)
    return (
      <Onboarding
        initial={redo ? profile : undefined}
        onCancel={redo ? () => setRedo(false) : undefined}
        onPlanning={() => setOnboarding(true)}
        onDone={() => {
          setRedo(false);
          setOnboarding(false);
          setTab('oggi');
        }}
      />
    );

  return (
    <div className="app">
      <AutoWrite />
      {!active && <PushPrompt />}
      <main>
        <Suspense fallback={<Loading />}>
        {tab === 'oggi' && <Today start={(k) => start(k)} openAi={() => setTab('ai')} startExam={(tasks, milestone) => setActive({ kind: 'milestone', tasks, milestone, key: Date.now() })} />}
        {tab === 'corso' && <Course startUnit={(u) => start('new', u)} />}
        {tab === 'ai' && <Ai startDrill={(t) => start('weak', undefined, t)} />}
        {tab === 'progressi' && <Stats start={(k) => start(k)} trainIds={(ids) => start('weak', undefined, undefined, ids)} />}
        {tab === 'ustawienia' && <SettingsView openAdmin={() => setTab('admin')} editProfile={() => setRedo(true)} />}
        {tab === 'admin' && <Admin onClose={() => setTab('ustawienia')} />}
        </Suspense>
      </main>
      {!active && (
        <button className={'gear' + (tab === 'ustawienia' || tab === 'admin' ? ' on' : '')} onClick={openSettings} aria-label={tab === 'ustawienia' || tab === 'admin' ? 'Zamknij ustawienia' : 'Ustawienia'}>
          {tab === 'ustawienia' || tab === 'admin' ? (
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3 1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8 1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" />
            </svg>
          )}
        </button>
      )}
      <nav className="tabs" aria-label="Nawigacja">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {t.icon}
            </svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {active && (
        <Suspense fallback={<div className="sess"><Loading /></div>}>
          <SessionView
            key={active.key}
            kind={active.kind}
            unitId={active.unitId}
            presetTasks={active.tasks}
            weakIds={active.weakIds}
            milestone={active.milestone}
            onClose={() => setActive(null)}
            onStart={(k) => start(k)}
            onOpenAi={() => {
              setActive(null);
              setTab('ai');
            }}
          />
        </Suspense>
      )}
    </div>
  );
}

/** Następna lekcja z programu AI pisze się w tle, zanim uczeń do niej dojdzie */
function AutoWrite() {
  const course = useCourse();
  useAutoWriteNext(course, aiAvailable());
  // cotygodniowy przegląd AI: raz na otwarcie aplikacji sprawdza, czy minął tydzień od poprzedniego
  useEffect(() => {
    const t = window.setTimeout(() => {
      if (aiAvailable() && reviewDue()) void runWeeklyReview(course);
    }, 4000);
    return () => clearTimeout(t);
    // wystarczy przy starcie; course zmienia się po każdej odpowiedzi
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return null;
}
