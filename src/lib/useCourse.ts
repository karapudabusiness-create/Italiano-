import { useMemo } from 'react';
import { UNITS } from '../content/course';
import type { Unit } from '../content/types';
import { buildCatalog, type Card } from '../engine/catalog';
import { unlockedUnits } from '../engine/session';
import { useApp } from './store';

export interface CourseView {
  units: Unit[];
  cards: Map<string, Card>;
  order: string[]; // tylko odblokowane jednostki
  unlocked: string[];
  unitTitles: string[];
}

export function useCourse(): CourseView {
  const aiUnits = useApp((s) => s.progress.aiUnits);
  const P = useApp((s) => s.progress.cards);
  const units = useMemo(() => [...UNITS, ...aiUnits], [aiUnits]);
  const { cards, order: all } = useMemo(() => buildCatalog(units), [units]);
  const unlocked = useMemo(() => {
    // jednostka „Z rozmów” jest zawsze dostępna, reszta odblokowuje się po kolei
    const chain = units.filter((u) => u.id !== 'conv').map((u) => u.id);
    const res = unlockedUnits(chain, cards, P);
    return units.some((u) => u.id === 'conv') ? [...res, 'conv'] : res;
  }, [units, cards, P]);
  const order = useMemo(() => all.filter((id) => unlocked.includes(cards.get(id)!.unit)), [all, unlocked, cards]);
  const unitTitles = useMemo(
    () => units.filter((u) => unlocked.includes(u.id)).map((u) => u.title),
    [units, unlocked],
  );
  return { units, cards, order, unlocked, unitTitles };
}
