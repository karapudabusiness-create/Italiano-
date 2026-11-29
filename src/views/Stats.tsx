import { useState } from 'react';
import { useApp } from '../lib/store';
import { useCourse } from '../lib/useCourse';
import { defaultWeeklyGoals, estimateLevel, weeklyStats } from '../engine/stats';
import { accuracy, computePace, weakTags } from '../engine/pace';
import { dayKey, totalSec, type Mistake } from '../engine/progress';
import { isKnown } from '../engine/srs';
import { TAG_LABEL, type ErrorTag } from '../engine/check';
import { knowsSpanish } from '../engine/profile';
import type { SessionKind } from '../engine/session';

export function Stats({ start, trainIds }: { start: (k: SessionKind) => void; trainIds: (ids: string[]) => void }) {
  const progress = useApp((s) => s.progress);
  const logs = useApp((s) => s.logs);
  const course = useCourse();
  const pace = computePace(progress, logs);
  const weak = weakTags(logs).filter(([t]) => t !== 'hiszpański' || knowsSpanish(progress.profile));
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
  // kategorie oparte na hiszpańskim tylko dla tych, którzy go znają (bez kart nie ma czego pokazywać)
  const spanish = knowsSpanish(progress.profile);
  const skills = [
    { t: 'Słownictwo i zwroty', ...byKind('v') },
    { t: 'Odmiana czasowników', ...byKind('cj') },
    { t: 'Gramatyka', ...byKind('g') },
    ...(spanish ? [{ t: 'Most ES→IT', ...byKind('tr') }, { t: 'Fałszywi przyjaciele', ...byKind('ff') }] : []),
  ].filter((x) => x.total > 0);

  return (
    <div className="view">
      <header className="top">
        <div>
          <p className="eyebrow">Statystyki</p>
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

    </div>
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
  const spanish = useApp((s) => knowsSpanish(s.progress.profile));
  recent.forEach((m) => m.tags.forEach((t) => (t !== 'hiszpański' || spanish) && counts.set(t, (counts.get(t) ?? 0) + 1)));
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

function LevelCard() {
  const course = useCourse();
  const P = useApp((s) => s.progress.cards);
  const tests = useApp((s) => s.progress.tests);
  const est = estimateLevel(course.units, course.pending, course.cards, P);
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
