import { useMemo } from 'react';
import { ROADMAP, UNITS } from '../content/course';
import type { RoadmapTopic, Unit } from '../content/types';
import { buildCatalog, type Card } from '../engine/catalog';
import { unlockedUnits } from '../engine/session';
import { resolveSyllabus, unitsForProfile } from '../engine/profile';
import { getState, useApp } from './store';

export interface CourseView {
  units: Unit[];
  cards: Map<string, Card>;
  order: string[]; // tylko odblokowane jednostki
  unlocked: string[];
  unitTitles: string[];
  /** tematy z programu, których AI jeszcze nie napisało */
  pending: RoadmapTopic[];
  /** cały program w kolejności nauki: gotowe lekcje i tematy do napisania */
  sequence: { unit?: Unit; topic?: RoadmapTopic; kept?: boolean }[];
  /** następny temat do napisania, gdy uczeń jest już blisko niego */
  nextTopicDue: RoadmapTopic | null;
}

export function useCourse(): CourseView {
  const aiUnits = useApp((s) => s.progress.aiUnits);
  const P = useApp((s) => s.progress.cards);
  const profile = useApp((s) => s.progress.profile);
  const syllabus = useApp((s) => s.progress.plan?.syllabus);
  // program od AI wyznacza lekcje i ich kolejność; bez niego obowiązuje stały kurs
  // (karty P celowo poza zależnościami: lista lekcji nie musi się przeliczać po każdej odpowiedzi)
  const { units, pending, sequence } = useMemo<{ units: Unit[]; pending: RoadmapTopic[]; sequence: { unit?: Unit; topic?: RoadmapTopic; kept?: boolean }[] }>(() => {
    const base = unitsForProfile(UNITS, profile);
    const ai = unitsForProfile(aiUnits, profile);
    if (syllabus?.length) return resolveSyllabus(syllabus, base, ai, getCards(), profile?.minutes);
    const all = [...base, ...ai];
    const have = new Set(all.map((u) => u.id));
    const rest = ROADMAP.filter((t) => !have.has(t.id));
    return { units: all, pending: rest, sequence: [...all.map((unit) => ({ unit })), ...rest.map((topic) => ({ topic }))] };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aiUnits, profile, syllabus]);
  const { cards, order: all } = useMemo(() => buildCatalog(units), [units]);
  const unlocked = useMemo(() => {
    // lekcje odblokowują się po kolei aż do pierwszego tematu, którego AI jeszcze nie napisało;
    // „Z rozmów” i lekcje już zaczęte są zawsze dostępne
    const firstPending = sequence.findIndex((x) => x.topic);
    const chain = (firstPending < 0 ? sequence : sequence.slice(0, firstPending)).flatMap((x) => (x.unit && !x.kept && x.unit.id !== 'conv' ? [x.unit.id] : []));
    const res = new Set(unlockedUnits(chain, cards, P));
    const started = new Set(Object.keys(P).map((id) => id.split(':')[1]));
    for (const u of units) if (u.id === 'conv' || started.has(u.id)) res.add(u.id);
    // lekcje AI spoza programu (np. własny temat) są dostępne od razu
    for (const x of sequence) if (x.kept && x.unit?.source === 'ai') res.add(x.unit.id);
    return units.map((u) => u.id).filter((id) => res.has(id));
  }, [units, sequence, cards, P]);
  const order = useMemo(() => all.filter((id) => unlocked.includes(cards.get(id)!.unit)), [all, unlocked, cards]);
  const unitTitles = useMemo(
    () => units.filter((u) => unlocked.includes(u.id)).map((u) => u.title),
    [units, unlocked],
  );
  const nextTopicDue = useMemo(() => {
    const firstPending = sequence.findIndex((x) => x.topic);
    if (firstPending < 0) return null;
    const before = sequence.slice(0, firstPending).flatMap((x) => (x.unit && !x.kept && x.unit.id !== 'conv' ? [x.unit.id] : []));
    const reached = before.filter((id) => unlocked.includes(id)).length;
    return reached >= before.length - 1 ? sequence[firstPending].topic! : null;
  }, [sequence, unlocked]);
  return { units, cards, order, unlocked, unitTitles, pending, sequence, nextTopicDue };
}

function getCards() {
  return getState().progress.cards;
}
