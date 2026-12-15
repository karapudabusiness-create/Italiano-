import { useEffect, useRef, useState } from 'react';
import { askJson, learnerContext, learnerLine, type Msg } from '../lib/ai';
import { getState } from '../lib/store';
import { activity, recordAnswer, resetActivity, useApp } from '../lib/store';
import { useCourse } from '../lib/useCourse';
import { listen, sttSupported, stopSpeaking } from '../lib/speech';
import { SpeechQueue, streamAsk } from '../lib/live';
import { SentenceSplitter } from '../engine/text';
import { TAG_LABEL, type ErrorTag } from '../engine/check';
import { addConversationWords } from './aiTasks';
import { AccentBar } from '../components/AccentBar';

/** Sytuacja do odegrania — wymyślona przez AI albo opisana przez ucznia */
interface Scenario {
  title: string;
  situation_pl: string; // co się dzieje (dla ucznia)
  goal_pl: string; // co uczeń ma osiągnąć
  role: string; // kim jest AI
  opening_it: string; // pierwsza kwestia AI
  twist: string; // komplikacja wprowadzana w trakcie
  phrases?: { it: string; pl: string }[]; // gotowe zwroty na start, na poziomie ucznia
}

interface Turn {
  role: 'user' | 'assistant';
  it: string;
  pl?: string;
  corr?: { ok: boolean; corrected?: string; explain?: string; tags: ErrorTag[] };
}

type Status = 'idle' | 'listening' | 'transcribing' | 'thinking' | 'speaking';

const VALID_TAGS = Object.keys(TAG_LABEL) as ErrorTag[];

const PLACES = [
  'bar w Rzymie rano', 'trattoria w Bolonii', 'kasa biletowa na dworcu Termini', 'recepcja hotelu we Florencji', 'apteka w Mediolanie',
  'targ warzywny w Neapolu', 'wypożyczalnia rowerów nad jeziorem Garda', 'mieszkanie do wynajęcia (rozmowa z właścicielem)', 'siłownia, pierwszy dzień',
  'impreza u znajomych Włochów', 'uniwersytet, sekretariat', 'sklep z ubraniami, zwrot towaru', 'autobus — pytasz kierowcę o przystanek', 'lodziarnia', 'biuro rzeczy znalezionych',
];

