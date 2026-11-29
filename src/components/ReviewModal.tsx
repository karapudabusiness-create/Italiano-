import { useEffect, useRef, useState } from 'react';
import { runWeeklyReview, type ReviewPhase } from '../lib/review';
import { useApp } from '../lib/store';
import type { CourseView } from '../lib/useCourse';

const STEPS: { phase: ReviewPhase | 'done'; label: string }[] = [
  { phase: 'collect', label: 'Zbieramy Twoje wyniki z tygodnia' },
  { phase: 'ask', label: 'AI analizuje odpowiedzi i błędy' },
  { phase: 'apply', label: 'Poprawiamy dalszą część programu' },
];
/** podpisy zmieniające się, gdy AI pracuje */
const NOTES = [
  'Sprawdzamy skuteczność odpowiedzi…',
  'Szukamy powtarzających się błędów…',
  'Porównujemy tempo z Twoim celem…',
  'Patrzymy, które słowa sprawiają kłopot…',
  'Dobieramy kolejne tematy pod Twoje sytuacje…',
];
/** każdy krok widoczny co najmniej tyle, żeby dało się go przeczytać */
const MIN_STEP_MS = 1400;

/** Okno z postępem ręcznego przeglądu tygodnia: kroki na żywo, potem wynik */
export function ReviewModal({ course, onClose }: { course: CourseView; onClose: () => void }) {
  const [phase, setPhase] = useState<ReviewPhase | 'done' | 'error'>('collect');
  const [note, setNote] = useState(0);
  const review = useApp((s) => s.progress.plan?.reviews?.at(-1));
  const startedAt = useRef(Date.now());
  const shownAt = useRef(Date.now());

  // strona pod okienkiem stoi w miejscu, dopóki okienko jest otwarte
  useEffect(() => {
    document.documentElement.classList.add('locked');
    return () => document.documentElement.classList.remove('locked');
  }, []);

  useEffect(() => {
    let alive = true;
    // kolejne kroki pokazujemy z minimalnym czasem, żeby szybkie kroki nie mignęły
    const queue: (ReviewPhase | 'done' | 'error')[] = [];
    let pumping = false;
    const pump = async () => {
      if (pumping) return;
      pumping = true;
      while (queue.length && alive) {
        const wait = MIN_STEP_MS - (Date.now() - shownAt.current);
        if (wait > 0) await new Promise((r) => setTimeout(r, wait));
        if (!alive) break;
        setPhase(queue.shift()!);
        shownAt.current = Date.now();
      }
      pumping = false;
    };
    const push = (p: ReviewPhase | 'done' | 'error') => {
      queue.push(p);
      void pump();
    };
    startedAt.current = Date.now();
    void runWeeklyReview(course, (p) => p !== 'collect' && push(p)).then((ok) => push(ok ? 'done' : 'error'));
    const t = window.setInterval(() => setNote((n) => n + 1), 2500);
    return () => {
      alive = false;
      clearInterval(t);
    };
    // przegląd uruchamia się raz, przy otwarciu okna
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const working = phase !== 'done' && phase !== 'error';
  const idx = STEPS.findIndex((s) => s.phase === phase);
  return (
    <div className="modal-back" onTouchMove={(e) => e.target === e.currentTarget && e.preventDefault()} role="dialog" aria-modal="true" aria-labelledby="review-title">
      <div className="modal">
        {working ? (
          <>
            <div className="empty-spinner" aria-hidden="true" />
            <h2 id="review-title" className="h2">
              Przegląd tygodnia
            </h2>
            <p className="muted small" aria-live="polite">
              {phase === 'ask' ? NOTES[note % NOTES.length] : STEPS[idx]?.label + '…'}
            </p>
            <ul className="modal-steps">
              {STEPS.map((s, k) => (
                <li key={s.phase} className={k < idx ? 'done' : k === idx ? 'now' : ''}>
                  <span className="ms-ic" aria-hidden="true">
                    {k < idx ? '✓' : ''}
                  </span>
                  {s.label}
                </li>
              ))}
            </ul>
          </>
        ) : phase === 'done' && review ? (
          <>
            <h2 id="review-title" className="h2">
              Przegląd gotowy
            </h2>
            <p>{review.summary}</p>
            {review.changes.length > 0 && (
              <ul className="review-changes">
                {review.changes.map((c) => (
                  <li key={c}>{c}</li>
                ))}
              </ul>
            )}
            <button className="btn primary" onClick={onClose}>
              Zamknij
            </button>
          </>
        ) : (
          <>
            <h2 id="review-title" className="h2">
              Nie udało się
            </h2>
            <p>AI nie przygotowało przeglądu. Sprawdź połączenie i spróbuj za chwilę.</p>
            <button className="btn primary" onClick={onClose}>
              Zamknij
            </button>
          </>
        )}
      </div>
    </div>
  );
}
