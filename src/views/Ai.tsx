import { useEffect, useRef, useState } from 'react';
import { askJson, aiAvailable, learnerContext, learnerLevel, type Msg } from '../lib/ai';
import { AccentBar } from '../components/AccentBar';
import { activity, resetActivity, recordAnswer, useApp } from '../lib/store';
import { useCourse } from '../lib/useCourse';
import { speak, listen, sttSupported, ttsSupported } from '../lib/speech';
import { TAG_LABEL, type ErrorTag } from '../engine/check';
import { weakTags } from '../engine/pace';
import { addConversationWords, drillToTasks, weakDrill } from './aiTasks';
import type { Task } from '../engine/session';
import { Live } from './Live';

type Tool = 'live' | 'chat' | 'write' | 'listen' | 'drill';

const SCENES = [
  { id: 'bar', t: 'Al bar', d: 'Zamawiasz śniadanie u baristy', role: 'barista in un bar di Roma, simpatico e veloce' },
  { id: 'rist', t: 'Al ristorante', d: 'Kolacja, pytania o menu, rachunek', role: 'cameriere in una trattoria' },
  { id: 'stazione', t: 'In stazione', d: 'Kupujesz bilet, pytasz o peron', role: 'impiegato della biglietteria di Trenitalia' },
  { id: 'strada', t: 'Chiedere la strada', d: 'Pytasz przechodnia o drogę', role: 'passante gentile in centro città' },
  { id: 'amico', t: 'Nuovo amico', d: 'Poznajesz kogoś na imprezie', role: 'ragazzo/ragazza italiano/a curioso/a a una festa, fa domande personali semplici' },
  { id: 'casa', t: 'L’appartamento', d: 'Rozmowa z właścicielem mieszkania', role: 'proprietario di un appartamento in affitto' },
  { id: 'farmacia', t: 'In farmacia', d: 'Opisujesz objawy, prosisz o lek', role: 'farmacista' },
  { id: 'libero', t: 'Conversazione libera', d: 'Rozmowa o czym chcesz', role: 'amico italiano paziente che parla di qualsiasi argomento' },
];

interface Props {
  startDrill: (tasks: Task[]) => void;
}

export function Ai({ startDrill }: Props) {
  const [tool, setTool] = useState<Tool | null>(null);
  const session = useApp((s) => s.session);
  const available = aiAvailable();
  useEffect(() => {
    resetActivity();
  }, [tool]);

  return (
    <div className="view">
      <header className={'top' + (tool ? ' with-back' : '')}>
        <div>
          <p className="eyebrow">Ćwiczenia z AI</p>
          <h1 className="h1">Conversazione</h1>
        </div>
      </header>
      {tool && (
        // obok zębatki w prawym górnym rogu, żeby nie nachodził na tytuł
        <button className="backbtn" onClick={() => setTool(null)} aria-label="Wróć do listy ćwiczeń AI">
          ← Wróć
        </button>
      )}
      {!available && (
        <p className="card">{session ? 'AI jest chwilowo niedostępne.' : 'Zaloguj się w zakładce Ustawienia. AI działa przez Twoje konto, a klucz API jest bezpiecznie na serwerze.'}</p>
      )}
      {!tool && (
        <div className="tools">
          <button className="tool featured" onClick={() => setTool('live')} disabled={!available}>
            <b>Rozmowa na żywo</b>
            <span>Mówisz, AI odpowiada głosem od razu. Sytuacje wymyśla AI albo Ty, a w trakcie coś może pójść nie tak.</span>
          </button>
          <button className="tool" onClick={() => setTool('chat')} disabled={!available}>
            <b>Scenki i rozmowa</b>
            <span>Rozmawiasz z „kelnerem”, „kasjerem” albo nowym znajomym. Każda Twoja wypowiedź dostaje poprawkę.</span>
          </button>
          <button className="tool" onClick={() => setTool('write')} disabled={!available}>
            <b>Pisanie</b>
            <span>Krótkie zadanie na Twoim poziomie. AI ocenia tekst i rozpisuje błędy.</span>
          </button>
          <button className="tool" onClick={() => setTool('listen')} disabled={!available}>
            <b>Słuchanie</b>
            <span>Dialog ułożony ze słów, które znasz, plus pytania sprawdzające.</span>
          </button>
          <button className="tool" onClick={() => setTool('drill')} disabled={!available}>
            <b>Trening słabych punktów</b>
            <span>Zdania ułożone pod Twoje najczęstsze błędy.</span>
          </button>
        </div>
      )}
      {tool === 'live' && <Live onExit={() => setTool(null)} />}
      {tool === 'chat' && <Chat />}
      {tool === 'write' && <Writing />}
      {tool === 'listen' && <Listening />}
      {tool === 'drill' && <DrillStart startDrill={startDrill} />}
    </div>
  );
}

