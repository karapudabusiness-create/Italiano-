import { useEffect, useMemo, useRef, useState } from 'react';
import type { Card } from '../engine/catalog';
import { splitArticle, synonymsFor } from '../engine/catalog';
import { check, gramTag, norm, stripAccents, lev, wordMatch, TAG_LABEL, type CheckResult, type ErrorTag } from '../engine/check';
import { newCardState, review, type Rating } from '../engine/srs';
import { applyPlacement, buildPlacement, buildSession, clozeTarget, followUp, shuffle, type Mode, type SessionKind, type Task } from '../engine/session';
import { UNITS } from '../content/course';
import { computePace } from '../engine/pace';
import { PERSONS } from '../content/course';
import { activity, getState, recordAnswer, resetActivity, updateProgress, updateToday, useApp } from '../lib/store';
import { useCourse } from '../lib/useCourse';
import { speak, listen, prefetchSpeech, stopSpeaking, sttSupported, ttsSupported, useSpeechPhase, useSpeechProgress, getSpeechLevel } from '../lib/speech';
import { aiAvailable, ask, askJson, langHint, learnerContext, learnerLine } from '../lib/ai';
import { knowsSpanish } from '../engine/profile';
import type { ActivityKind } from '../engine/progress';
import { Note } from '../components/Note';
import { AccentBar } from '../components/AccentBar';
import { TEMP_CARDS } from './aiTasks';
import { EmptyState } from './EmptyState';
import { saveMilestoneResult } from '../lib/review';
import { PASS_SCORE } from '../engine/profile';

interface Props {
  kind: SessionKind;
  unitId?: string;
  presetTasks?: Task[];
  weakIds?: string[];
  onClose: () => void;
  /** pusta sesja podsuwa inną: powtórki, trudne słowa, nową lekcję */
  onStart?: (k: SessionKind) => void;
  onOpenAi?: () => void;
  /** mini egzamin do kamienia milowego: jego klucz, żeby zapisać wynik */
  milestone?: string;
}

const ACT: Record<SessionKind, ActivityKind> = { rev: 'rev', new: 'new', quick: 'quick', weak: 'rev', test: 'rev', placement: 'new', milestone: 'ai' };
const TITLE: Record<SessionKind, string> = {
  rev: 'Powtórki',
  new: 'Nowa lekcja',
  quick: 'Szybka sesja',
  weak: 'Słabe punkty',
  test: 'Test tygodniowy',
  placement: 'Test na start',
  milestone: 'Kamień milowy',
};

/** Włoski tekst do odsłuchania po odpowiedzi — każde ćwiczenie ma głos, ale tylko na stuknięcie */
export function answerAudio(card: Card, task: Task): string {
  switch (task.mode) {
    case 'cloze':
    case 'order':
    case 'sentence':
    case 'dict':
      return card.exIt ?? card.it;
    case 'cjMc':
    case 'cjType':
      return card.forms?.[task.person ?? 0] ?? card.it;
    case 'gMc':
    case 'gType':
      return card.gap ? card.gap.replace('___', card.it) : card.it;
    default:
      return card.it;
  }
}

export interface Answer extends CheckResult {
  given: string;
  /** porównanie słowo po słowie (wymowa, zdania) */
  words?: { w: string; ok: boolean }[];
}

