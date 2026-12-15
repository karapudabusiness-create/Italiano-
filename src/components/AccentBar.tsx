import type { RefObject } from 'react';

/** Włoskie znaki, których zwykle nie ma na polskiej klawiaturze */
export const ITALIAN_CHARS = ['à', 'è', 'é', 'ì', 'ò', 'ù', 'È', '’'];

/**
 * Pasek włoskich znaków pod polem odpowiedzi. Wstawia znak w miejscu kursora.
 * Stuknięcie nie zabiera fokusu z pola, więc klawiatura telefonu się nie chowa.
 */
export function AccentBar({
  target,
  value,
  onChange,
  disabled,
}: {
  target: RefObject<HTMLInputElement | HTMLTextAreaElement | null>;
  value: string;
  onChange: (v: string) => void;
  disabled?: boolean;
}) {
  const insert = (ch: string) => {
    const el = target.current;
    if (!el) return onChange(value + ch);
    const s = el.selectionStart ?? value.length;
    const e = el.selectionEnd ?? value.length;
    onChange(value.slice(0, s) + ch + value.slice(e));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(s + ch.length, s + ch.length);
    });
  };
  return (
    <div className="accents" aria-label="Włoskie znaki">
      {ITALIAN_CHARS.map((a) => (
        <button key={a} type="button" disabled={disabled} onPointerDown={(e) => e.preventDefault()} onClick={() => insert(a)}>
          {a}
        </button>
      ))}
    </div>
  );
}
