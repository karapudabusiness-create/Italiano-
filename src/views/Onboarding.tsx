import { useEffect, useState } from 'react';
import {
  FOCUS,
  GOALS,
  LANGS,
  LANG_LEVELS,
  LEVELS,
  MAX_FOCUS,
  MINUTES,
  NO_LANG,
  STAGES,
  applyProfile,
  profileStepValid,
  type LearnerProfile,
} from '../engine/profile';
import { generatePlan } from '../lib/plan';
import { getState, updateProgress } from '../lib/store';
import { aiAvailable } from '../lib/ai';
import { UNITS } from '../content/course';
import { buildCatalog } from '../engine/catalog';
import { resolveSyllabus, unitsForProfile, type LearningPlan } from '../engine/profile';
import { generateUnit } from './aiTasks';
import { useCourse } from '../lib/useCourse';

type Step = 'name' | 'goals' | 'description' | 'deadline' | 'stage' | 'level' | 'languages' | 'minutes' | 'focus';
const BASE: Step[] = ['name', 'goals', 'description', 'deadline', 'level', 'languages', 'minutes', 'focus'];
const TOTAL = BASE.length;

/** Każdy krok ekranu ładowania jest widoczny co najmniej tyle (pierwszy dłużej, bo AI i tak pracuje) */
const STEP_MS = [5000, 3200, 3200, 3200];
/** Podpisy pod tytułem zmieniające się w trakcie układania programu */
const PLAN_NOTES = [
  'Czytamy Twój opis i cele.',
  'Sprawdzamy, które gotowe lekcje są Ci potrzebne.',
  'Dobieramy tematy do Twoich sytuacji.',
  'Układamy gramatykę w logicznej kolejności.',
  'Rozkładamy lekcje na tygodnie do Twojego terminu.',
];
/** Pierwsza lekcja pisana na ekranie ładowania: dłużej nie czekamy, dokończy się w tle */
const FIRST_LESSON_MAX_MS = 100_000;
const PLAN_STEPS = ['Analizujemy Twój cel i sytuacje', 'Układamy program kursu', 'Piszemy Twoją pierwszą lekcję', 'Ustalamy tempo i kamienie milowe'];

/** Pisze pierwszy temat AI z programu, z kontekstem lekcji, które go poprzedzają */
async function writeFirstLesson(plan: LearningPlan, prof: LearnerProfile) {
  if (!plan.syllabus || !aiAvailable()) return;
  const { progress } = getState();
  const r = resolveSyllabus(plan.syllabus, unitsForProfile(UNITS, prof), unitsForProfile(progress.aiUnits, prof), progress.cards, prof.minutes);
  const k = r.sequence.findIndex((x) => x.topic);
  if (k < 0) return;
  const before = r.sequence.slice(0, k).flatMap((x) => (x.unit ? [x.unit] : []));
  const job = generateUnit(r.sequence[k].topic!, { cards: buildCatalog(before).cards, unitTitles: before.map((u) => u.title) });
  await Promise.race([job.catch(() => undefined), new Promise((res) => setTimeout(res, FIRST_LESSON_MAX_MS))]);
}

const ArrowIcon = () => (
  <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12h14M13 6l6 6-6 6" />
  </svg>
);
const BackIcon = () => (
  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M15 6l-6 6 6 6" />
  </svg>
);
const Check = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

const todayIso = () => new Date().toISOString().slice(0, 10);

interface Props {
  /** odpowiedzi do poprawienia (ponowne wypełnienie z Ustawień) */
  initial?: LearnerProfile;
  /** start układania programu: od tej chwili formularz zostaje na ekranie aż do „Zaczynamy” */
  onPlanning: () => void;
  onDone: () => void;
  /** zamknięcie bez zmian — tylko przy ponownym wypełnianiu */
  onCancel?: () => void;
}

