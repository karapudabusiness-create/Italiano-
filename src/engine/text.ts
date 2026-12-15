/**
 * Dzieli strumień tekstu na zdania gotowe do wymówienia.
 * push() zwraca zdania zakończone kropką/pytajnikiem/wykrzyknikiem; flush() oddaje resztę na końcu.
 */
export class SentenceSplitter {
  private buf = '';
  private first: boolean;
  /** quickFirst: pierwszy kawałek oddaj jak najwcześniej (krótka reakcja albo fragment do przecinka), żeby głos ruszył od razu */
  constructor(opts: { quickFirst?: boolean } = {}) {
    this.first = !!opts.quickFirst;
  }

  push(chunk: string): string[] {
    this.buf += chunk;
    const out: string[] = [];
    if (this.first) {
      // koniec zdania (choćby „Ah, perfetto!”) albo przecinek po co najmniej 3 słowach
      const m = /^.*?[.!?…]+["»”)]?(?=\s)/s.exec(this.buf) ?? /^(?:\S+\s+){2,}?\S+,(?=\s)/s.exec(this.buf);
      if (m) {
        const s = m[0].trim();
        if (s) out.push(s);
        this.buf = this.buf.slice(m[0].length);
        this.first = false;
      }
    }
    // koniec zdania: . ! ? … (także kilka naraz), po którym jest spacja lub nowa linia
    const re = /[.!?…]+["»”)]?(?=\s)/g;
    let last = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(this.buf))) {
      const end = m.index + m[0].length;
      const s = this.buf.slice(last, end).trim();
      // zbyt krótkie kawałki (np. „Sì.”) doklejamy do następnego zdania, żeby mowa nie była szarpana
      if (s.length >= 12 || /[?]$/.test(s)) {
        out.push(s);
        last = end;
      }
    }
    this.buf = this.buf.slice(last);
    return out;
  }

  flush(): string[] {
    const s = this.buf.trim();
    this.buf = '';
    return s ? [s] : [];
  }
}