// ------------------------------------------------------------
interface Turn {
  role: 'user' | 'assistant';
  it: string;
  pl?: string;
  corr?: { ok: boolean; corrected?: string; explain?: string; tags?: string[] };
  hints?: string[];
}

const VALID_TAGS = Object.keys(TAG_LABEL) as ErrorTag[];

function Chat() {
  const course = useCourse();
  const rate = useApp((s) => s.progress.settings.ttsRate);
  const [scene, setScene] = useState<(typeof SCENES)[number] | null>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [val, setVal] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showPl, setShowPl] = useState<Record<number, boolean>>({});
  // początkujący od razu widzą tłumaczenie kwestii AI
  const [plDefault] = useState(() => learnerLevel().beginner);
  const plShown = (i: number) => showPl[i] ?? plDefault;
  const inputRef = useRef<HTMLInputElement>(null);
  const [summary, setSummary] = useState<{ score: number; good: string; work: string; words: { it: string; pl: string; es?: string }[] } | null>(null);
  const [added, setAdded] = useState(false);
  const [mic, setMic] = useState(false);
  const stopMic = useRef<() => void>(() => {});
  const endRef = useRef<HTMLDivElement>(null);

  // klamry: nowsze przeglądarki zwracają z scrollIntoView obietnicę, a efekt może zwracać tylko funkcję
  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' });
  }, [turns, busy]);

  const system = (s: (typeof SCENES)[number]) =>
    learnerContext(course.cards, course.unitTitles) +
    `\nProwadzisz scenkę po włosku. Twoja rola: ${s.role}. Mów naturalnie, ale na poziomie ucznia (zasady wyżej): 1–2 krótkie zdania, zawsze zakończ prostym pytaniem, na które uczeń odpowie znanymi słowami. Nie przechodź na polski w replice. Podpowiedzi (hints) to gotowe, krótkie odpowiedzi ucznia na Twoje pytanie, ułożone ze znanych mu słów.`;

  const transcript = (ts: Turn[]): Msg[] => ts.map((t) => ({ role: t.role, content: t.it }));

  async function begin(s: (typeof SCENES)[number]) {
    setScene(s);
    setTurns([]);
    setSummary(null);
    setBusy(true);
    setErr(null);
    try {
      const r = await askJson<{ reply: string; reply_pl: string; hints: string[] }>(
        system(s),
        'Rozpocznij scenkę pierwszą kwestią. JSON: {"reply":"po włosku","reply_pl":"tłumaczenie","hints":["2 proste odpowiedzi, które uczeń może powiedzieć po włosku"]}',
        { tier: 'quick', maxTokens: 500 },
      );
      if (!r?.reply?.trim()) throw new Error('AI nie rozpoczęło scenki. Spróbuj ponownie.');
      setTurns([{ role: 'assistant', it: r.reply, pl: r.reply_pl, hints: Array.isArray(r.hints) ? r.hints.slice(0, 3) : [] }]);
      if (ttsSupported()) void speak(r.reply, rate, { provider: 'eleven' });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    if (!scene || !val.trim() || busy) return;
    activity('ai');
    const text = val.trim();
    setVal('');
    const next: Turn[] = [...turns, { role: 'user', it: text }];
    setTurns(next);
    setBusy(true);
    setErr(null);
    try {
      const r = await askJson<{ reply: string; reply_pl: string; correction: Turn['corr']; hints: string[] }>(
        system(scene),
        [
          ...transcript(next.slice(0, -1)),
          {
            role: 'user',
            content: `Wypowiedź ucznia: "${text}"\nOceń ją i kontynuuj scenkę. JSON: {"correction":{"ok":true/false,"corrected":"naturalna poprawna wersja (gdy ok, to samo albo bardziej naturalnie)","explain":"po polsku, 1–2 zdania; pusty gdy ok","tags":["z listy: ${VALID_TAGS.join(', ')}"]},"reply":"Twoja kwestia po włosku","reply_pl":"tłumaczenie","hints":["2 możliwe odpowiedzi ucznia po włosku"]}`,
          },
        ],
        { tier: 'quick', maxTokens: 700 },
      );
      const tags = (r.correction?.tags ?? []).filter((t): t is ErrorTag => VALID_TAGS.includes(t as ErrorTag));
      recordAnswer(!!r.correction?.ok, tags);
      setTurns((ts) => {
        const c = [...ts];
        c[c.length - 1] = { ...c[c.length - 1], corr: { ...r.correction!, tags } };
        return [...c, { role: 'assistant', it: r.reply, pl: r.reply_pl, hints: r.hints?.slice(0, 3) }];
      });
      if (ttsSupported()) void speak(r.reply, rate, { provider: 'eleven' });
      activity('ai');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(false);
    }
  }

  async function finish() {
    if (!scene) return;
    setBusy(true);
    try {
      const r = await askJson<{ score: number; good: string; work: string; words: { it: string; pl: string; es?: string }[] }>(
        learnerContext(course.cards, course.unitTitles),
        `Oto rozmowa ucznia (scenka: ${scene.t}):\n${turns.map((t) => (t.role === 'user' ? 'UCZEŃ: ' : 'AI: ') + t.it).join('\n')}\n\nOceń po polsku. JSON: {"score":0-10,"good":"co wyszło dobrze (1–2 zdania)","work":"nad czym pracować (1–2 zdania, konkretnie)","words":[{"it":"5–8 przydatnych słów/zwrotów z tej scenki, których uczeń nie użył albo użył źle","pl":"…","es":"…"}]}`,
        { tier: 'quick', maxTokens: 900 },
      );
      setSummary(r);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(false);
    }
  }

  if (!scene)
    return (
      <div className="tools">
        {SCENES.map((s) => (
          <button key={s.id} className="tool" onClick={() => begin(s)}>
            <b>{s.t}</b>
            <span>{s.d}</span>
          </button>
        ))}
      </div>
    );

  return (
    <div className="chat">
      <p className="eyebrow">{scene.t}</p>
      {turns.map((t, i) => (
        <div key={i} className={'msg ' + t.role}>
          <div className="bubble" onClick={() => t.role === 'assistant' && setShowPl((s) => ({ ...s, [i]: !plShown(i) }))}>
            {t.it}
            {t.role === 'assistant' && plShown(i) && <span className="pl">{t.pl}</span>}
          </div>
          {t.role === 'assistant' && (
            <div className="msg-tools">
              {ttsSupported() && (
                <button className="btn link" onClick={() => speak(t.it, rate, { provider: 'eleven' })}>
                  odsłuchaj
                </button>
              )}
              <button className="btn link" onClick={() => setShowPl((s) => ({ ...s, [i]: !plShown(i) }))}>
                {plShown(i) ? 'ukryj tłumaczenie' : 'tłumaczenie'}
              </button>
            </div>
          )}
          {t.corr && (
            <div className={'corr ' + (t.corr.ok ? 'ok' : 'bad')}>
              {t.corr.ok ? '✓ ' : '✎ '}
              {t.corr.ok && t.corr.corrected?.trim() === t.it.trim() ? 'Dobrze!' : <b>{t.corr.corrected}</b>}
              {t.corr.explain && <span>{t.corr.explain}</span>}
            </div>
          )}
          {t.role === 'assistant' && i === turns.length - 1 && t.hints && !summary && (
            <div className="hints">
              {t.hints.map((h) => (
                <button key={h} className="chip" onClick={() => setVal(h)}>
                  {h}
                </button>
              ))}
            </div>
          )}
        </div>
      ))}
      {busy && <p className="muted small">AI pisze…</p>}
      {err && <p className="error">{err}</p>}
      {summary ? (
        <div className="card">
          <p className="eyebrow">Ocena rozmowy</p>
          <p className="bigscore small">{summary.score}/10</p>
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
          <button className="btn ghost" onClick={() => setScene(null)}>
            Nowa scenka
          </button>
        </div>
      ) : (
        <>
          <form
            className="answer sticky"
            onSubmit={(e) => {
              e.preventDefault();
              void send();
            }}
          >
            <input ref={inputRef} value={val} onChange={(e) => setVal(e.target.value)} placeholder="Odpowiedz po włosku…" lang="it" autoCapitalize="sentences" disabled={busy} />
            {sttSupported() && (
              <button
                type="button"
                className={'mic' + (mic ? ' on' : '')}
                onClick={() => {
                  if (mic) return stopMic.current();
                  setMic(true);
                  stopMic.current = listen((t) => setVal(t), () => setMic(false));
                }}
                aria-label="Mów"
              >
                <svg viewBox="0 0 24 24" width="22" height="22">
                  <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
                </svg>
              </button>
            )}
            <button className="btn small primary" disabled={busy || !val.trim()}>
              Wyślij
            </button>
          </form>
          <AccentBar target={inputRef} value={val} onChange={setVal} disabled={busy} />
          <div ref={endRef} />
          {turns.filter((t) => t.role === 'user').length >= 3 && (
            <button className="btn ghost" onClick={finish} disabled={busy}>
              Zakończ i oceń rozmowę
            </button>
          )}
        </>
      )}
    </div>
  );
}

