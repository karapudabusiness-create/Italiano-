import { useState } from 'react';
import type { Task } from '../engine/session';
import { PASS_SCORE, type Milestone } from '../engine/profile';
import { milestoneExam, milestoneKey } from '../lib/review';
import { drillToTasks } from './aiTasks';
import { aiAvailable } from '../lib/ai';
import { useCourse } from '../lib/useCourse';
import { computePace } from '../engine/pace';
import { dayKey, emptyDay, streak, totalSec, type ActivityKind } from '../engine/progress';
import type { SessionKind } from '../engine/session';
import { updateProgress, useApp } from '../lib/store';
import { defaultWeeklyGoals, weeklyStats } from '../engine/stats';
import { STAGES, knowsSpanish } from '../engine/profile';

interface Props {
  start: (k: SessionKind) => void;
  openAi: () => void;
  /** mini egzamin do kamienia milowego */
  startExam: (tasks: Task[], milestone: string) => void;
}

const BLOCKS: { kind: ActivityKind; title: string; sub: string; share: number; action: 'rev' | 'new' | 'ai' | 'quick' }[] = [
  { kind: 'rev', title: 'Powtórki', sub: 'Najlepiej rano, karty zaplanowane na dziś', share: 0.25, action: 'rev' },
  { kind: 'new', title: 'Nowa lekcja', sub: 'Nowe słowa i gramatyka w bloku do 8 kart', share: 0.35, action: 'new' },
  { kind: 'ai', title: 'Rozmowa i pisanie z AI', sub: 'Scenki, pisanie, słuchanie', share: 0.25, action: 'ai' },
  { kind: 'quick', title: 'Szybka sesja', sub: 'Krótkie sesje po ok. 5 minut, wieczorem albo w kolejce', share: 0.15, action: 'quick' },
];

