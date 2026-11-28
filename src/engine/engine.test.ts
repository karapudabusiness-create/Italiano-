import { describe, expect, it } from 'vitest';
import { UNITS } from '../content/course';
import { buildCatalog, splitArticle } from './catalog';
import { check } from './check';
import { newCardState, review, isKnown } from './srs';
import { computePace } from './pace';
import { emptyProgress } from './progress';
import { buildSession, clozeTarget, unlockedUnits } from './session';

const { cards, order } = buildCatalog(UNITS);

describe('catalog', () => {
  it('builds cards from all units', () => {
    expect(cards.size).toBeGreaterThan(200);
    expect(new Set(order).size).toBe(order.length);
  });
  it('splits articles', () => {
    expect(splitArticle('la casa')).toEqual({ article: 'la', core: 'casa' });
    expect(splitArticle('l’acqua')).toEqual({ article: "l'", core: 'acqua' });
    expect(splitArticle('lavorare').article).toBeNull();
    expect(splitArticle('in ritardo').article).toBeNull();
    expect(splitArticle('lunedì').article).toBeNull();
  });
  it('finds cloze targets', () => {
    const c = [...cards.values()].find((c) => c.it === 'il conto')!;
    expect(clozeTarget(c)).toBe('conto');
  });
});

describe('check', () => {
  it('accepts exact and alternatives', () => {
    expect(check('Grazie', 'grazie').ok).toBe(true);
    expect(check('sì!', 'sì').rating).toBe(3);
  });
  it('accent errors are hard-but-ok', () => {
    const r = check('citta', 'città');
    expect(r.ok).toBe(true);
    expect(r.tags).toContain('akcent');
  });
  it('missing article tolerated', () => {
    const r = check('casa', 'la casa');
    expect(r.ok).toBe(true);
    expect(r.tags).toContain('rodzajnik');
  });
  it('wrong article tagged', () => {
    const r = check('il acqua', "l’acqua", { es: ['el agua'] });
    expect(r.ok).toBe(false);
  });
  it('spanish interference detected', () => {
    const r = check('tengo hambre', 'ho fame', { es: ['tengo hambre'] });
    expect(r.ok).toBe(false);
    expect(r.tags).toContain('hiszpański');
  });
  it('spanish -s ending in conjugation', () => {
    const r = check('parlas', 'parli', { kind: 'conj' });
    expect(r.tags).toEqual(expect.arrayContaining(['odmiana', 'hiszpański']));
  });
  it('apostrophe variants', () => {
    expect(check("c'e", 'c’è').ok).toBe(true);
  });
});

describe('srs', () => {
  it('grows intervals with good answers and resets on failure', () => {
    let s = newCardState(0);
    let t = 0;
    const DAY = 86_400_000;
    for (let i = 0; i < 6; i++) {
      s = review(s, 3, t);
      t = s.due;
    }
    expect(s.s).toBeGreaterThan(20);
    expect(isKnown(s)).toBe(true);
    const failed = review(s, 1, t);
    expect(failed.s).toBeLessThan(s.s);
    expect(failed.due - t).toBeLessThan(DAY);
    expect(failed.lapses).toBe(1);
  });
});

describe('pace & sessions', () => {
  it('new session introduces cards from first unit', () => {
    const p = emptyProgress();
    const pace = computePace(p, {});
    expect(pace.left).toBeGreaterThan(0);
    const tasks = buildSession({ kind: 'new', cards, order, progress: p, caps: { tts: true }, newLeft: pace.left });
    expect(tasks.length).toBe(8);
    expect(tasks.every((t) => t.mode === 'intro')).toBe(true);
    expect(cards.get(tasks[0].cardId)!.unit).toBe('u01');
  });
  it('slows down with low accuracy', () => {
    const p = emptyProgress();
    p.recent = Array(40).fill(0).map((_, i) => (i % 3 === 0 ? 1 : 0));
    const pace = computePace(p, {});
    expect(pace.quota).toBeLessThan(10);
  });
  it('unlocks next unit only after 80% seen', () => {
    const units = UNITS.map((u) => u.id);
    expect(unlockedUnits(units, cards, {})).toEqual(['u01']);
  });
});