// ------------------------------------------------------------
function Writing() {
  const course = useCourse();
  const [task, setTask] = useState<{ task_pl: string; example_start: string; words: { it: string; pl: string }[] } | null>(null);
  const areaRef = useRef<HTMLTextAreaElement>(null);
  const minWords = learnerLevel().cefr === 'pre-A1' ? 3 : learnerLevel().beginner ? 5 : 8;
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [res, setRes] = useState<{ score: number; corrected: string; errors: { wrong: string; right: string; explain: string; tag?: string }[]; comment: string } | null>(null);

  async function newTask() {
    setBusy(true);
    setErr(null);
    setRes(null);
    setText('');
    try {
      const t = await askJson<{ task_pl?: string; example_start?: string; words?: { it: string; pl: string }[] }>(
        learnerContext(course.cards, course.unitTitles),
        'Wymyśl jedno krótkie zadanie pisemne dopasowane do POZIOMU UCZNIA (zasady wyżej), przerobionych tematów oraz jego celu. Uczeń musi dać radę je wykonać samymi znanymi słowami i gramatyką, którą już ćwiczył — jeśli zna niewiele, poproś np. o przedstawienie się, zamówienie czegoś albo opis jednej rzeczy w 2–3 zdaniach. Polecenie ma jasno mówić, ile zdań napisać i o czym. Dodaj 5–8 przydatnych słów lub zwrotów do tego zadania (głównie znanych uczniowi). JSON: {"task_pl":"polecenie po polsku","example_start":"przykładowy początek po włosku, 2–5 słów","words":[{"it":"…","pl":"…"}]}',
        { tier: 'quick', maxTokens: 800 },
      );
      if (!t?.task_pl?.trim()) throw new Error('AI nie podało zadania. Spróbuj ponownie.');
      setTask({ task_pl: t.task_pl.trim(), example_start: (t.example_start ?? '').trim(), words: Array.isArray(t.words) ? t.words.filter((w) => w?.it).slice(0, 8) : [] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(false);
    }
  }

  async function grade() {
    if (!task) return;
    activity('ai');
    setBusy(true);
    try {
      const r = await askJson<NonNullable<typeof res>>(
        learnerContext(course.cards, course.unitTitles),
        `Zadanie: ${task.task_pl}\nTekst ucznia:\n${text}\n\nPopraw tekst. Oceniaj życzliwie, względem poziomu ucznia: proste, poprawne zdania to dobry wynik. Poprawiona wersja ma zostać prosta i bliska tekstowi ucznia, bez słów spoza jego poziomu. JSON: {"score":0-10,"corrected":"cały poprawiony tekst, naturalny włoski","errors":[{"wrong":"fragment ucznia","right":"poprawnie","explain":"po polsku, krótko","tag":"jeden z: ${VALID_TAGS.join(', ')}"}],"comment":"1–2 zdania po polsku: co dobrze, co poprawić"}`,
        { tier: 'default', maxTokens: 1500 },
      );
      setRes(r);
      for (const e of r.errors ?? []) if (VALID_TAGS.includes(e.tag as ErrorTag)) recordAnswer(false, [e.tag as ErrorTag]);
      recordAnswer(true, []);
      activity('ai');
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(false);
    }
  }

  useEffect(() => {
    void newTask();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="stack-gap">
      {busy && !task && <p className="card muted">AI układa zadanie…</p>}
      {err && (
        <div className="card">
          <p className="error">{err}</p>
          {!task && (
            <button className="btn primary" onClick={newTask} disabled={busy}>
              Spróbuj ponownie
            </button>
          )}
        </div>
      )}
      {task && (
        <div className="card">
          <p className="eyebrow">Zadanie</p>
          <p>{task.task_pl}</p>
          {task.example_start && <p className="muted small">Na początek: {task.example_start}…</p>}
          {task.words.length > 0 && (
            <>
              <p className="eyebrow">Przydatne słowa</p>
              <div className="hints">
                {task.words.map((w) => (
                  <span key={w.it} className="chip static">
                    <b lang="it">{w.it}</b> {w.pl}
                  </span>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      {!res && task && (
        <>
          <textarea ref={areaRef} value={text} onChange={(e) => { setText(e.target.value); activity('ai'); }} rows={6} lang="it" placeholder="Scrivi qui…" />
          <AccentBar target={areaRef} value={text} onChange={setText} disabled={busy} />
          <button className="btn primary" onClick={grade} disabled={busy || text.trim().split(/\s+/).length < minWords}>
            {busy ? 'Sprawdzam…' : 'Sprawdź tekst'}
          </button>
        </>
      )}
      {res && (
        <div className="card">
          <p className="bigscore small">{res.score}/10</p>
          <p>{res.comment}</p>
          <p className="eyebrow">Poprawiona wersja</p>
          <p className="corrected">{res.corrected}</p>
          {res.errors?.length > 0 && (
            <ul className="errs">
              {res.errors.map((e, i) => (
                <li key={i}>
                  <s>{e.wrong}</s> → <b>{e.right}</b>
                  <span>{e.explain}</span>
                </li>
              ))}
            </ul>
          )}
          <button className="btn ghost" onClick={newTask} disabled={busy}>
            Nowe zadanie
          </button>
        </div>
      )}
    </div>
  );
}

// ------------------------------------------------------------
interface Dialog {
  title: string;
  lines: { who: string; it: string; pl: string }[];
  questions: { q: string; options: string[]; answer: number }[];
  words: { it: string; pl: string }[];
}

function Listening() {
  const course = useCourse();
  const rate = useApp((s) => s.progress.settings.ttsRate);
  const [d, setD] = useState<Dialog | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [showText, setShowText] = useState(false);
  const [picked, setPicked] = useState<Record<number, number>>({});
  const [playing, setPlaying] = useState(false);
  const stop = useRef(false);

  async function load() {
    setBusy(true);
    setErr(null);
    setD(null);
    setPicked({});
    setShowText(false);
    try {
      const dlg = await askJson<Dialog>(
          learnerContext(course.cards, course.unitTitles),
          'Napisz krótki dialog po włosku na POZIOMIE UCZNIA (zasady wyżej): dwie osoby A i B, codzienna sytuacja z przerobionych tematów; dla poziomu pre-A1 i A1 6–8 bardzo krótkich kwestii, wyżej 8–12. Ok. 90% słów ma być znanych uczniowi. Dodaj 3 pytania sprawdzające rozumienie (po polsku, 3 odpowiedzi do wyboru) i 3–5 nowych słów. JSON: {"title":"tytuł po polsku","lines":[{"who":"A","it":"…","pl":"…"}],"questions":[{"q":"…","options":["…","…","…"],"answer":0}],"words":[{"it":"…","pl":"…"}]}',
          { tier: 'default', maxTokens: 2500 },
        );
      if (!Array.isArray(dlg?.lines) || !dlg.lines.length) throw new Error('AI nie przygotowało dialogu. Spróbuj ponownie.');
      setD({ ...dlg, questions: Array.isArray(dlg.questions) ? dlg.questions.filter((q) => Array.isArray(q.options)) : [], words: Array.isArray(dlg.words) ? dlg.words : [] });
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(false);
    }
  }

  async function play() {
    if (!d) return;
    setPlaying(true);
    stop.current = false;
    for (const l of d.lines) {
      if (stop.current) break;
      activity('ai');
      await speak(l.it, rate);
      await new Promise((r) => setTimeout(r, 350));
    }
    setPlaying(false);
  }

  useEffect(() => {
    void load();
    return () => {
      stop.current = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (busy) return <p className="card muted">AI układa dialog…</p>;
  if (err)
    return (
      <div className="card">
        <p className="error">{err}</p>
        <button className="btn primary" onClick={load}>
          Spróbuj ponownie
        </button>
      </div>
    );
  if (!d) return null;
  return (
    <div className="stack-gap">
      <div className="card">
        <p className="eyebrow">Dialog</p>
        <h3 className="h3">{d.title}</h3>
        {ttsSupported() ? (
          <button className="btn primary" onClick={() => (playing ? (stop.current = true) : void play())}>
            {playing ? 'Zatrzymaj' : 'Odtwórz dialog'}
          </button>
        ) : (
          <p className="small muted">Synteza mowy niedostępna, więc przeczytaj tekst.</p>
        )}
        <button className="btn ghost" onClick={() => setShowText((s) => !s)}>
          {showText || !ttsSupported() ? 'Ukryj tekst' : 'Pokaż tekst (najpierw spróbuj ze słuchu)'}
        </button>
        {(showText || !ttsSupported()) && (
          <ul className="dialog">
            {d.lines.map((l, i) => (
              <li key={i} onClick={() => speak(l.it, rate)}>
                <b>{l.who}:</b> {l.it}
                <span>{l.pl}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      {d.questions.map((q, qi) => (
        <div className="card" key={qi}>
          <p>{q.q}</p>
          <div className="choices">
            {q.options.map((o, oi) => (
              <button
                key={oi}
                className={'choice' + (picked[qi] !== undefined ? (oi === q.answer ? ' right' : oi === picked[qi] ? ' wrong' : ' dim') : '')}
                disabled={picked[qi] !== undefined}
                onClick={() => {
                  setPicked((p) => ({ ...p, [qi]: oi }));
                  recordAnswer(oi === q.answer, oi === q.answer ? [] : ['ze słuchu']);
                  activity('ai');
                }}
              >
                {o}
              </button>
            ))}
          </div>
        </div>
      ))}
      {d.words?.length > 0 && (
        <div className="card">
          <p className="eyebrow">Nowe słowa</p>
          <ul className="wordlist">
            {d.words.map((w) => (
              <li key={w.it}>
                <b>{w.it}</b> {w.pl}
              </li>
            ))}
          </ul>
          <button className="btn small" onClick={() => addConversationWords(d.words)}>
            Dodaj do powtórek
          </button>
        </div>
      )}
      <button className="btn ghost" onClick={load}>
        Nowy dialog
      </button>
    </div>
  );
}

// ------------------------------------------------------------
function DrillStart({ startDrill }: Props) {
  const course = useCourse();
  const logs = useApp((s) => s.logs);
  const cardsState = useApp((s) => s.progress.cards);
  const weak = weakTags(logs);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const wrongExamples = Object.entries(cardsState)
    .filter(([, s]) => s.lapses > 0)
    .sort((a, b) => b[1].lapses - a[1].lapses)
    .slice(0, 10)
    .map(([id]) => course.cards.get(id)?.it)
    .filter((x): x is string => !!x);

  async function go(tag: ErrorTag | null) {
    setBusy(tag ?? 'all');
    setErr(null);
    try {
      const items = await weakDrill(tag, course, wrongExamples);
      if (!items.length) throw new Error('Brak zdań. Spróbuj ponownie.');
      startDrill(drillToTasks(items));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="stack-gap">
      <p className="muted">Twoje najczęstsze błędy z ostatnich 14 dni. Wybierz obszar, a AI ułoży 8 zdań do przetłumaczenia.</p>
      {err && <p className="error">{err}</p>}
      {weak.length === 0 && <p className="card">Za mało danych, zrób najpierw kilka lekcji. Możesz też wybrać ogólne utrwalenie.</p>}
      {weak.slice(0, 5).map(([t, n]) => (
        <button key={t} className="tool" onClick={() => go(t)} disabled={!!busy}>
          <b>{TAG_LABEL[t]}</b>
          <span>{busy === t ? 'Układam zdania…' : `${n} błędów`}</span>
        </button>
      ))}
      <button className="tool" onClick={() => go(null)} disabled={!!busy}>
        <b>Ogólne utrwalenie</b>
        <span>{busy === 'all' ? 'Układam zdania…' : 'Mieszanka z przerobionego materiału'}</span>
      </button>
    </div>
  );
}