export function SessionView({ kind, unitId, presetTasks, weakIds, onClose, onStart, onOpenAi, milestone }: Props) {
  const course = useCourse();
  const focus = useApp((s) => s.progress.profile?.focus);
  const caps = useMemo(() => ({ tts: ttsSupported(), focus }), [focus]);
  const rate = useApp((s) => s.progress.settings.ttsRate);
  const [queue, setQueue] = useState<Task[] | null>(null);
  const [idx, setIdx] = useState(0);
  const [ans, setAns] = useState<Answer | null>(null);
  const [noteUnit, setNoteUnit] = useState<string | null>(null);
  const [stats, setStats] = useState({ n: 0, ok: 0, tags: {} as Partial<Record<ErrorTag, number>>, wrong: [] as string[], results: [] as { id: string; ok: boolean }[] });
  const started = useRef(Date.now());
  const scored = useRef(new Set<string>());

  // nagrania do najbliższych ćwiczeń pobierają się z wyprzedzeniem; zamknięcie sesji ucisza głos
  useEffect(() => {
    if (!queue) return;
    const texts: string[] = [];
    for (const t of queue.slice(idx, idx + 4)) {
      const c = course.cards.get(t.cardId) ?? TEMP_CARDS.get(t.cardId);
      if (!c) continue;
      texts.push(answerAudio(c, t));
      if (c.kind === 'cj' && c.forms) texts.push(c.forms.join(', '));
      else if (c.kind === 'g' && c.gap) texts.push(c.gap.replace('___', c.it));
      else if (c.kind !== 'tr') texts.push(c.it);
      if (c.exIt) texts.push(c.exIt);
    }
    prefetchSpeech(texts);
  }, [queue, idx, course.cards]);
  useEffect(() => {
    return () => stopSpeaking();
  }, []);
  const act = ACT[kind];

  useEffect(() => {
    resetActivity();
    activity(act);
    const p = getState().progress;
    const pace = computePace(p, getState().logs);
    const tasks =
      presetTasks ??
      (kind === 'placement'
        ? buildPlacement(UNITS.map((u) => u.id), course.cards)
        : buildSession({ kind, cards: course.cards, order: course.order, progress: p, caps, newLeft: pace.left, unitId, weakCardIds: weakIds }));
    setQueue(tasks);
    // notatka gramatyczna przy pierwszym wejściu w jednostkę
    const firstNew = tasks.find((t) => t.isNew);
    if (firstNew) {
      const u = course.cards.get(firstNew.cardId)?.unit;
      if (u && !p.notesSeen[u]) setNoteUnit(u);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (!queue) return null;
  const task = queue[idx];
  const card = task ? (course.cards.get(task.cardId) ?? TEMP_CARDS.get(task.cardId)) : undefined;
  const done = !task || !card;

  function insertAt(pos: number, t: Task) {
    setQueue((q) => {
      const c = [...(q ?? [])];
      c.splice(Math.min(pos, c.length), 0, t);
      return c;
    });
  }

  function introduce(c: Card) {
    activity(act);
    if (!getState().progress.cards[c.id]) {
      updateProgress((p) => {
        p.cards[c.id] = newCardState(Date.now());
      });
      updateToday((d) => {
        d.newCards++;
      });
    }
    const f = followUp(c, caps);
    f.forEach((mode, i) => insertAt(idx + 1 + i * 3, { cardId: c.id, mode, person: task.person }));
    stopSpeaking(); // spóźnione nagranie poprzedniego ćwiczenia nie zagra już na następnym
    setIdx((i) => i + 1);
  }

  /** „Znam to”: karta od razu wyżej na drabinie, z jednym sprawdzeniem za chwilę */
  function knowIt(c: Card) {
    activity(act);
    const now = Date.now();
    updateProgress((p) => {
      if (!p.cards[c.id]) p.cards[c.id] = { s: 4, d: 3.5, due: now + 4 * 86_400_000, last: now, stage: 3, reps: 1, lapses: 0, seen: now };
    });
    scored.current.add(c.id);
    const verify: Mode = c.kind === 'cj' ? 'cjType' : c.kind === 'tr' ? 'trType' : c.kind === 'ff' ? 'ffType' : c.kind === 'g' ? 'gType' : 'typePl';
    insertAt(idx + 3, { cardId: c.id, mode: verify, person: task.person });
    stopSpeaking(); // spóźnione nagranie poprzedniego ćwiczenia nie zagra już na następnym
    setIdx((i) => i + 1);
  }

  function onAnswer(a: Answer) {
    activity(act);
    setAns(a);
    if (!card) return;
    // test na start nie wpływa na skuteczność ani dziennik błędów — sprawdza tylko, od czego zacząć
    if (kind !== 'placement') recordAnswer(a.ok, a.tags);
    setStats((s) => {
      const tags = { ...s.tags };
      if (!a.ok) a.tags.forEach((t) => (tags[t] = (tags[t] ?? 0) + 1));
      return { n: s.n + 1, ok: s.ok + (a.ok ? 1 : 0), tags, wrong: a.ok ? s.wrong : [...s.wrong, card.id], results: [...s.results, { id: card.id, ok: a.ok }] };
    });
    if (kind !== 'test' && kind !== 'placement' && !card.id.startsWith('aiq:')) {
      const now = Date.now();
      updateProgress((p) => {
        const prev = p.cards[card.id] ?? newCardState(now);
        if (!a.ok) p.mistakes = [...(p.mistakes ?? []), { id: card.id, given: a.given, expected: a.expected, tags: a.tags, at: now }].slice(-150);
        if (!scored.current.has(card.id) || !a.ok) {
          p.cards[card.id] = review(prev, a.rating as Rating, now);
          scored.current.add(card.id);
        } else {
          // kolejne trafienie w tej samej sesji: tylko awans na drabinie, bez sztucznego wydłużania odstępu
          p.cards[card.id] = { ...prev, stage: Math.min(3, prev.stage + 1) };
        }
      });
    }
    if (!a.ok && kind !== 'placement' && (task.retry ?? 0) < 2) insertAt(idx + 3, { ...task, retry: (task.retry ?? 0) + 1, isNew: false });
  }

  function next() {
    activity(act);
    setAns(null);
    stopSpeaking(); // spóźnione nagranie poprzedniego ćwiczenia nie zagra już na następnym
    setIdx((i) => i + 1);
  }

  if (noteUnit) {
    const u = course.units.find((x) => x.id === noteUnit)!;
    return (
      <Shell title={TITLE[kind]} progress={0} onClose={onClose}>
        <div className="pad">
          <p className="eyebrow">Nowy temat</p>
          <h2 className="h2">{u.title}</h2>
          <p className="muted">{u.sub}</p>
          <Note unit={u} />
        </div>
        <Footer>
          <button
            className="btn primary"
            onClick={() => {
              updateProgress((p) => {
                p.notesSeen[noteUnit] = true;
              });
              setNoteUnit(null);
              activity(act);
            }}
          >
            Rozumiem, ćwiczymy
          </button>
        </Footer>
      </Shell>
    );
  }

  if (done && queue.length === 0 && kind !== 'placement' && kind !== 'test') {
    return <EmptyState kind={kind} onClose={onClose} onStart={onStart ?? (() => onClose())} onOpenAi={onOpenAi ?? onClose} />;
  }

  if (done) {
    return (
      <Summary
        kind={kind}
        stats={stats}
        empty={queue.length === 0}
        minutes={Math.round((Date.now() - started.current) / 60000)}
        onClose={onClose}
        cards={course.cards}
        milestone={milestone}
      />
    );
  }

  const pct = (idx / queue.length) * 100;
  return (
    <Shell title={TITLE[kind]} progress={pct} onClose={onClose} counter={`${idx + 1}/${queue.length}`}>
      <div className="pad" key={idx}>
        {task.mode === 'intro' ? (
          <Intro card={card} rate={rate} onNext={() => introduce(card)} onKnow={() => knowIt(card)} />
        ) : (
          <Exercise card={card} task={task} course={course.cards} rate={rate} disabled={!!ans} onAnswer={onAnswer} />
        )}
        {ans && <Feedback a={ans} card={card} audio={answerAudio(card, task)} rate={rate} unitTitles={course.unitTitles} cards={course.cards} />}
      </div>
      {ans && (
        <Footer>
          <button className="btn primary" onClick={next} autoFocus>
            Dalej
          </button>
        </Footer>
      )}
    </Shell>
  );
}

function Shell(p: { title: string; progress: number; counter?: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="sess">
      <div className="sess-top">
        <button className="iconbtn" onClick={p.onClose} aria-label="Zamknij">
          ✕
        </button>
        <div className="bar">
          <i style={{ width: `${p.progress}%` }} />
        </div>
        <span className="counter">{p.counter}</span>
      </div>
      <div className="sess-body">{p.children}</div>
    </div>
  );
}

function Footer({ children }: { children: React.ReactNode }) {
  return <div className="sess-foot">{children}</div>;
}

function Speaker({ text, rate, big }: { text: string; rate: number; big?: boolean }) {
  // żółta obwódka: od góry, zgodnie z ruchem wskazówek, wypełnia się w miarę ładowania nagrania;
  // pełne koło (zamknięte znów na górze), gdy głos mówi
  const phase = useSpeechPhase(text);
  const progress = useSpeechProgress(text);
  const icon = useRef<SVGSVGElement>(null);
  // podczas mowy ikona pulsuje w rytm głośności nagrania (poza Reactem, klatka po klatce)
  useEffect(() => {
    if (phase !== 'playing') {
      if (icon.current) icon.current.style.transform = '';
      return;
    }
    let raf = 0;
    let smooth = 0;
    const loop = () => {
      const lvl = getSpeechLevel(text);
      smooth += (lvl - smooth) * 0.35;
      if (icon.current) icon.current.style.transform = `scale(${1 + 0.3 * smooth})`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [phase, text]);
  if (!ttsSupported()) return null;
  return (
    <button className={'speaker' + (big ? ' big' : '') + (phase !== 'idle' ? ' ' + phase : '')} onClick={() => speak(text, rate)} aria-label="Odsłuchaj" aria-busy={phase === 'loading'}>
      <svg ref={icon} className="spk-icon" viewBox="0 0 24 24" width={big ? 30 : 20} height={big ? 30 : 20}>
        <path d="M4 9v6h4l5 4V5L8 9H4z" fill="currentColor" />
        <path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
      </svg>
      {phase !== 'idle' && (
        <svg className="spk-ring" viewBox="0 0 100 100" aria-hidden="true">
          {/* obwódka wewnątrz kółka, przy samym brzegu: promień = połowa minus pół grubości linii */}
          <circle className="spk-track" cx="50" cy="50" r={big ? 47.5 : 45.5} strokeWidth={big ? 5 : 9} />
          <circle className="spk-fill" cx="50" cy="50" r={big ? 47.5 : 45.5} strokeWidth={big ? 5 : 9} pathLength="100" strokeDasharray={`${(phase === 'playing' ? 1 : progress) * 100} 100`} transform="rotate(-90 50 50)" />
        </svg>
      )}
    </button>
  );
}

function Intro({ card, rate, onNext, onKnow }: { card: Card; rate: number; onNext: () => void; onKnow: () => void }) {
  const showEs = useApp((s) => s.progress.settings.showEsHint);
  return (
    <div className="intro">
      <p className="eyebrow">{card.kind === 'cj' ? `Odmiana · ${card.tense}` : card.kind === 'tr' ? `Most ES→IT · ${card.rule}` : card.kind === 'ff' ? 'Fałszywy przyjaciel' : card.kind === 'g' ? 'Gramatyka' : 'Nowe'}</p>
      {card.kind === 'cj' ? (
        <>
          <div className="row">
            <h2 className="word">{card.it}</h2>
            <Speaker text={card.forms!.join(', ')} rate={rate} />
          </div>
          <p className="trans">{card.pl}</p>
          <table className="conj">
            <tbody>
              {card.forms!.map((f, i) => (
                <tr key={i}>
                  <td className="muted">{PERSONS[i]}</td>
                  <td>
                    <b>{f}</b>
                  </td>
                  {showEs && card.esForms && <td className="es">{card.esForms[i]}</td>}
                </tr>
              ))}
            </tbody>
          </table>
        </>
      ) : card.kind === 'tr' ? (
        <>
          <p className="es big">{card.es}</p>
          <p className="arrow">↓ {card.rule}</p>
          <div className="row">
            <h2 className="word">{card.it}</h2>
            <Speaker text={card.it} rate={rate} />
          </div>
          <p className="trans">{card.pl}</p>
        </>
      ) : card.kind === 'g' ? (
        <>
          <div className="row">
            <h2 className="prompt">{card.gap!.replace('___', card.it)}</h2>
            <Speaker text={card.gap!.replace('___', card.it)} rate={rate} />
          </div>
          <p className="trans">{card.pl}</p>
          <p className="trap">{card.why}</p>
        </>
      ) : card.kind === 'ff' ? (
        <>
          <div className="row">
            <h2 className="word">{card.it}</h2>
            <Speaker text={card.it} rate={rate} />
          </div>
          <p className="trans">= {card.pl}</p>
          <p className="trap">
            Uwaga: hiszpańskie <i>{card.es}</i> znaczy „{card.trapPl}”
          </p>
        </>
      ) : (
        <>
          <div className="row">
            <h2 className="word">{card.it}</h2>
            <Speaker text={card.it} rate={rate} />
          </div>
          <p className="trans">{card.pl}</p>
          {showEs && <p className="es">ES: {card.es}</p>}
          {card.exIt && (
            <div className="example">
              <div className="row">
                <p>{card.exIt}</p>
                <Speaker text={card.exIt} rate={rate} />
              </div>
              <p className="muted">{card.exPl}</p>
            </div>
          )}
        </>
      )}
      <div className="sess-foot inline">
        <button className="btn ghost" onClick={onKnow} title="Pominę wprowadzenie i sprawdzę Cię raz za chwilę">
          Znam to
        </button>
        <button className="btn primary" onClick={onNext} autoFocus>
          Zapamiętane, sprawdź mnie
        </button>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// Ćwiczenia
// ------------------------------------------------------------
interface ExProps {
  card: Card;
  task: Task;
  course: Map<string, Card>;
  rate: number;
  disabled: boolean;
  onAnswer: (a: Answer) => void;
}

function distractors(card: Card, course: Map<string, Card>, field: 'it' | 'pl', n = 3) {
  const same = [...course.values()].filter((c) => c.id !== card.id && c.kind === card.kind && c[field] !== card[field]);
  const near = same.filter((c) => c.unit === card.unit);
  const pool = shuffle(near.length >= n ? near : same);
  const out: string[] = [];
  for (const c of pool) {
    if (!out.includes(c[field])) out.push(c[field]);
    if (out.length >= n) break;
  }
  return out;
}

function Exercise(p: ExProps) {
  const { card, task } = p;
  const m: Mode = task.mode;
  if (m === 'mcIt' || m === 'listen') return <MC {...p} prompt={m === 'listen' ? null : card.it} audio={card.it} correct={card.pl} options={distractors(card, p.course, 'pl')} label={m === 'listen' ? 'Posłuchaj i wybierz znaczenie' : 'Co to znaczy?'} />;
  if (m === 'mcPl') return <MC {...p} prompt={card.pl} correct={card.it} options={distractors(card, p.course, 'it')} label="Wybierz po włosku" />;
  const syn = m === 'typePl' || m === 'speak' ? synonymsFor(card, p.course.values()) : [];
  if (m === 'typePl')
    return <Typed {...p} label="Napisz po włosku" prompt={card.pl} expected={card.it} es={[card.es]} synonyms={syn} />;
  if (m === 'speak') return <Typed {...p} label="Powiedz na głos po włosku" prompt={card.pl} expected={card.it} es={[card.es]} synonyms={syn} mic />;
  if (m === 'article') {
    const { article, core } = splitArticle(card.it);
    const opts = ['il', 'lo', "l'", 'la', 'i', 'gli', 'le'];
    return <MC {...p} prompt={`___ ${core}`} sub={card.pl} correct={article!} options={opts.filter((o) => o !== article)} all label="Wybierz rodzajnik" tag="rodzajnik" />;
  }
  if (m === 'cloze') {
    const target = clozeTarget(card)!;
    const sentence = card.exIt!.replace(target, '_____');
    return <Typed {...p} label="Uzupełnij lukę" prompt={sentence} sub={card.exPl} expected={target} es={[card.es]} />;
  }
  if (m === 'dict') {
    const text = card.exIt ?? card.it;
    return <Typed {...p} label="Dyktando: napisz, co słyszysz" prompt={null} expected={text} audioFirst={text} kind="listen" />;
  }
  if (m === 'order') return <Order {...p} />;
  if (m === 'cjMc' || m === 'cjType') {
    const i = task.person ?? 0;
    const correct = card.forms![i];
    const prompt = `${PERSONS[i]} · ${card.it}`;
    const sub = `${card.pl}${card.tense && card.tense !== 'presente' ? ` · ${card.tense}` : ''}`;
    if (m === 'cjMc')
      return <MC {...p} prompt={prompt} audio={card.it} sub={sub} correct={correct} options={shuffle(card.forms!.filter((f) => f !== correct)).slice(0, 3)} label="Wybierz formę" tag="odmiana" />;
    return <Typed {...p} label="Odmień czasownik" prompt={prompt} promptAudio={card.it} sub={sub} expected={correct} es={card.esForms ? [card.esForms[i]] : []} kind="conj" />;
  }
  if (m === 'trMc') return <MC {...p} prompt={card.es} sub={`hiszp. → włoski · ${card.rule}`} correct={card.it} options={distractors(card, p.course, 'it')} label="Przełóż z hiszpańskiego" />;
  if (m === 'trType') return <Typed {...p} label="Przełóż z hiszpańskiego" prompt={card.es} sub={card.pl} expected={card.it} es={[card.es]} />;
  if (m === 'ffMc')
    return <MC {...p} prompt={card.it} audio={card.it} correct={card.pl} options={[card.trapPl!, ...distractors(card, p.course, 'pl', 2)]} label="Co to znaczy po włosku?" tag="hiszpański" />;
  if (m === 'gMc') return <MC {...p} prompt={card.gap!} sub={card.pl} correct={card.it} options={card.options!.filter((o) => o !== card.it)} label="Uzupełnij lukę" tag={gramTag(card.it)} />;
  if (m === 'gType') return <Typed {...p} label="Uzupełnij lukę" prompt={card.gap!} sub={card.pl} expected={card.it} forceTag={gramTag(card.it)} />;
  if (m === 'sentence') return <SentenceEx {...p} />;
  if (m === 'ffType') return <Typed {...p} label="Napisz po włosku" prompt={card.pl} expected={card.it} es={[card.es]} />;
  return null;
}

function MC(
  p: ExProps & { prompt: string | null; sub?: string; audio?: string; correct: string; options: string[]; label: string; all?: boolean; tag?: ErrorTag },
) {
  // opcje losujemy raz na ćwiczenie — ponowny render po odpowiedzi nie może ich przetasować
  const [opts] = useState(() => (p.all ? [p.correct, ...p.options].sort() : shuffle([p.correct, ...p.options.slice(0, 3)])));
  const [picked, setPicked] = useState<string | null>(null);
  const t0 = useRef(Date.now());
  const choose = (o: string) => {
    if (picked) return;
    setPicked(o);
    const ok = o === p.correct;
    const fast = Date.now() - t0.current < 5000;
    p.onAnswer({
      ok,
      rating: ok ? (fast ? 3 : 2) : 1,
      tags: ok ? [] : [p.tag ?? (p.task.mode === 'listen' ? 'ze słuchu' : 'słownictwo')],
      expected: p.correct,
      given: o,
    });
  };
  return (
    <div>
      <p className="eyebrow">{p.label}</p>
      {p.prompt ? (
        <div className="row">
          <h2 className="prompt">{p.prompt}</h2>
          {p.audio && <Speaker text={p.audio} rate={p.rate} />}
        </div>
      ) : (
        <div className="center">
          <Speaker text={p.audio!} rate={p.rate} big />
          <p className="small muted">Stuknij głośnik, żeby odsłuchać</p>
        </div>
      )}
      {p.sub && <p className="muted">{p.sub}</p>}
      <div className={'choices' + (p.all ? ' grid' : '')}>
        {opts.map((o) => (
          <button
            key={o}
            className={'choice' + (picked ? (o === p.correct ? ' right' : o === picked ? ' wrong' : ' dim') : '')}
            onClick={() => choose(o)}
            disabled={!!picked}
          >
            {o}
          </button>
        ))}
      </div>
    </div>
  );
}

function Typed(
  p: ExProps & {
    label: string;
    prompt: string | null;
    sub?: string;
    expected: string;
    es?: string[];
    kind?: 'conj' | 'listen';
    mic?: boolean;
    /** nagranie jest treścią pytania (dyktando) — duży głośnik zamiast tekstu */
    audioFirst?: string;
    /** włoski tekst w poleceniu (np. bezokolicznik), do odsłuchania obok niego */
    promptAudio?: string;
    synonyms?: string[];
    forceTag?: ErrorTag;
  },
) {
  const [val, setVal] = useState('');
  const [listening, setListening] = useState(false);
  const inp = useRef<HTMLInputElement>(null);
  const stopRef = useRef<() => void>(() => {});
  const t0 = useRef(Date.now());
  useEffect(() => {
    inp.current?.focus();
  }, []);

  const submit = () => {
    if (p.disabled) return;
    stopRef.current();
    let r = check(val, p.expected, { es: p.es, kind: p.kind, spanish: knowsSpanish(getState().progress.profile) });
    if (!r.ok && p.synonyms?.length) {
      const hit = p.synonyms.find((sy) => check(val, sy).ok);
      if (hit) r = { ok: true, rating: 3, tags: [], expected: p.expected, note: `Też poprawnie („${hit}”), ale ta karta uczy słowa: ${p.expected}` };
    }
    if (!r.ok && p.forceTag) r = { ...r, tags: [p.forceTag] };
    let words: Answer['words'];
    if (p.mic && val.trim()) {
      // wymowa: rozpoznawanie mowy bywa niedokładne, więc oceniamy odsetek rozpoznanych słów
      const wm = wordMatch(val, p.expected.split(' / ')[0]);
      words = wm.words;
      if (!r.ok && wm.score >= 0.8) r = { ok: true, rating: 2, tags: [], expected: p.expected, note: `Wymowa w ${Math.round(wm.score * 100)}% zrozumiała. Popraw podkreślone słowa.` };
    }
    const slow = Date.now() - t0.current > 15000;
    const rating = (r.ok && r.rating === 3 && slow ? 2 : r.rating) as Rating;
    p.onAnswer({ ...r, rating: r.ok && !slow && r.rating === 3 && (Date.now() - t0.current) < 4000 ? 4 : rating, given: val, words });
  };
  const mic = () => {
    if (listening) return stopRef.current();
    setListening(true);
    stopRef.current = listen(
      (t) => setVal(t),
      () => setListening(false),
    );
  };
  return (
    <div>
      <p className="eyebrow">{p.label}</p>
      {p.prompt ? (
        <div className="row">
          <h2 className="prompt">{p.prompt}</h2>
          {p.promptAudio && <Speaker text={p.promptAudio} rate={p.rate} />}
        </div>
      ) : (
        <div className="center">
          <Speaker text={p.audioFirst!} rate={p.rate} big />
          <p className="small muted">Stuknij głośnik, żeby odsłuchać</p>
        </div>
      )}
      {p.sub && <p className="muted">{p.sub}</p>}
      {!!p.synonyms?.length && <p className="small muted">Pasuje kilka włoskich słów, każde zaliczę.</p>}
      <form
        className="answer"
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <input
          ref={inp}
          value={val}
          onChange={(e) => setVal(e.target.value)}
          disabled={p.disabled}
          lang="it"
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          placeholder={p.mic ? 'Mów albo pisz…' : 'Odpowiedź po włosku'}
        />
        {(p.mic || p.task.mode === 'typePl') && sttSupported() && (
          <button type="button" className={'mic' + (listening ? ' on' : '')} onClick={mic} disabled={p.disabled} aria-label="Mów">
            <svg viewBox="0 0 24 24" width="22" height="22">
              <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
              <path d="M5 11a7 7 0 0 0 14 0M12 18v3" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
            </svg>
          </button>
        )}
      </form>
      {!p.disabled && (
        <>
          <AccentBar target={inp} value={val} onChange={setVal} />
          {p.mic && !sttSupported() && <p className="muted small">Mikrofon niedostępny tutaj. Możesz użyć dyktowania z klawiatury telefonu (ustaw język włoski).</p>}
          <div className="sess-foot inline">
            <button className="btn ghost" type="button" onClick={() => p.onAnswer({ ok: false, rating: 1, tags: [p.kind === 'conj' ? 'odmiana' : p.kind === 'listen' ? 'ze słuchu' : 'słownictwo'], expected: p.expected, given: '' })}>
              Nie wiem
            </button>
            <button className="btn primary" onClick={submit} disabled={!val.trim()}>
              Sprawdź
            </button>
          </div>
        </>
      )}
    </div>
  );
}

function Order(p: ExProps) {
  const words = useMemo(() => p.card.exIt!.split(/\s+/), [p.card.exIt]);
  const bank = useMemo(() => {
    let s = shuffle(words.map((w, i) => ({ w, i })));
    if (s.every((x, k) => x.i === k)) s = s.reverse();
    return s;
  }, [words]);
  const [built, setBuilt] = useState<number[]>([]);
  const submit = () => {
    const given = built.map((i) => bank[i].w).join(' ');
    const r = check(given, p.card.exIt!, { kind: 'order' });
    p.onAnswer({ ...r, given });
  };
  return (
    <div>
      <p className="eyebrow">Ułóż zdanie</p>
      <h2 className="prompt small">{p.card.exPl}</h2>
      <div className="built">{built.length ? built.map((i) => <button key={i} className="tile" onClick={() => !p.disabled && setBuilt((b) => b.filter((x) => x !== i))}>{bank[i].w}</button>) : <span className="muted">Stuknij słowa poniżej</span>}</div>
      <div className="bank">
        {bank.map((x, i) => (
          <button key={i} className="tile" disabled={built.includes(i) || p.disabled} onClick={() => setBuilt((b) => [...b, i])}>
            {x.w}
          </button>
        ))}
      </div>
      {!p.disabled && (
        <div className="sess-foot inline">
          <button className="btn ghost" onClick={() => setBuilt([])}>
            Wyczyść
          </button>
          <button className="btn primary" onClick={submit} disabled={built.length !== words.length}>
            Sprawdź
          </button>
        </div>
      )}
    </div>
  );
}

function Feedback({ a, card, audio, rate, unitTitles, cards }: { a: Answer; card: Card; audio: string; rate: number; unitTitles: string[]; cards: Map<string, Card> }) {
  const [why, setWhy] = useState<string | null>(null);
  // „prawie dobrze” tylko przy rzeczywistej niedoskonałości (akcent, literówka, wymowa), nie za wolną, ale trafną odpowiedź
  const almost = a.ok && (a.tags.length > 0 || (a.rating === 2 && !!a.note));
  const [busy, setBusy] = useState(false);
  const explain = async () => {
    setBusy(true);
    try {
      const t = await ask(
        learnerContext(cards, unitTitles),
        `Uczeń odpowiedział "${a.given || '(brak odpowiedzi)'}", a poprawnie jest "${a.expected}". Kontekst karty: włoskie "${card.it}" = polskie "${card.pl}"${knowsSpanish(getState().progress.profile) && card.es ? ` (hiszp. "${card.es}")` : ''}${card.exIt ? `, przykład: "${card.exIt}"` : ''}. Wyjaśnij w 2–4 krótkich zdaniach po polsku, na czym polega błąd i jak go zapamiętać. ${langHint()} Bez wstępów, bez formatowania markdown.`,
        { tier: 'quick', maxTokens: 900, fast: true },
      );
      setWhy(t);
    } catch (e) {
      setWhy(e instanceof Error ? e.message : 'Nie udało się.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className={'feedback ' + (a.ok ? (almost ? 'warn' : 'ok') : 'bad')}>
      <p className="fb-title">{a.ok ? (almost ? 'Prawie dobrze' : 'Brawo!') : 'Nie tym razem'}</p>
      {(!a.ok || a.note) && (
        <p>
          {a.note ?? (
            <>
              Poprawnie: <b>{a.expected}</b>
            </>
          )}
        </p>
      )}
      {a.words && a.words.some((w) => !w.ok) && (
        <p className="words">
          {a.words.map((w, i) => (
            <span key={i} className={w.ok ? 'w-ok' : 'w-bad'}>
              {w.w}
            </span>
          ))}
        </p>
      )}
      {!a.ok && a.tags.length > 0 && <p className="small">Typ błędu: {a.tags.map((t) => TAG_LABEL[t]).join(', ')}</p>}
      <div className="row fb-audio">
        <span className="small">
          Posłuchaj: <i lang="it">{audio}</i>
        </span>
        <Speaker text={audio} rate={rate} />
      </div>
      {card.kind === 'v' && card.exIt && card.exIt !== audio && !a.ok && (
        <div className="row fb-audio">
          <span className="small" lang="it">
            {card.exIt}
          </span>
          <Speaker text={card.exIt} rate={rate} />
        </div>
      )}
      {!a.ok && aiAvailable() && !why && (
        <button className="btn link" onClick={explain} disabled={busy}>
          {busy ? 'AI myśli…' : 'Dlaczego? Wyjaśnij (AI)'}
        </button>
      )}
      {why && <p className="why">{richText(why)}</p>}
    </div>
  );
}

function Summary({ kind, stats, empty, minutes, onClose, cards, milestone }: { milestone?: string; kind: SessionKind; stats: { n: number; ok: number; tags: Partial<Record<ErrorTag, number>>; wrong: string[]; results: { id: string; ok: boolean }[] }; empty: boolean; minutes: number; onClose: () => void; cards: Map<string, Card> }) {
  const [placement, setPlacement] = useState<{ knownUnits: string[]; markedCards: number } | null>(null);
  const acc = stats.n ? stats.ok / stats.n : 0;
  const saved = useRef(false);
  useEffect(() => {
    if (kind !== 'placement' || saved.current) return;
    saved.current = true;
    let out = { knownUnits: [] as string[], markedCards: 0 };
    updateProgress((p) => {
      out = applyPlacement(p, stats.results, cards);
    });
    setPlacement(out);
  }, [kind, stats.results, cards]);
  useEffect(() => {
    if (kind !== 'milestone' || !milestone || saved.current || !stats.n) return;
    saved.current = true;
    saveMilestoneResult(milestone, acc);
  }, [kind, milestone, acc, stats.n]);
  useEffect(() => {
    if (kind !== 'test' || saved.current || !stats.n) return;
    saved.current = true;
    updateProgress((p) => {
      p.tests = [...p.tests, { at: Date.now(), score: acc, n: stats.n }].slice(-30);
      const until = Date.now() + 4 * 86_400_000;
      if (acc < 0.7) p.paceMod = { until, mult: 0.6, reason: 'Test tygodniowy wypadł słabo, więc przez 4 dni stawiam na utrwalanie.' };
      else if (acc >= 0.9) p.paceMod = { until, mult: 1.25, reason: 'Świetny wynik testu, więc przez 4 dni szybsze tempo.' };
      else p.paceMod = undefined;
    });
  }, [kind, acc, stats.n]);
  const pace = computePace(getState().progress, getState().logs);
  return (
    <div className="sess">
      <div className="sess-body pad summary">
        {empty ? (
          <>
            <h2 className="h2">Nic do zrobienia</h2>
            <p>{kind === 'new' ? pace.reason + (pace.left === 0 ? ' Limit nowych kart na dziś jest wyczerpany albo cały odblokowany materiał już wprowadziłeś. Zajrzyj do zakładki Kurs.' : '') : 'Brak kart do powtórki w tej chwili. Wróć później albo zrób nową lekcję.'}</p>
          </>
        ) : (
          <>
            <p className="eyebrow">{TITLE[kind]} · koniec</p>
            <h2 className="bigscore">{Math.round(acc * 100)}%</h2>
            <p className="muted">
              {stats.ok} z {stats.n} poprawnie · ok. {Math.max(1, minutes)} min
            </p>
            {Object.keys(stats.tags).length > 0 && kind !== 'placement' && (
              <div className="card">
                <p className="eyebrow">Na co uważać</p>
                {Object.entries(stats.tags).sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0)).map(([t, n]) => (
                  <p key={t}>
                    {TAG_LABEL[t as ErrorTag]}: <b>{n}</b>
                  </p>
                ))}
              </div>
            )}
            {stats.wrong.length > 0 && kind !== 'placement' && (
              <div className="card">
                <p className="eyebrow">Wrócą wkrótce</p>
                <p>{[...new Set(stats.wrong)].map((id) => cards.get(id)?.it).filter(Boolean).join(' · ')}</p>
              </div>
            )}
            {kind === 'placement' && placement && (
              <div className="card">
                <p className="eyebrow">Wynik testu na start</p>
                {placement.knownUnits.length ? (
                  <p>
                    Te lekcje znasz już dobrze: <b>{placement.knownUnits.map((u) => UNITS.find((x) => x.id === u)?.title).join(', ')}</b>. Ich {placement.markedCards} kart trafi do krótkich powtórek w ciągu tygodnia zamiast do nowego materiału.
                  </p>
                ) : (
                  <p>Zaczynamy od podstaw. {placement.markedCards ? `Trafione karty (${placement.markedCards}) pomijam przy wprowadzaniu.` : ''}</p>
                )}
              </div>
            )}
            {kind === 'milestone' && milestone && (
              <div className={'card milestone-result ' + (acc >= PASS_SCORE ? 'pass' : 'fail')}>
                <p className="eyebrow">{milestone.split('|').slice(1).join('|')}</p>
                {acc >= PASS_SCORE ? (
                  <p>
                    <b>Kamień milowy zaliczony.</b> Ten etap masz za sobą, a kolejny czeka w Twoim programie.
                  </p>
                ) : (
                  <p>
                    <b>Jeszcze nie tym razem.</b> Do zaliczenia potrzeba {Math.round(PASS_SCORE * 100)}%. Powtórz trudne słowa i spróbuj ponownie za kilka dni.
                  </p>
                )}
              </div>
            )}
            {kind === 'test' && <p className="card">{getState().progress.paceMod?.reason ?? 'Tempo zostaje bez zmian.'}</p>}
          </>
        )}
      </div>
      <div className="sess-foot">
        <button className="btn primary" onClick={onClose}>
          Gotowe
        </button>
      </div>
    </div>
  );
}

/** Tłumaczenie całego zdania: najpierw porównanie dosłowne, potem ocena sensu przez AI (albo samoocena offline) */
function SentenceEx(p: ExProps) {
  const { card } = p;
  const [val, setVal] = useState('');
  const [phase, setPhase] = useState<'ask' | 'checking' | 'self'>('ask');
  const [listening, setListening] = useState(false);
  const stopRef = useRef<() => void>(() => {});
  const inp = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    inp.current?.focus();
  }, []);

  const finish = (a: Answer) => {
    p.onAnswer(a);
  };

  const submit = async () => {
    stopRef.current();
    const g = norm(val);
    const e = norm(card.exIt!);
    if (g === e) return finish({ ok: true, rating: 3, tags: [], expected: card.exIt!, given: val });
    if (stripAccents(g) === stripAccents(e)) return finish({ ok: true, rating: 2, tags: ['akcent'], expected: card.exIt!, given: val, note: `Uważaj na akcenty: ${card.exIt}` });
    if (lev(stripAccents(g), stripAccents(e)) <= 1) return finish({ ok: true, rating: 2, tags: ['pisownia'], expected: card.exIt!, given: val, note: `Literówka. Poprawnie: ${card.exIt}` });
    if (!aiAvailable()) return setPhase('self');
    setPhase('checking');
    try {
      const r = await askJson<{ ok: boolean; corrected: string; explain: string; tags: string[] }>(
        `Jesteś nauczycielem włoskiego. ${learnerLine()} Oceniasz tłumaczenie zdania.`,
        `Zdanie po polsku: "${card.exPl}"\nWzorcowe tłumaczenie: "${card.exIt}"\nTłumaczenie ucznia: "${val}"\n\nUznaj za poprawne (ok=true), jeśli oddaje sens i jest gramatycznie poprawne po włosku, nawet gdy różni się od wzoru. Drobne braki akcentów to wciąż ok, ale wspomnij o nich. JSON: {"ok":true/false,"corrected":"najbliższa poprawna wersja zdania ucznia","explain":"po polsku, 1–2 zdania; pusty gdy wszystko dobrze","tags":["z listy: ${Object.keys(TAG_LABEL).join(', ')}"]}`,
        { tier: 'quick', maxTokens: 400 },
      );
      const tags = (r.tags ?? []).filter((t): t is ErrorTag => t in TAG_LABEL);
      finish({
        words: r.ok ? undefined : wordMatch(val, card.exIt!).words,
        ok: !!r.ok,
        rating: r.ok ? (tags.length ? 2 : 3) : 1,
        tags,
        expected: r.ok ? r.corrected || card.exIt! : card.exIt!,
        given: val,
        note: r.ok ? (r.explain ? `${r.explain} Wzór: ${card.exIt}` : `Dobrze! Wzór: ${card.exIt}`) : `${r.explain || ''} Poprawnie: ${r.corrected || card.exIt}`.trim(),
      });
    } catch {
      setPhase('self');
    }
  };

  return (
    <div>
      <p className="eyebrow">Przetłumacz całe zdanie</p>
      <h2 className="prompt small">{card.exPl}</h2>
      {phase === 'self' ? (
        <div className="card">
          <p className="small muted">Twoja wersja: {val}</p>
          <p>
            Wzór: <b>{card.exIt}</b>
          </p>
          <p className="small muted">Ocena AI jest teraz niedostępna. Oceń się sam:</p>
          <div className="sess-foot inline">
            <button className="btn ghost" onClick={() => finish({ ok: false, rating: 1, tags: ['słownictwo'], expected: card.exIt!, given: val })}>
              Miałem źle
            </button>
            <button className="btn primary" onClick={() => finish({ ok: true, rating: 2, tags: [], expected: card.exIt!, given: val })}>
              Miałem dobrze
            </button>
          </div>
        </div>
      ) : (
        <>
          <div className="answer">
            <textarea ref={inp} rows={2} value={val} onChange={(e) => setVal(e.target.value)} disabled={p.disabled || phase === 'checking'} lang="it" autoCapitalize="sentences" autoCorrect="off" spellCheck={false} placeholder="Zdanie po włosku" />
            {sttSupported() && (
              <button
                type="button"
                className={'mic' + (listening ? ' on' : '')}
                onClick={() => {
                  if (listening) return stopRef.current();
                  setListening(true);
                  stopRef.current = listen((t) => setVal(t), () => setListening(false));
                }}
                disabled={p.disabled}
                aria-label="Mów"
              >
                <svg viewBox="0 0 24 24" width="22" height="22">
                  <rect x="9" y="3" width="6" height="11" rx="3" fill="currentColor" />
                  <path d="M5 11a7 7 0 0 0 14 0M12 18v3" stroke="currentColor" strokeWidth="2" fill="none" strokeLinecap="round" />
                </svg>
              </button>
            )}
          </div>
          {!p.disabled && phase !== 'checking' && <AccentBar target={inp} value={val} onChange={setVal} />}
          {!p.disabled && (
            <div className="sess-foot inline">
              <button className="btn ghost" onClick={() => finish({ ok: false, rating: 1, tags: ['słownictwo'], expected: card.exIt!, given: '' })}>
                Nie wiem
              </button>
              <button className="btn primary" onClick={() => void submit()} disabled={!val.trim() || phase === 'checking'}>
                {phase === 'checking' ? 'AI sprawdza…' : 'Sprawdź'}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

/** Tekst od AI: *kursywa* i **pogrubienie** zamiast gwiazdek */
function richText(t: string) {
  return t.split(/(\*\*[^*]+\*\*|\*[^*\n]+\*)/g).map((part, i) =>
    part.startsWith('**') && part.endsWith('**') && part.length > 4 ? (
      <b key={i}>{part.slice(2, -2)}</b>
    ) : part.startsWith('*') && part.endsWith('*') && part.length > 2 ? (
      <i key={i}>{part.slice(1, -1)}</i>
    ) : (
      part
    ),
  );
}
