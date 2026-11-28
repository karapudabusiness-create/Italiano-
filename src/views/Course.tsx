import { useState } from 'react';
import { ROADMAP } from '../content/course';
import type { RoadmapTopic, Unit } from '../content/types';
import { isKnown } from '../engine/srs';
import { useApp } from '../lib/store';
import { useCourse } from '../lib/useCourse';
import { Note } from '../components/Note';
import { aiAvailable } from '../lib/ai';
import { generateUnit } from './aiTasks';

interface Props {
  startUnit: (unitId: string) => void;
}

export function Course({ startUnit }: Props) {
  const course = useCourse();
  const P = useApp((s) => s.progress.cards);
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [custom, setCustom] = useState('');

  const generated = new Set(course.units.map((u) => u.id));
  const pending = ROADMAP.filter((t) => !generated.has(t.id));
  const allUnlockedSeen = course.unlocked.length === course.units.length && course.order.every((id) => P[id]);

  async function gen(topic: RoadmapTopic) {
    setBusy(topic.id);
    setErr(null);
    try {
      await generateUnit(topic, course);
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Nie udało się wygenerować lekcji.');
    } finally {
      setBusy(null);
    }
  }

  const stat = (u: Unit) => {
    const ids = [...course.cards.values()].filter((c) => c.unit === u.id).map((c) => c.id);
    const seen = ids.filter((id) => P[id]).length;
    const known = ids.filter((id) => isKnown(P[id])).length;
    return { total: ids.length, seen, known };
  };

  return (
    <div className="view">
      <header className="top">
        <div>
          <p className="eyebrow">Plan kursu</p>
          <h1 className="h1">Corso</h1>
        </div>
      </header>
      <p className="muted">Kolejną lekcję odblokowujesz, gdy wprowadzisz 80% kart z poprzedniej. Kolor paska oznacza karty opanowane, jaśniejszy odcień to karty wprowadzone.</p>

      <ol className="units">
        {course.units.map((u) => {
          const s = stat(u);
          const locked = !course.unlocked.includes(u.id);
          return (
            <li key={u.id} className={'unit' + (locked ? ' locked' : '')}>
              <button className="unit-head" onClick={() => setOpen(open === u.id ? null : u.id)} aria-expanded={open === u.id}>
                <span className="wk">tydz. {u.week}</span>
                <span className="unit-t">
                  <b>{u.title}</b>
                  <span>{u.sub}</span>
                </span>
                <span className="lvl">{u.level}{u.source === 'ai' ? ' · AI' : ''}</span>
              </button>
              <div className="bar two">
                <i className="seen" style={{ width: `${(s.seen / Math.max(1, s.total)) * 100}%` }} />
                <i style={{ width: `${(s.known / Math.max(1, s.total)) * 100}%` }} />
              </div>
              <p className="small muted">
                {s.known} opanowanych · {s.seen}/{s.total} wprowadzonych
              </p>
              {open === u.id && (
                <div className="unit-body">
                  <Note unit={u} />
                  <button className="btn primary" disabled={locked} onClick={() => startUnit(u.id)}>
                    {locked ? 'Zablokowana' : s.seen < s.total ? 'Ucz się z tej lekcji' : 'Wszystko wprowadzone'}
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ol>

      <h2 className="h3">Dalej w planie</h2>
      {!aiAvailable() && <p className="muted small">Kolejne lekcje generuje AI. Zaloguj się w zakładce Ustawienia, żeby z tego korzystać.</p>}
      {err && <p className="error">{err}</p>}
      <ol className="units">
        {pending.map((t, i) => (
          <li key={t.id} className="unit future">
            <div className="unit-head">
              <span className="wk">tydz. {t.week}</span>
              <span className="unit-t">
                <b>{t.title}</b>
                <span>{t.sub}</span>
              </span>
              <span className="lvl">{t.level}</span>
            </div>
            {i === 0 && (
              <button className="btn small" disabled={!aiAvailable() || !!busy} onClick={() => gen(t)}>
                {busy === t.id ? 'Generuję lekcję…' : allUnlockedSeen ? 'Wygeneruj teraz (polecane)' : 'Wygeneruj lekcję'}
              </button>
            )}
          </li>
        ))}
      </ol>

      <div className="card">
        <p className="eyebrow">Własny temat</p>
        <p className="small muted">Np. „wynajem mieszkania”, „rozmowa o bieganiu”, „u fryzjera”. AI zbuduje lekcję na Twoim poziomie.</p>
        <form
          className="answer"
          onSubmit={(e) => {
            e.preventDefault();
            if (!custom.trim()) return;
            void gen({ id: 'c' + Date.now().toString(36), week: course.units[course.units.length - 1]?.week ?? 1, level: 'A2', title: custom.trim(), sub: 'Temat własny', brief: custom.trim() }).then(() => setCustom(''));
          }}
        >
          <input value={custom} onChange={(e) => setCustom(e.target.value)} placeholder="Temat lekcji" />
          <button className="btn small primary" disabled={!aiAvailable() || !!busy || !custom.trim()}>
            Utwórz
          </button>
        </form>
      </div>
    </div>
  );
}
