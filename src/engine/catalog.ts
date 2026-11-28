import type { Unit } from '../content/types';

export type CardKind = 'v' | 'cj' | 'tr' | 'ff' | 'g';

/** Karta to najmniejsza jednostka, którą system planuje do powtórki. */
export interface Card {
  id: string;
  kind: CardKind;
  unit: string;
  it: string; // poprawna odpowiedź po włosku (alternatywy rozdzielone " / ")
  pl: string;
  es: string; // hiszpański odpowiednik / pułapka
  exIt?: string;
  exPl?: string;
  // tylko dla odmiany
  forms?: string[];
  esForms?: string[];
  tense?: string;
  // tylko dla mostu ES→IT
  rule?: string;
  // tylko dla fałszywych przyjaciół
  trapPl?: string;
  // tylko dla gramatyki: zdanie z luką, opcje, wyjaśnienie
  gap?: string;
  options?: string[];
  why?: string;
}

const ARTICLE_RE = /^(il|lo|la|i|gli|le|l’|l')\s?/i;

export function splitArticle(it: string): { article: string | null; core: string } {
  const m = it.match(ARTICLE_RE);
  if (!m) return { article: null, core: it };
  // "i" i "le" mogą być początkiem zwykłych słów — wymagamy spacji albo apostrofu
  const art = m[1].toLowerCase();
  const rest = it.slice(m[0].length);
  if ((art === 'i' || art === 'le' || art === 'la' || art === 'lo' || art === 'il' || art === 'gli') && !/\s/.test(m[0])) {
    return { article: null, core: it };
  }
  return { article: art.replace('’', "'"), core: rest };
}

export function isNoun(card: Card) {
  return card.kind === 'v' && splitArticle(card.it).article !== null;
}

export function buildCatalog(units: Unit[]): { cards: Map<string, Card>; order: string[] } {
  const cards = new Map<string, Card>();
  const order: string[] = [];
  const add = (c: Card) => {
    if (cards.has(c.id)) return;
    cards.set(c.id, c);
    order.push(c.id);
  };
  for (const u of units) {
    // Kolejność wprowadzania w jednostce: most/fałszywi przyjaciele, słowa, a odmiany wplecione po słowach
    u.bridge?.forEach(([es, it, pl, rule], i) =>
      add({ id: `tr:${u.id}:${i}`, kind: 'tr', unit: u.id, it, pl, es, rule }),
    );
    u.ff?.forEach(([it, pl, trapPl, esWord], i) =>
      add({ id: `ff:${u.id}:${i}`, kind: 'ff', unit: u.id, it, pl, es: esWord, trapPl }),
    );
    const conjQueue = [...(u.conj ?? [])];
    u.items?.forEach(([it, pl, es, exIt, exPl], i) => {
      add({ id: `v:${u.id}:${i}`, kind: 'v', unit: u.id, it, pl, es, exIt, exPl });
      // odmiana czasownika wchodzi zaraz po jego bezokoliczniku, jeśli taki jest w słownictwie
      const ci = conjQueue.findIndex((c) => c.v === it);
      if (ci >= 0) {
        const c = conjQueue.splice(ci, 1)[0];
        add(conjCard(u.id, c));
      }
    });
    conjQueue.forEach((c) => add(conjCard(u.id, c)));
    // ćwiczenia gramatyczne na końcu jednostki, gdy słownictwo jest już wprowadzone
    u.gram?.forEach(([gap, it, opts, pl, why], i) =>
      add({ id: `g:${u.id}:${i}`, kind: 'g', unit: u.id, it, pl, es: '', gap, options: opts.split('|').map((o) => o.trim()), why }),
    );
  }
  return { cards, order };
}

function conjCard(unit: string, c: NonNullable<Unit['conj']>[number]): Card {
  return {
    id: `cj:${unit}:${c.v}:${c.tense}`,
    kind: 'cj',
    unit,
    it: c.v,
    pl: c.pl,
    es: c.es,
    forms: c.forms,
    esForms: c.esForms,
    tense: c.tense,
  };
}

/** Znaczenia polskie rozbite na człony: "żyć, mieszkać" → ["żyć", "mieszkać"]. Dopisek w nawiasie zostaje, bo rozróżnia znaczenia ("proszę (prośba)"). */
export function meanings(pl: string) {
  return pl
    .replace(/\([^)]*\)/g, (m) => m.replace(/[,;/]/g, ' '))
    .split(/[,;/]/)
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

/**
 * Inne włoskie słowa o tym samym polskim znaczeniu (np. "mieszkać" → abitare / vivere).
 * Gdy uczeń wpisze synonim, zaliczamy odpowiedź i pokazujemy, o które słowo chodziło.
 */
export function synonymsFor(card: Card, cards: Iterable<Card>): string[] {
  if (card.kind !== 'v') return [];
  const mine = new Set(meanings(card.pl));
  const out: string[] = [];
  for (const c of cards) {
    if (c.id === card.id || c.kind !== 'v' || c.it === card.it) continue;
    if (meanings(c.pl).some((m) => mine.has(m))) out.push(c.it);
  }
  return [...new Set(out)];
}