export function Onboarding({ initial, onPlanning, onDone, onCancel }: Props) {
  const [d, setD] = useState<Partial<LearnerProfile>>(() => (initial ? { ...initial } : { goals: [], focus: [] }));
  const [i, setI] = useState(0);
  const [phase, setPhase] = useState<'form' | 'working' | 'ready'>('form');
  /** ile kroków ekranu ładowania naprawdę się zakończyło */
  const [real, setReal] = useState(0);
  const steps: Step[] = d.hasDeadline ? ['name', 'goals', 'description', 'deadline', 'stage', 'level', 'languages', 'minutes', 'focus'] : BASE;
  const step = steps[Math.min(i, steps.length - 1)];
  const num = BASE.indexOf(step === 'stage' ? 'deadline' : step) + 1;
  const valid = profileStepValid(step, d);
  const set = (patch: Partial<LearnerProfile>) => setD((x) => ({ ...x, ...patch }));
  const toggle = <T,>(xs: T[] | undefined, x: T, max = Infinity) => {
    const cur = xs ?? [];
    if (cur.includes(x)) return cur.filter((y) => y !== x);
    return cur.length >= max ? cur : [...cur, x];
  };

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [i]);

  function next() {
    if (!valid) return;
    if (i < steps.length - 1) return setI(i + 1);
    const prof: LearnerProfile = {
      v: 1,
      at: Date.now(),
      name: d.name!.trim(),
      goals: d.goals!,
      description: d.description!.trim(),
      hasDeadline: !!d.hasDeadline,
      stage: d.hasDeadline ? d.stage : undefined,
      deadline: d.hasDeadline ? d.deadline : undefined,
      level: d.level!,
      languages: d.languages!,
      minutes: d.minutes!,
      focus: d.focus!,
    };
    onPlanning();
    setPhase('working');
    void (async () => {
      const plan = await generatePlan(prof);
      updateProgress((p) => applyProfile(p, prof, plan));
      setReal(2);
      await writeFirstLesson(plan, prof);
      setReal(4); // tempo i kamienie milowe wynikają już z planu
    })();
  }

  function back() {
    if (i > 0) setI(i - 1);
    else onCancel?.();
  }

  if (phase === 'ready') return <Ready onStart={onDone} />;
  if (phase === 'working') return <Planning real={real} onFinished={() => setPhase('ready')} />;

  return (
    <div className="onb">
      <div className="onb-head">
        <div className="onb-bar-row">
          {i > 0 || onCancel ? (
            <button className="onb-back" onClick={back} aria-label={i > 0 ? 'Wstecz' : 'Zamknij formularz'}>
              <BackIcon />
            </button>
          ) : (
            <span className="onb-back-space" />
          )}
          <span className="onb-count">
            Pytanie {num} z {TOTAL}
          </span>
        </div>
        <div className="onb-bar" role="progressbar" aria-label="Postęp formularza" aria-valuenow={num} aria-valuemin={0} aria-valuemax={TOTAL}>
          <i style={{ width: `${(num / TOTAL) * 100}%` }} />
        </div>
      </div>

      <form
        className="onb-body"
        key={step}
        onSubmit={(e) => {
          e.preventDefault();
          next();
        }}
      >
        {step === 'name' && (
          <Q eyebrow="Na początek" title="Jak mamy się do Ciebie zwracać?" help="Będziemy używać tego imienia w rozmowach z AI i przy ocenach Twoich odpowiedzi.">
            <label className="onb-field">
              <span>Imię</span>
              <input autoFocus value={d.name ?? ''} maxLength={40} autoComplete="given-name" placeholder="Wpisz swoje imię" onChange={(e) => set({ name: e.target.value })} />
            </label>
          </Q>
        )}

        {step === 'goals' && (
          <Q eyebrow="Twój cel" title="Po co uczysz się włoskiego?" help="Od tego zależą słownictwo i scenki w rozmowach.">
            <Chips items={GOALS.map((g) => ({ id: g, label: g }))} selected={d.goals ?? []} onToggle={(g) => set({ goals: toggle(d.goals, g) })} />
          </Q>
        )}

        {step === 'description' && (
          <Q eyebrow="Twoje sytuacje" title="Opisz, do czego i gdzie chcesz używać włoskiego" help="Pisz swobodnie, po polsku. Na tej podstawie AI ułoży Twój tok nauki.">
            <label className="onb-field">
              <span>Twój opis</span>
              <textarea
                autoFocus
                rows={7}
                maxLength={600}
                value={d.description ?? ''}
                placeholder="np. chcę zamówić jedzenie, zapytać o drogę i pogadać z gospodarzem na wakacjach"
                onChange={(e) => set({ description: e.target.value })}
              />
              <em>{(d.description ?? '').length} / 600</em>
            </label>
          </Q>
        )}

        {step === 'deadline' && (
          <Q eyebrow="Termin" title="Czy masz cel z terminem?" help="Jeśli tak, dopasujemy dzienne tempo i rozłożymy materiał na etapy.">
            <div className="onb-list" role="radiogroup" aria-label="Cel z terminem">
              <BigOption on={d.hasDeadline === true} title="Tak, mam konkretny etap do osiągnięcia" sub="Np. wyjazd, egzamin albo rozmowa o pracę w określonym dniu." onClick={() => set({ hasDeadline: true })} />
              <BigOption on={d.hasDeadline === false} title="Nie, uczę się w swoim tempie" sub="Kurs dopasuje się do tego, ile realnie ćwiczysz." onClick={() => set({ hasDeadline: false })} />
            </div>
          </Q>
        )}

        {step === 'stage' && (
          <Q eyebrow="Termin" title="Jaki etap i do kiedy?" help="Wybierz, co chcesz umieć w dniu terminu.">
            <Radios items={STAGES.map((s) => ({ id: s.id, label: s.label, badge: s.badge }))} value={d.stage} onPick={(id) => set({ stage: id as LearnerProfile['stage'] })} label="Etap" />
            <label className="onb-field">
              <span>Do kiedy?</span>
              <input type="date" min={todayIso()} value={d.deadline ?? ''} onChange={(e) => set({ deadline: e.target.value })} />
            </label>
          </Q>
        )}

        {step === 'level' && (
          <Q eyebrow="Punkt wyjścia" title="Ile już umiesz po włosku?" help="Jeśli coś już umiesz, po formularzu zaproponujemy krótki test na start.">
            <Radios items={LEVELS.map((l) => ({ id: l.id, label: l.label, badge: l.badge, sub: l.sub }))} value={d.level} onPick={(id) => set({ level: id as LearnerProfile['level'] })} label="Poziom włoskiego" />
          </Q>
        )}

        {step === 'languages' && (
          <Q eyebrow="Twoje języki" title="Jakie inne języki znasz i jak dobrze?" help="Języki romańskie bardzo pomagają: pokażemy podobieństwa i pułapki.">
            <Chips
              items={[...LANGS, NO_LANG].map((l) => ({ id: l, label: l }))}
              selected={d.languages ? (d.languages.length ? d.languages.map((l) => l.lang) : [NO_LANG]) : []}
              onToggle={(lang) => {
                if (lang === NO_LANG) return set({ languages: d.languages && !d.languages.length ? undefined : [] });
                const cur = d.languages ?? [];
                const has = cur.some((l) => l.lang === lang);
                const nextLangs = has ? cur.filter((l) => l.lang !== lang) : [...cur, { lang, level: '' }];
                set({ languages: nextLangs.length ? nextLangs : undefined });
              }}
            />
            {!!d.languages?.length && (
              <>
                <p className="onb-sub">Twój poziom</p>
                <div className="onb-list">
                  {d.languages.map((l) => (
                    <label key={l.lang} className="onb-lang">
                      <span>{l.lang}</span>
                      <select
                        value={l.level}
                        aria-label={`Poziom: ${l.lang}`}
                        onChange={(e) => set({ languages: d.languages!.map((x) => (x.lang === l.lang ? { ...x, level: e.target.value } : x)) })}
                      >
                        <option value="">wybierz</option>
                        {LANG_LEVELS.map((lv) => (
                          <option key={lv} value={lv}>
                            {lv}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </>
            )}
          </Q>
        )}

        {step === 'minutes' && (
          <Q eyebrow="Twój czas" title="Ile czasu dziennie chcesz poświęcać?" help="Możesz go rozłożyć na kilka krótszych sesji w ciągu dnia.">
            <Radios items={MINUTES.map((m) => ({ id: String(m.min), label: m.label, sub: m.sub }))} value={d.minutes ? String(d.minutes) : undefined} onPick={(id) => set({ minutes: Number(id) })} label="Czas dziennie" />
          </Q>
        )}

        {step === 'focus' && (
          <Q eyebrow="Priorytety" title="Na czym zależy Ci najbardziej?" help="Ustalimy na tej podstawie proporcje ćwiczeń.">
            <Chips items={FOCUS} selected={d.focus ?? []} onToggle={(f) => set({ focus: toggle(d.focus, f as LearnerProfile['focus'][number], MAX_FOCUS) })} />
            <p className="onb-sub accent">
              Wybrano {d.focus?.length ?? 0} z {MAX_FOCUS}
            </p>
          </Q>
        )}

        <div className="onb-foot">
          <span>{hintFor(step, d)}</span>
          <button type="submit" className="onb-next" disabled={!valid} aria-label={i === steps.length - 1 ? 'Ułóż mój program' : 'Dalej'}>
            <ArrowIcon />
          </button>
        </div>
      </form>
    </div>
  );
}

function hintFor(step: Step, d: Partial<LearnerProfile>) {
  if (!profileStepValid(step, d)) {
    if (step === 'description') return 'Napisz kilka słów, żeby przejść dalej';
    if (step === 'stage') return 'Wybierz etap i datę w przyszłości';
    if (step === 'languages' && d.languages?.length) return 'Ustaw poziom każdego języka';
    return 'Strzałka włączy się po odpowiedzi';
  }
  switch (step) {
    case 'name':
      return 'Wystarczy samo imię lub pseudonim';
    case 'goals':
      return 'Możesz zaznaczyć kilka odpowiedzi';
    case 'description':
      return 'Wystarczy kilka zdań';
    case 'minutes':
      return 'Później zmienisz to w Ustawieniach';
    case 'focus':
      return 'Gotowe? Ułożymy Twój program';
    default:
      return 'Możesz przejść dalej';
  }
}

function Q({ eyebrow, title, help, children }: { eyebrow: string; title: string; help: string; children: React.ReactNode }) {
  return (
    <div className="onb-q">
      <p className="onb-eyebrow">{eyebrow}</p>
      <h1 className="onb-title">{title}</h1>
      <p className="onb-help">{help}</p>
      {children}
    </div>
  );
}

function Chips({ items, selected, onToggle }: { items: { id: string; label: string }[]; selected: string[]; onToggle: (id: string) => void }) {
  return (
    <div className="onb-chips">
      {items.map((it) => {
        const on = selected.includes(it.id);
        return (
          <button type="button" key={it.id} className={'onb-chip' + (on ? ' on' : '')} aria-pressed={on} onClick={() => onToggle(it.id)}>
            {on && (
              <span className="onb-tick">
                <Check />
              </span>
            )}
            {it.label}
          </button>
        );
      })}
    </div>
  );
}

function Radios({ items, value, onPick, label }: { items: { id: string; label: string; badge?: string; sub?: string }[]; value?: string; onPick: (id: string) => void; label: string }) {
  return (
    <div className="onb-list" role="radiogroup" aria-label={label}>
      {items.map((it) => {
        const on = value === it.id;
        return (
          <button type="button" key={it.id} role="radio" aria-checked={on} className={'onb-radio' + (on ? ' on' : '')} onClick={() => onPick(it.id)}>
            <span className="onb-dot" />
            <span className="onb-radio-txt">
              {it.label}
              {it.sub && <small>{it.sub}</small>}
            </span>
            {it.badge && <span className="onb-badge">{it.badge}</span>}
          </button>
        );
      })}
    </div>
  );
}

function BigOption({ on, title, sub, onClick }: { on: boolean; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={'onb-big' + (on ? ' on' : '')} onClick={onClick}>
      <b>{title}</b>
      <span>{sub}</span>
    </button>
  );
}

function Planning({ real, onFinished }: { real: number; onFinished: () => void }) {
  // kroki przechodzą płynnie: każdy jest widoczny co najmniej przez chwilę, ale nie wyprzedza prawdziwej pracy
  const [shown, setShown] = useState(0);
  const [note, setNote] = useState(0);
  const max = real === 0 ? 1 : real;
  useEffect(() => {
    if (shown >= PLAN_STEPS.length) {
      const t = window.setTimeout(onFinished, 700);
      return () => clearTimeout(t);
    }
    if (shown + 1 > max) return;
    const t = window.setTimeout(() => setShown(shown + 1), STEP_MS[shown]);
    return () => clearTimeout(t);
    // onFinished pochodzi z rodzica i nie zmienia sensu kroku
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown, max]);
  useEffect(() => {
    const t = window.setInterval(() => setNote((n) => n + 1), 4000);
    return () => clearInterval(t);
  }, []);
  const help =
    shown <= 1
      ? PLAN_NOTES[note % PLAN_NOTES.length]
      : shown === 2
        ? 'Piszemy lekcję pod Twoje sytuacje i sprawdzamy ją pod kątem błędów.'
        : 'Ustalamy dzienne tempo i terminy kolejnych etapów.';
  return (
    <div className="onb-plan" aria-busy="true">
      <p className="onb-plan-brand">Parliamo</p>
      <div className="onb-spinner" aria-hidden="true" />
      <h1 className="onb-plan-title">Dobieramy program nauki dopasowany do Ciebie</h1>
      <p className="onb-plan-help" aria-live="polite">
        {help}
      </p>
      <ul className="onb-plan-steps">
        {PLAN_STEPS.map((s, k) => (
          <li key={s} className={k < shown ? 'done' : k === shown ? 'now' : ''}>
            <span className="onb-plan-ic">{k < shown && <Check />}</span>
            {s}
          </li>
        ))}
      </ul>
      <p className="onb-plan-foot">To może potrwać do minuty.</p>
    </div>
  );
}

function Ready({ onStart }: { onStart: () => void }) {
  const course = useCourse();
  const plan = getState().progress.plan;
  const name = getState().progress.profile?.name;
  const fmt = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });
  const lessons = course.sequence.filter((x) => x.topic || (x.unit && !x.kept && x.unit.id !== 'conv'));
  return (
    <div className="onb onb-ready">
      <div className="onb-q">
        <p className="onb-eyebrow">Gotowe</p>
        <h1 className="onb-title">{name ? `${name}, Twój program jest gotowy` : 'Twój program jest gotowy'}</h1>
        {plan?.summary && <p className="onb-help">{plan.summary}</p>}
        {!!plan?.milestones.length && (
          <>
            <p className="onb-sub">Kamienie milowe</p>
            <ol className="milestones">
              {plan.milestones.map((m) => (
                <li key={m.by + m.title}>
                  <span>{fmt(m.by)}</span>
                  {m.title}
                </li>
              ))}
            </ol>
          </>
        )}
        <p className="onb-sub">Twoje lekcje ({lessons.length})</p>
        <ol className="onb-path">
          {lessons.map(({ unit, topic }, k) => {
            const x = (unit ?? topic)!;
            const ai = !!topic || unit?.source === 'ai';
            return (
              <li key={x.id}>
                <span className="onb-path-n">{k + 1}</span>
                <span className="onb-path-t">
                  <b>{x.title}</b>
                  <small>
                    tydz. {x.week} · {x.level}
                    {ai ? (unit ? ' · napisana dla Ciebie' : ' · AI napisze ją dla Ciebie') : ''}
                  </small>
                </span>
              </li>
            );
          })}
        </ol>
      </div>
      <div className="onb-foot">
        <span>Kolejne lekcje AI napisze, zanim do nich dojdziesz</span>
        <button className="btn primary onb-start" onClick={onStart}>
          Zaczynamy
        </button>
      </div>
    </div>
  );
}
