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

import { synonymsFor } from './catalog';
import { mergeProgress } from './progress';
import { applyPlacement, buildPlacement } from './session';

describe('round 2', () => {
  it('finds synonyms by shared Polish meaning', () => {
    const abitare = [...cards.values()].find((c) => c.it === 'abitare')!;
    expect(synonymsFor(abitare, cards.values())).toContain('vivere');
    const pf = [...cards.values()].find((c) => c.it === 'per favore')!;
    expect(synonymsFor(pf, cards.values())).not.toContain('prego');
  });
  it('merges progress per card', () => {
    const a = emptyProgress(1000);
    const b = emptyProgress(2000);
    a.cards.x = { s: 5, d: 5, due: 0, last: 500, stage: 3, reps: 4, lapses: 0, seen: 0 };
    b.cards.x = { s: 1, d: 5, due: 0, last: 100, stage: 1, reps: 1, lapses: 0, seen: 0 };
    b.cards.y = { s: 1, d: 5, due: 0, last: 100, stage: 1, reps: 1, lapses: 0, seen: 0 };
    b.updatedAt = 3000;
    const m = mergeProgress(a, b);
    expect(m.cards.x.reps).toBe(4);
    expect(m.cards.y).toBeDefined();
  });
  it('placement marks strong units as known', () => {
    const units = UNITS.map((u) => u.id);
    const tasks = buildPlacement(units, cards);
    expect(tasks.length).toBe(units.length * 4);
    const p = emptyProgress();
    const res = tasks.map((t) => ({ id: t.cardId, ok: cards.get(t.cardId)!.unit === 'u01' }));
    const out = applyPlacement(p, res, cards);
    expect(out.knownUnits).toEqual(['u01']);
    expect(Object.keys(p.cards).length).toBe([...cards.values()].filter((c) => c.unit === 'u01').length);
  });
});

import { estimateLevel, weeklyStats, weekStart } from './stats';
import { ROADMAP } from '../content/course';
import { dayKey as dk, emptyDay } from './progress';

describe('stats', () => {
  it('estimates level from mastered material', () => {
    const empty = estimateLevel(UNITS, ROADMAP, cards, {});
    expect(empty.current).toBe('start');
    expect(empty.next).toBe('A1');
    const P: Record<string, import('./srs').CardState> = {};
    for (const c of cards.values()) if (UNITS.find((u) => u.id === c.unit)?.level === 'A1') P[c.id] = { s: 10, d: 4, due: 0, last: 0, stage: 4, reps: 5, lapses: 0, seen: 0 };
    const est = estimateLevel(UNITS, ROADMAP, cards, P);
    expect(est.perLevel[0].share).toBeGreaterThan(0.5);
  });
  it('aggregates weekly stats from Monday', () => {
    const mon = weekStart(new Date('2026-11-26T10:00:00'));
    expect(mon.getDay()).toBe(1);
    const logs = { [dk(new Date('2026-11-24T10:00:00'))]: { ...emptyDay(dk(new Date('2026-11-24T10:00:00'))), sec: { rev: 1200, new: 0, ai: 0, quick: 0 }, newCards: 5 } };
    const w = weeklyStats(logs, 2, new Date('2026-11-28T10:00:00'));
    expect(w[1].minutes).toBe(20);
    expect(w[1].activeDays).toBe(1);
    expect(w[1].newCards).toBe(5);
  });
});

import { SentenceSplitter } from './text';

describe('sentence splitter', () => {
  it('emits complete sentences as the stream arrives', () => {
    const sp = new SentenceSplitter();
    expect(sp.push('Buongiorno! Cosa ')).toEqual([]); // „Buongiorno!” za krótkie — czeka
    expect(sp.push('prende stamattina? Abbiamo ')).toEqual(['Buongiorno! Cosa prende stamattina?']);
    expect(sp.push('cornetti freschi. ')).toEqual(['Abbiamo cornetti freschi.']);
    expect(sp.push('Va bene')).toEqual([]);
    expect(sp.flush()).toEqual(['Va bene']);
  });

  it('quickFirst: krótka reakcja na początku idzie od razu, dalej zwykłe zdania', () => {
    const sp = new SentenceSplitter({ quickFirst: true });
    expect(sp.push('Ah, perfetto! ')).toEqual(['Ah, perfetto!']);
    expect(sp.push('Il treno parte alle dieci. ')).toEqual(['Il treno parte alle dieci.']);
  });

  it('quickFirst: bez kropki pierwszy kawałek kończy przecinek po kilku słowach', () => {
    const sp = new SentenceSplitter({ quickFirst: true });
    expect(sp.push('Certo, ')).toEqual([]);
    expect(sp.push('il treno per Firenze, ')).toEqual(['Certo, il treno per Firenze,']);
  });
});

describe('sprawdzanie bez hiszpańskiego', () => {
  it('osoba bez hiszpańskiego nie dostaje oznaczenia „wpływ hiszpańskiego”', () => {
    expect(check('la ciudad', 'la città', { es: ['la ciudad'] }).tags).toContain('hiszpański');
    const r = check('la ciudad', 'la città', { es: ['la ciudad'], spanish: false });
    expect(r.tags).not.toContain('hiszpański');
    expect(r.tags.length).toBeGreaterThan(0);
  });
});