export function Today({ start, openAi, startExam }: Props) {
  const progress = useApp((s) => s.progress);
  const logs = useApp((s) => s.logs);
  const sync = useApp((s) => s.sync);
  const today = logs[dayKey()] ?? emptyDay();
  const goal = progress.settings.goalMin;
  const mins = Math.floor(totalSec(today) / 60);
  const pace = computePace(progress, logs);
  const st = streak(logs);
  const pct = Math.min(1, mins / goal);
  const R = 70;
  const C = 2 * Math.PI * R;
  const date = new Date().toLocaleDateString('pl-PL', { weekday: 'long', day: 'numeric', month: 'long' });
  const target = new Date(progress.settings.targetDate + 'T12:00:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });

  return (
    <div className="view">
      <header className="top">
        <div>
          <p className="eyebrow">{date}</p>
          <h1 className="h1">Oggi</h1>
        </div>
        <span className={'sync ' + sync} title="Stan synchronizacji">
          {sync === 'ok' ? 'zapisane w chmurze' : sync === 'syncing' ? 'zapisuję…' : sync === 'error' ? 'błąd zapisu' : sync === 'local' ? 'tylko lokalnie' : 'niezalogowany'}
        </span>
      </header>

      <section className="hero">
        <div className="ring">
          <svg viewBox="0 0 180 180" aria-hidden="true">
            <circle cx="90" cy="90" r={R} className="ring-bg" />
            <circle cx="90" cy="90" r={R} className="ring-fg" strokeDasharray={C} strokeDashoffset={C * (1 - pct)} transform="rotate(-90 90 90)" />
          </svg>
          <div className="ring-txt">
            <b>{mins}</b>
            <span>z {goal} min</span>
          </div>
        </div>
        <dl className="hero-stats">
          <div>
            <dt>Seria</dt>
            <dd>{st} {st === 1 ? 'dzień' : 'dni'}</dd>
          </div>
          <div>
            <dt>Do powtórki</dt>
            <dd>{pace.due}</dd>
          </div>
          <div>
            <dt>Opanowane</dt>
            <dd>{pace.known}</dd>
          </div>
          <div>
            <dt>Nowe dziś</dt>
            <dd>
              {today.newCards}/{pace.quota}
            </dd>
          </div>
        </dl>
      </section>

      {!progress.placementDone && Object.keys(progress.cards).length < 15 && (
        <section className="card accent">
          <p className="eyebrow">Na początek</p>
          <p>
            <b>Test na start, ok. 5 minut.</b> {knowsSpanish(progress.profile) ? 'Dzięki hiszpańskiemu sporo już rozumiesz. ' : 'Skoro trochę już umiesz, nie zaczynaj od zera. '}Test sprawdzi po kilka słów z każdej lekcji, a to, co znasz, przeniesie do szybkich powtórek zamiast uczyć od zera.
          </p>
          <div className="row">
            <button className="btn primary" onClick={() => start('placement')}>
              Zrób test
            </button>
            <button
              className="btn ghost"
              onClick={() =>
                updateProgress((p) => {
                  p.placementDone = true;
                })
              }
            >
              Pomiń
            </button>
          </div>
        </section>
      )}

      <h2 className="h3">Plan dnia</h2>
      <ul className="blocks">
        {BLOCKS.map((b) => {
          const target = Math.round(goal * b.share);
          const done = Math.floor(today.sec[b.kind] / 60);
          const complete = done >= target;
          return (
            <li key={b.kind} className={'block' + (complete ? ' done' : '')}>
              <div className="block-meter" style={{ ['--p' as string]: Math.min(1, done / target) }} />
              <div className="block-txt">
                <b>{b.title}</b>
                <span>{b.sub}</span>
                <span className="mins">
                  {done} / {target} min{b.kind === 'rev' && pace.due ? ` · ${pace.due} kart czeka` : ''}
                  {b.kind === 'new' ? ` · zostało ${pace.left} nowych` : ''}
                  {b.kind === 'quick' && target > 5 ? ` · ok. ${Math.round(target / 5)}× po 5 min` : ''}
                </span>
              </div>
              <button className="btn small primary" onClick={() => (b.action === 'ai' ? openAi() : start(b.action))}>
                {complete ? 'Jeszcze' : 'Start'}
              </button>
            </li>
          );
        })}
      </ul>

      <WeekCard />

      <section className="card pace">
        <p className="eyebrow">Tempo dopasowane do Ciebie</p>
        <p>{pace.reason}</p>
        <p className="small muted">Dziś możesz wprowadzić {pace.quota} nowych kart. Limit przelicza się po każdej odpowiedzi.</p>
      </section>

      <ReviewCard />
      <PlanCard startExam={startExam} />

      {(!progress.profile || progress.profile.hasDeadline) && (
      <section className="card trip">
        <div className="trip-head">
          <div>
            <p className="eyebrow">{progress.profile ? `Do celu: ${STAGES.find((x) => x.id === progress.profile!.stage)?.label ?? 'termin'}` : 'Do celu'}</p>
            <p className="trip-days">{pace.daysLeft} dni</p>
          </div>
          <p className="small muted">cel na {target}: {progress.settings.targetKnown} opanowanych kart</p>
        </div>
        <div className="bar thick">
          <i style={{ width: `${Math.min(100, (pace.known / progress.settings.targetKnown) * 100)}%` }} />
          {pace.hasData && <em style={{ left: `${Math.min(100, (pace.projected / progress.settings.targetKnown) * 100)}%` }} />}
        </div>
        <p className="small">
          Teraz <b>{pace.known}</b>
          {pace.hasData ? (
            <>
              {' '}· prognoza <b>{pace.projected}</b>. {pace.onTrack ? 'Idziesz zgodnie z planem.' : 'Prognoza jest poniżej celu. Dodaj jedną krótką sesję dziennie.'}
            </>
          ) : (
            '. Prognoza pojawi się po pierwszym dniu nauki.'
          )}
        </p>
      </section>
      )}
    </div>
  );
}

function PlanCard({ startExam }: { startExam: (tasks: Task[], key: string) => void }) {
  const plan = useApp((s) => s.progress.plan);
  const name = useApp((s) => s.progress.profile?.name);
  const course = useCourse();
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  if (!plan) return null;
  const today = new Date().toISOString().slice(0, 10);
  const soon = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
  // następny niezaliczony kamień milowy
  const next = plan.milestones.find((m) => !(m.result && m.result.score >= PASS_SCORE));
  const fmt = (d: string) => new Date(d + 'T12:00:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'long' });
  async function exam(m: Milestone) {
    setErr(null);
    setBusy(milestoneKey(m));
    try {
      const items = await milestoneExam(m, course);
      if (items.length < 5) throw new Error('AI nie przygotowało egzaminu. Spróbuj ponownie.');
      startExam(drillToTasks(items), milestoneKey(m));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nie udało się przygotować egzaminu.');
    } finally {
      setBusy(null);
    }
  }
  return (
    <section className="card">
      <p className="eyebrow">Twój program{name ? `, ${name}` : ''}</p>
      <p>{plan.summary}</p>
      {plan.milestones.length > 0 && (
        <ol className="milestones">
          {plan.milestones.map((m) => {
            const passed = !!m.result && m.result.score >= PASS_SCORE;
            const isNext = m === next;
            const due = isNext && m.by <= soon;
            return (
              <li key={m.by + m.title} className={passed ? 'passed' : isNext ? 'next' : m.by < today ? 'past' : ''}>
                <span>
                  {fmt(m.by)}
                  {passed ? ` · zaliczony ${Math.round(m.result!.score * 100)}%` : m.result ? ` · ostatnio ${Math.round(m.result.score * 100)}%` : ''}
                </span>
                {m.title}
                {isNext && aiAvailable() && (
                  <button className={'btn small' + (due ? ' primary' : '')} disabled={!!busy} onClick={() => exam(m)}>
                    {busy === milestoneKey(m) ? 'Przygotowuję egzamin…' : due ? 'Czas na mini egzamin' : 'Sprawdź się wcześniej'}
                  </button>
                )}
              </li>
            );
          })}
        </ol>
      )}
      {err && <p className="error small">{err}</p>}
    </section>
  );
}

/** Cotygodniowy przegląd od AI: co poszło, co zmieniło się w programie */
function ReviewCard() {
  const review = useApp((s) => s.progress.plan?.reviews?.at(-1));
  if (!review || review.seen || Date.now() - review.at > 7 * 86_400_000) return null;
  return (
    <section className="card review-card">
      <p className="eyebrow">Przegląd tygodnia</p>
      <p>{review.summary}</p>
      {review.changes.length > 0 && (
        <ul className="review-changes">
          {review.changes.map((c) => (
            <li key={c}>{c}</li>
          ))}
        </ul>
      )}
      <button
        className="btn small"
        onClick={() =>
          updateProgress((p) => {
            if (p.plan?.reviews?.length) p.plan = { ...p.plan, reviews: p.plan.reviews.map((r) => (r.at === review.at ? { ...r, seen: true } : r)) };
          })
        }
      >
        Rozumiem
      </button>
    </section>
  );
}

function WeekCard() {
  const logs = useApp((s) => s.logs);
  const settings = useApp((s) => s.progress.settings);
  const goals = settings.weekly ?? defaultWeeklyGoals(settings.goalMin);
  const w = weeklyStats(logs, 1)[0];
  const rows = [
    { t: 'Minuty', v: w.minutes, g: goals.minutes, unit: 'min' },
    { t: 'Dni z nauką (≥ 15 min)', v: w.activeDays, g: goals.days, unit: '' },
    { t: 'Nowe karty', v: w.newCards, g: goals.newCards, unit: '' },
  ];
  const done = rows.filter((r) => r.v >= r.g).length;
  return (
    <section className="card">
      <div className="row between">
        <p className="eyebrow">Ten tydzień</p>
        <span className="small muted">{done}/3 celów</span>
      </div>
      {rows.map((r) => (
        <div key={r.t} className="skill">
          <div className="row between">
            <span className="small">{r.t}</span>
            <span className="small">
              <b>{r.v}</b> / {r.g} {r.unit}
            </span>
          </div>
          <div className={'bar' + (r.v >= r.g ? ' warn' : '')}>
            <i style={{ width: `${Math.min(100, (r.v / Math.max(1, r.g)) * 100)}%` }} />
          </div>
        </div>
      ))}
    </section>
  );
}
