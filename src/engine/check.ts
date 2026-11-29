import type { Rating } from './srs';

export type ErrorTag =
  | 'akcent'
  | 'rodzajnik'
  | 'odmiana'
  | 'hiszpański'
  | 'pisownia'
  | 'słownictwo'
  | 'ze słuchu'
  | 'szyk'
  | 'przyimki';

export const TAG_LABEL: Record<ErrorTag, string> = {
  akcent: 'Akcenty (à, è, ì, ò, ù)',
  rodzajnik: 'Rodzajniki',
  odmiana: 'Odmiana czasowników',
  hiszpański: 'Wpływ hiszpańskiego',
  pisownia: 'Pisownia',
  słownictwo: 'Słownictwo',
  'ze słuchu': 'Rozumienie ze słuchu',
  szyk: 'Szyk zdania',
  przyimki: 'Przyimki (a, in, da, di…)',
};

export interface CheckResult {
  ok: boolean;
  rating: Rating;
  tags: ErrorTag[];
  note?: string;
  expected: string;
}

export function norm(s: string) {
  return s
    .toLowerCase()
    .replace(/[’‘`´]/g, "'")
    .replace(/[.,!?¿¡;:"«»()…]/g, ' ')
    .replace(/\s*'\s*/g, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function stripAccents(s: string) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '');
}

export function lev(a: string, b: string) {
  if (a === b) return 0;
  const m = a.length,
    n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[n];
}

const ARTICLES = /^(il|lo|la|i|gli|le|l'|un|uno|una|un')\s?/;

function dropArticle(s: string) {
  const m = s.match(ARTICLES);
  if (!m) return s;
  if (!m[0].endsWith(' ') && !m[0].endsWith("'")) return s;
  return s.slice(m[0].length);
}

export function alternatives(answer: string) {
  return answer
    .split(' / ')
    .map((a) => a.trim())
    .filter(Boolean);
}

export interface CheckOpts {
  /** uczeń zna hiszpański: tylko wtedy błąd może być oznaczony jako wpływ hiszpańskiego */
  spanish?: boolean;
  /** hiszpańskie odpowiedniki — trafienie w nie oznacza interferencję */
  es?: string[];
  kind?: 'vocab' | 'conj' | 'listen' | 'order';
  /** czy brak rodzajnika ma być tolerowany (zaliczone z trudem) */
  articleMatters?: boolean;
}

export function check(given: string, expected: string | string[], opts: CheckOpts = {}): CheckResult {
  const exp = (Array.isArray(expected) ? expected : alternatives(expected)).filter(Boolean);
  const g = norm(given);
  const shown = exp[0] ?? '';
  if (!g) return { ok: false, rating: 1, tags: [], expected: shown, note: 'Brak odpowiedzi' };

  for (const e of exp) {
    const n = norm(e);
    if (g === n) return { ok: true, rating: 3, tags: [], expected: e };
  }
  for (const e of exp) {
    const n = norm(e);
    if (stripAccents(g) === stripAccents(n))
      return { ok: true, rating: 2, tags: ['akcent'], expected: e, note: `Uważaj na akcent: ${e}` };
    if (opts.articleMatters !== false && dropArticle(n) !== n && g === dropArticle(n))
      return { ok: true, rating: 2, tags: ['rodzajnik'], expected: e, note: `Ucz się z rodzajnikiem: ${e}` };
    if (n.length >= 5 && lev(stripAccents(g), stripAccents(n)) === 1)
      return { ok: true, rating: 2, tags: ['pisownia'], expected: e, note: `Prawie, literówka. Poprawnie: ${e}` };
  }

  // błąd — ustalamy jego typ
  const tags: ErrorTag[] = [];
  const gs = stripAccents(g);
  const esHit = (opts.es ?? [])
    .flatMap(alternatives)
    .some((x) => {
      const xs = stripAccents(norm(x));
      return xs === gs || (xs.length >= 4 && lev(xs, gs) <= 1);
    });
  const best = exp
    .map((e) => stripAccents(norm(e)))
    .reduce((b, n) => Math.min(b, lev(gs, n)), Infinity);
  const bestExp = exp.map((e) => norm(e))[0] ?? '';

  const spanishOn = opts.spanish !== false;
  if (esHit && spanishOn) tags.push('hiszpański');
  if (opts.kind === 'conj') {
    tags.push('odmiana');
    if (spanishOn && /s$/.test(gs) && !/s$/.test(stripAccents(bestExp))) tags.includes('hiszpański') || tags.push('hiszpański');
  } else if (opts.kind === 'listen') {
    tags.push('ze słuchu');
  } else if (opts.kind === 'order') {
    tags.push('szyk');
  } else {
    const ga = g.match(ARTICLES)?.[0]?.trim();
    const ea = bestExp.match(ARTICLES)?.[0]?.trim();
    if (ga && ea && ga !== ea && dropArticle(g) === dropArticle(bestExp)) tags.push('rodzajnik');
    else if (best <= 2 && !(esHit && spanishOn)) tags.push('pisownia');
    else if (!(esHit && spanishOn)) tags.push('słownictwo');
  }
  // wykrycie typowo hiszpańskich końcówek/zbitek
  if (spanishOn && !tags.includes('hiszpański') && /(ción|dad|ue|ie|ll|ñ)/.test(g) && !/(ue|ie)/.test(bestExp)) {
    if (/(ción|dad|ll|ñ)/.test(g)) tags.push('hiszpański');
  }
  return { ok: false, rating: 1, tags, expected: shown };
}

const PREPS = /^(a|in|da|di|per|con|su|tra|fra)$|^(al|allo|alla|all'|ai|agli|alle|dal|dallo|dalla|dall'|dai|dagli|dalle|del|dello|della|dell'|dei|degli|delle|nel|nello|nella|nell'|nei|negli|nelle|sul|sullo|sulla|sull'|sui|sugli|sulle)$/;
const ARTS = /^(il|lo|la|l'|i|gli|le|un|uno|una|un')$/;

/** Typ błędu dla ćwiczenia gramatycznego na podstawie poprawnej odpowiedzi */
export function gramTag(answer: string): ErrorTag {
  const a = norm(answer);
  if (ARTS.test(a)) return 'rodzajnik';
  if (PREPS.test(a)) return 'przyimki';
  return 'odmiana';
}

/** Porównanie słowo po słowie (do oceny wymowy i zdań): które słowa wzorca padły w odpowiedzi */
export function wordMatch(given: string, expected: string) {
  const g = stripAccents(norm(given)).split(' ').filter(Boolean);
  const pool = [...g];
  const words = norm(expected)
    .split(' ')
    .filter(Boolean)
    .map((w) => {
      const ws = stripAccents(w);
      const i = pool.findIndex((x) => x === ws || (ws.length >= 5 && lev(x, ws) <= 1));
      if (i >= 0) pool.splice(i, 1);
      return { w, ok: i >= 0 };
    });
  const score = words.length ? words.filter((x) => x.ok).length / words.length : 0;
  return { words, score };
}
