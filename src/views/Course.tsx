import { useState } from 'react';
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

  const pending = course.pending;
  const hasPlan = useApp((s) => !!s.progress.plan?.syllabus);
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

      {hasPlan && <p className="small muted">Program ułożyło AI na podstawie Twoich odpowiedzi: lekcje oznaczone „AI” są pisane pod Ciebie, gdy do nich dochodzisz.</p>}
      {pending.length > 0 && !aiAvailable() && <p className="muted small">Część lekcji pisze AI. Zaloguj się w zakładce Ustawienia, żeby z tego korzystać.</p>}
      {err && <p className="error">{err}</p>}
      <ol className="units">
        {course.sequence.map(({ unit, topic, kept }) => {
          if (topic) {
            const first = topic.id === pending[0]?.id;
            return (
              <li key={topic.id} className="unit future">
                <div className="unit-head">
                  <span className="wk">tydz. {topic.week}</span>
                  <span className="unit-t">
                    <b>{topic.title}</b>
                    <span>{topic.sub}</span>
                  </span>
                  <span className="lvl">{topic.level} · AI</span>
                </div>
                {first && (
                  <button className="btn small" disabled={!aiAvailable() || !!busy} onClick={() => gen(topic)}>
                    {busy === topic.id ? 'Piszę lekcję…' : allUnlockedSeen ? 'Napisz teraz (polecane)' : 'Napisz tę lekcję teraz'}
                  </button>
                )}
              </li>
            );
          }
          const u = unit!;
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
                <span className="lvl">{u.level}{u.source === 'ai' ? ' · AI' : ''}{kept && u.source !== 'ai' ? ' · spoza programu' : ''}</span>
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