export function Live({ onExit }: { onExit: () => void }) {
  const course = useCourse();
  const rate = useApp((s) => s.progress.settings.ttsRate);
  const [phase, setPhase] = useState<'setup' | 'call' | 'summary'>('setup');
  const [scenario, setScenario] = useState<Scenario | null>(null);
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [status, setStatus] = useState<Status>('idle');
  const [interim, setInterim] = useState('');
  const [typed, setTyped] = useState('');
  const [autoMic, setAutoMic] = useState(sttSupported());
  const [showText, setShowText] = useState(true);
  const [hint, setHint] = useState<string | null>(null);
  const typedRef = useRef<HTMLInputElement>(null);
  /** numer bieżącego nasłuchu: spóźnione zdarzenia starego mikrofonu nie psują nowego */
  const listenId = useRef(0);
  const heard = useRef('');
  /** mikrofon naprawdę ruszył w bieżącym nasłuchu */
  const micOn = useRef(false);
  const [summary, setSummary] = useState<{ score: number; good: string; work: string; goal_done: boolean; words: { it: string; pl: string; es?: string }[] } | null>(null);
  const [added, setAdded] = useState(false);
  const queue = useRef(new SpeechQueue(rate));
  const stopMic = useRef<(abort?: boolean) => void>(() => {});
  const abort = useRef<AbortController | null>(null);
  const turnsRef = useRef<Turn[]>([]);
  const endRef = useRef<HTMLDivElement>(null);
  turnsRef.current = turns;

  useEffect(() => {
    resetActivity();
    const q = queue.current;
    return () => {
      q.stop();
      stopMic.current();
      abort.current?.abort();
    };
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, interim]);

  // ---------- sytuacja ----------
  async function makeScenario(description?: string) {
    setBusy(true);
    setErr(null);
    try {
      // sytuacje z programu ucznia mają pierwszeństwo przed ogólną listą miejsc
      const own = getState().progress.plan?.scenarios ?? [];
      const pool = own.length && Math.random() < 0.75 ? own : PLACES;
      const seed = description?.trim() || pool[Math.floor(Math.random() * pool.length)];
      const s = await askJson<Scenario>(
        learnerContext(course.cards, course.unitTitles),
        `Wymyśl krótką sytuację do rozmowy po włosku. ${description?.trim() ? `Uczeń opisał ją tak: "${seed}".` : `Miejsce: ${seed}.`}
Dopasuj ją do POZIOMU UCZNIA (zasady wyżej) i przerobionych tematów: cel ma być osiągalny znanymi słowami. Dla poziomu pre-A1 i A1 cel bardzo prosty (np. przywitać się i zamówić jedną rzecz), a komplikacja drobna. Ma być konkretny cel i jedna niespodziewana komplikacja w trakcie (np. brak miejsc, pomyłka, zmiana planów).
JSON: {"title":"krótki tytuł po polsku","situation_pl":"2 zdania po polsku: gdzie jesteś i co się dzieje","goal_pl":"cel ucznia, 1 zdanie po polsku","role":"kim jesteś Ty (AI), po polsku, z charakterem","opening_it":"Twoja pierwsza kwestia po włosku, 1–2 krótkie zdania na poziomie ucznia, kończy się prostym pytaniem","twist":"komplikacja, po polsku","phrases":[{"it":"4–6 krótkich zwrotów po włosku, których uczeń użyje w tej rozmowie, na jego poziomie","pl":"tłumaczenie"}]}`,
        { tier: 'quick', maxTokens: 900 },
      );
      setScenario(s);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nie udało się przygotować sytuacji.');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void makeScenario();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ---------- rozmowa ----------
  const userTurns = () => turnsRef.current.filter((t) => t.role === 'user').length;

  const system = (s: Scenario) =>
    `${learnerContext(course.cards, course.unitTitles)}
Prowadzisz ROZMOWĘ GŁOSOWĄ po włosku. Twoja rola: ${s.role}. Sytuacja: ${s.situation_pl}. Cel ucznia: ${s.goal_pl}.
Zasady: zacznij KAŻDĄ odpowiedź od bardzo krótkiej, naturalnej reakcji zakończonej kropką lub wykrzyknikiem (1–3 słowa, np. „Ah, perfetto!”, „Certo.”, „Mmm, capisco.”, „Davvero?”), jak człowiek w rozmowie, i dopiero potem mów dalej. Odpowiadaj WYŁĄCZNIE po włosku, 1–2 krótkie zdania (najwyżej ok. 20 słów), naturalnie jak w mówionej rozmowie, na poziomie ucznia (zasady wyżej). Jeśli uczeń ma wyraźny problem, uprość jeszcze bardziej i zadaj pytanie, na które wystarczy odpowiedzieć jednym-dwoma słowami. Bez emoji, bez nawiasów, bez didaskaliów, bez tłumaczeń. Zawsze zakończ pytaniem albo czymś, na co uczeń musi zareagować. Jeśli uczeń wtrąci słowo po polsku lub hiszpańsku, odpowiedz po włosku tak, jakby zrozumiał, i użyj poprawnego włoskiego słowa. Jeśli wypowiedź jest niezrozumiała, poproś o powtórzenie po włosku.
Po 2–3 wypowiedziach ucznia wprowadź komplikację: ${s.twist}. Gdy cel zostanie osiągnięty, zamknij rozmowę uprzejmie jednym zdaniem.`;

  function speakStream() {
    queue.current.onStart = () => setStatus('speaking');
  }

  async function aiTurn(history: Turn[]) {
    if (!scenario) return;
    setStatus('thinking');
    queue.current.reset();
    speakStream();
    const split = new SentenceSplitter({ quickFirst: true });
    let text = '';
    setTurns((t) => [...t, { role: 'assistant', it: '' }]);
    abort.current = new AbortController();
    try {
      const msgs: Msg[] = history.map((t) => ({ role: t.role, content: t.it }));
      await streamAsk(
        system(scenario),
        msgs,
        (chunk) => {
          text += chunk;
          setTurns((t) => {
            const c = [...t];
            c[c.length - 1] = { ...c[c.length - 1], it: text };
            return c;
          });
          split.push(chunk).forEach((s) => queue.current.add(s));
        },
        abort.current.signal,
      );
      split.flush().forEach((s) => queue.current.add(s));
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setErr(e instanceof Error ? e.message : 'Błąd AI');
      setStatus('idle');
      return;
    }
    await queue.current.idle();
    setStatus('idle');
    activity('ai');
    if (autoMicRef.current) startListening();
  }

  const autoMicRef = useRef(autoMic);
  autoMicRef.current = autoMic;

  function startListening() {
    if (!sttSupported()) return;
    queue.current.reset(); // mówienie przerywa AI
    stopMic.current(true); // poprzedni mikrofon, jeśli jeszcze wisi
    const id = ++listenId.current;
    const mine = () => id === listenId.current;
    setStatus('listening');
    setInterim('');
    setHint(null);
    setErr(null);
    heard.current = '';
    micOn.current = false;
    let gotAudio = false;
    // iPhone potrafi nie uruchomić mikrofonu bez stuknięcia — wtedy prosimy o stuknięcie zamiast wisieć na „Słucham…”
    const watchdog = window.setTimeout(() => {
      if (!mine() || gotAudio) return;
      listenId.current++;
      stopMic.current(true);
      setStatus('idle');
      setHint('Stuknij mikrofon i mów.');
    }, 10_000);
    stopMic.current = listen(
      (t) => {
        if (!mine()) return;
        gotAudio = true;
        heard.current = t;
        setInterim(t);
      },
      (error) => {
        window.clearTimeout(watchdog);
        if (!mine()) return;
        listenId.current++;
        setInterim('');
        const said = heard.current.trim();
        if (said) void userSays(said);
        else {
          setStatus('idle');
          if (error) setErr(error);
          else setHint('Nic nie usłyszałem. Stuknij mikrofon i spróbuj jeszcze raz.');
        }
      },
      {
        onStart: () => {
          if (!mine()) return;
          gotAudio = true;
          micOn.current = true;
        },
        onTranscribing: () => {
          if (mine()) setStatus('transcribing');
        },
        // rozmowa: krótsza cisza kończy wypowiedź, żeby AI odpowiadało szybciej
        silenceMs: 900,
      },
    );
  }

  async function correct(text: string, index: number) {
    try {
      const prev = turnsRef.current.slice(0, index).slice(-4).map((t) => (t.role === 'user' ? 'UCZEŃ: ' : 'AI: ') + t.it).join('\n');
      const r = await askJson<{ ok: boolean; corrected: string; explain: string; tags: string[] }>(
        `Jesteś nauczycielem włoskiego. ${learnerLine()} Oceniasz jedną wypowiedź ustną (transkrypcja z mikrofonu, więc ignoruj brak interpunkcji i wielkich liter).`,
        `Kontekst:\n${prev}\nWypowiedź ucznia: "${text}"\nJSON: {"ok":true/false,"corrected":"naturalna poprawna wersja","explain":"po polsku, 1 zdanie; pusty gdy ok","tags":["z listy: ${VALID_TAGS.join(', ')}"]}`,
        { tier: 'quick', maxTokens: 250 },
      );
      const tags = (r.tags ?? []).filter((t): t is ErrorTag => VALID_TAGS.includes(t as ErrorTag));
      recordAnswer(!!r.ok, tags);
      setTurns((t) => t.map((x, i) => (i === index ? { ...x, corr: { ok: !!r.ok, corrected: r.corrected, explain: r.explain, tags } } : x)));
    } catch {
      /* poprawka jest dodatkiem — rozmowa idzie dalej */
    }
  }

  async function userSays(text: string) {
    activity('ai');
    const history = [...turnsRef.current, { role: 'user' as const, it: text }];
    setTurns(history);
    void correct(text, history.length - 1);
    await aiTurn(history);
  }

  async function begin() {
    if (!scenario) return;
    setPhase('call');
    setTurns([{ role: 'assistant', it: scenario.opening_it }]);
    queue.current.reset();
    speakStream();
    queue.current.add(scenario.opening_it);
    await queue.current.idle();
    setStatus('idle');
    if (autoMicRef.current) startListening();
  }

  function micButton() {
    if (status === 'listening') {
      // mikrofon działa: stuknięcie kończy wypowiedź i wysyła ją; nie ruszył: startujemy od nowa (w reakcji na stuknięcie)
      if (micOn.current || heard.current.trim()) return stopMic.current();
      startListening();
      return;
    }
    if (status === 'transcribing') return;
    if (status === 'speaking') {
      queue.current.reset();
      setStatus('idle');
    }
    if (status !== 'thinking') startListening();
  }


  async function finish() {
    queue.current.stop();
    stopMic.current();
    abort.current?.abort();
    stopSpeaking();
    setPhase('summary');
    if (!scenario || userTurns() === 0) return;
    try {
      setSummary(
        await askJson(
          learnerContext(course.cards, course.unitTitles),
          `Rozmowa głosowa ucznia. Sytuacja: ${scenario.situation_pl} Cel: ${scenario.goal_pl}\n${turnsRef.current.map((t) => (t.role === 'user' ? 'UCZEŃ: ' : 'AI: ') + t.it).join('\n')}\n\nOceń po polsku. JSON: {"score":0-10,"goal_done":true/false,"good":"co wyszło dobrze, 1–2 zdania","work":"nad czym pracować, konkretnie, 1–2 zdania","words":[{"it":"5–8 przydatnych słów/zwrotów z tej sytuacji, których uczeń nie użył albo użył źle","pl":"…","es":"…"}]}`,
          { tier: 'quick', maxTokens: 900 },
        ),
      );
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nie udało się ocenić rozmowy.');
    }
  }

  // ---------- widoki ----------
  if (phase === 'setup')
    return (
      <div className="stack-gap">
        <p className="muted">Rozmawiasz głosem, bez klikania. AI odpowiada od razu, a mikrofon sam włącza się na Twoją kolej. Poprawki widzisz na ekranie.</p>
        {err && <p className="error">{err}</p>}
        <div className="card scenario">
          <p className="eyebrow">Sytuacja</p>
          {busy ? (
            <p className="muted">AI wymyśla sytuację…</p>
          ) : !scenario ? (
            <p className="muted">Nie udało się przygotować sytuacji. Kliknij „Losuj inną”, żeby spróbować ponownie.</p>
          ) : (
            <>
              <h3 className="h3">{scenario.title}</h3>
              <p>{scenario.situation_pl}</p>
              <p>
                <b>Twój cel:</b> {scenario.goal_pl}
              </p>
              {!!scenario.phrases?.length && (
                <>
                  <p className="eyebrow">Przydatne zwroty</p>
                  <ul className="wordlist">
                    {scenario.phrases.map((ph) => (
                      <li key={ph.it}>
                        <b lang="it">{ph.it}</b> {ph.pl}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              <p className="small muted">Uwaga: w trakcie może coś pójść nie tak.</p>
            </>
          )}
          <div className="row">
            <button className="btn primary" onClick={begin} disabled={busy || !scenario}>
              Zaczynamy
            </button>
            <button className="btn ghost" onClick={() => makeScenario()} disabled={busy}>
              Losuj inną
            </button>
          </div>
        </div>
        <div className="card">
          <p className="eyebrow">Albo opisz własną</p>
          <form
            className="answer"
            onSubmit={(e) => {
              e.preventDefault();
              if (custom.trim()) void makeScenario(custom);
            }}
          >
            <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="np. zgubiłem bilet w pociągu do Pizy" />
            <button className="btn small primary" disabled={busy || !custom.trim()}>
              Utwórz
            </button>
          </form>
        </div>
        {!sttSupported() && <p className="small muted">Mikrofon w tej przeglądarce nie działa, więc odpowiadasz pisząc albo dyktowaniem z klawiatury (ustaw język włoski).</p>}
      </div>
    );

  return (
    <div className="sess live">
      <div className="sess-top">
        <button className="iconbtn" onClick={phase === 'summary' ? onExit : finish} aria-label={phase === 'summary' ? 'Zamknij' : 'Zakończ rozmowę'}>
          ✕
        </button>
        <p className="live-title">{scenario?.title}</p>
        {phase === 'call' && (
          <button className="btn small ghost" onClick={() => setShowText((s) => !s)}>
            {showText ? 'Ukryj tekst' : 'Pokaż tekst'}
          </button>
        )}
      </div>
      <div className="sess-body">
        <div className="pad chat">
          {scenario && phase === 'call' && (
            <p className="small muted goal">
              🎯 {scenario.goal_pl}
            </p>
          )}
          {scenario && phase === 'call' && !!scenario.phrases?.length && (
            <details className="small live-phrases">
              <summary>Przydatne zwroty</summary>
              <ul className="wordlist">
                {scenario.phrases.map((ph) => (
                  <li key={ph.it}>
                    <b lang="it">{ph.it}</b> {ph.pl}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {turns.map((t, i) => (
            <div key={i} className={'msg ' + t.role}>
              <div className={'bubble' + (t.role === 'assistant' && !showText ? ' blur' : '')}>{t.it || '…'}</div>
              {t.corr && (
                <div className={'corr ' + (t.corr.ok ? 'ok' : 'bad')}>
                  {t.corr.ok ? '✓ ' : '✎ '}
                  {t.corr.ok && (t.corr.corrected ?? '').toLowerCase().replace(/[^\p{L} ]/gu, '') === t.it.toLowerCase().replace(/[^\p{L} ]/gu, '') ? 'Dobrze!' : <b>{t.corr.corrected}</b>}
                  {t.corr.explain && <span>{t.corr.explain}</span>}
                </div>
              )}
            </div>
          ))}
          {interim && (
            <div className="msg user">
              <div className="bubble interim">{interim}</div>
            </div>
          )}
          {err && <p className="error">{err}</p>}
          {phase === 'summary' && (
            <div className="card">
              <p className="eyebrow">Ocena rozmowy</p>
              {!summary ? (
                <p className="muted">{userTurns() ? 'AI ocenia rozmowę…' : 'Rozmowa zakończona bez Twoich wypowiedzi.'}</p>
              ) : (
                <>
                  <p className="bigscore small">{summary.score}/10</p>
                  <p>{summary.goal_done ? '🎯 Cel osiągnięty!' : '🎯 Cel jeszcze nie osiągnięty, spróbuj ponownie.'}</p>
                  <p>
                    <b>Dobrze:</b> {summary.good}
                  </p>
                  <p>
                    <b>Do pracy:</b> {summary.work}
                  </p>
                  {summary.words?.length > 0 && (
                    <>
                      <ul className="wordlist">
                        {summary.words.map((w) => (
                          <li key={w.it}>
                            <b>{w.it}</b> {w.pl}
                          </li>
                        ))}
                      </ul>
                      <button
                        className="btn primary"
                        disabled={added}
                        onClick={() => {
                          addConversationWords(summary.words);
                          setAdded(true);
                        }}
                      >
                        {added ? 'Dodane do powtórek' : 'Dodaj te słowa do powtórek'}
                      </button>
                    </>
                  )}
                </>
              )}
              <button className="btn ghost" onClick={onExit}>
                Gotowe
              </button>
            </div>
          )}
          <div ref={endRef} />
        </div>
      </div>
      {phase === 'call' && (
        <div className="live-controls">
          <p className="live-status">
            {status === 'listening' ? 'Słucham… mów po włosku. Skończę sam, gdy przestaniesz mówić' : status === 'transcribing' ? 'Zamieniam mowę na tekst…' : status === 'idle' && hint ? hint : status === 'thinking' ? 'AI myśli…' : status === 'speaking' ? 'AI mówi. Stuknij, żeby przerwać' : sttSupported() ? 'Stuknij i mów' : 'Napisz odpowiedź'}
          </p>
          {sttSupported() ? (
            <button className={'live-mic ' + status} onClick={micButton} disabled={status === 'thinking' || status === 'transcribing'} aria-label="Mikrofon">
              <svg viewBox="0 0 24 24" width="34" height="34">
                <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                <path d="M5 11a7 7 0 0 0 14 0M12 18v3" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
              </svg>
            </button>
          ) : null}
          <form
            className="answer"
            onSubmit={(e) => {
              e.preventDefault();
              if (typed.trim() && status !== 'thinking') {
                const t = typed.trim();
                setTyped('');
                void userSays(t);
              }
            }}
          >
            <input ref={typedRef} value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="…albo napisz" lang="it" autoCapitalize="sentences" />
            <button className="btn small" disabled={!typed.trim() || status === 'thinking'}>
              Wyślij
            </button>
          </form>
          <AccentBar target={typedRef} value={typed} onChange={setTyped} />
          <div className="row between live-opts">
            {sttSupported() && (
              <label className="small">
                <input type="checkbox" checked={autoMic} onChange={(e) => setAutoMic(e.target.checked)} /> Mikrofon sam po odpowiedzi AI
              </label>
            )}
            <button className="btn small ghost" onClick={finish}>
              Zakończ i oceń
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
