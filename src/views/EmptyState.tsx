import { useEffect, useState } from 'react';
import { computePace } from '../engine/pace';
import { dayKey } from '../engine/progress';
import type { SessionKind } from '../engine/session';
import { aiAvailable } from '../lib/ai';
import { getState, updateProgress, useApp } from '../lib/store';
import { useCourse } from '../lib/useCourse';
import { generateUnit, isWriting } from './aiTasks';

const BONUS = 5;

interface Props {
  kind: SessionKind;
  onClose: () => void;
  onStart: (k: SessionKind) => void;
  onOpenAi: () => void;
}

/** Ekran, gdy w sesji nie ma kart: mówi wprost, dlaczego, i podsuwa, co zrobić zamiast tego */
export function EmptyState({ kind, onClose, onStart, onOpenAi }: Props) {
  const course = useCourse();
  const logs = useApp((s) => s.logs);
  const progress = useApp((s) => s.progress);
  const pace = computePace(progress, logs);
  const topic = course.pending[0];
  const [writing, setWriting] = useState(() => !!topic && isWriting(topic.id));
  const [err, setErr] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  // lekcja pisana w tle: gdy się pojawi w kursie, od razu można ją zacząć
  useEffect(() => {
    if (!writing || !topic) return;
    const t = window.setInterval(() => {
      if (!isWriting(topic.id)) {
        setWriting(false);
        setReady(true);
      }
    }, 1000);
    return () => clearInterval(t);
  }, [writing, topic]);

  const write = () => {
    if (!topic) return;
    setErr(null);
    setWriting(true);
    generateUnit(topic, course)
      .then(() => onStart('new'))
      .catch((e) => {
        setWriting(false);
        setErr(e instanceof Error ? e.message : 'Nie udało się napisać lekcji.');
      });
  };
  const moreCards = () => {
    const day = dayKey();
    // dokładnie BONUS kart więcej niż już dziś wprowadzone, niezależnie od tego, ile limit wynosił
    const introduced = getState().logs[day]?.newCards ?? 0;
    updateProgress((p) => {
      const prev = p.bonusNew?.day === day ? p.bonusNew.n : 0;
      const baseQuota = computePace(p, getState().logs).quota - prev;
      p.bonusNew = { day, n: Math.max(0, introduced - baseQuota) + BONUS };
    });
    onStart('new');
  };
  const studied = Object.keys(getState().progress.cards).length > 0;
  const ai = aiAvailable();
  const AiBtn = ai ? (
    <button className="btn" onClick={onOpenAi}>
      Porozmawiaj z AI
    </button>
  ) : null;

  let title: string;
  let text: string;
  let actions: React.ReactNode;

  if (kind !== 'new') {
    title = 'Wszystko powtórzone';
    text = 'Nie masz teraz kart do powtórki. Kolejne pojawią się, gdy przyjdzie na nie pora, bo powtarzanie w odstępach utrwala słowa najlepiej.';
    actions = (
      <>
        <button className="btn primary" onClick={() => onStart('new')}>
          Nowa lekcja
        </button>
        {AiBtn}
      </>
    );
  } else if (ready) {
    title = 'Lekcja gotowa';
    text = 'AI skończyło pisać Twoją kolejną lekcję. Możesz zaczynać.';
    actions = (
      <button className="btn primary" onClick={() => onStart('new')}>
        Zacznij lekcję
      </button>
    );
  } else if (pace.blockedByReviews) {
    title = 'Najpierw powtórki';
    text = `Czeka na Ciebie ${pace.due} powtórek. Gdy je odrobisz, wrócą nowe słowa. Bez tego nowy materiał szybko by się zapominał.`;
    actions = (
      <>
        <button className="btn primary" onClick={() => onStart('rev')}>
          Zacznij powtórki
        </button>
        {AiBtn}
      </>
    );
  } else if (pace.left === 0) {
    title = pace.slowed ? 'Na dziś wystarczy nowych słów' : 'Dzisiejsze nowe słowa za Tobą';
    text = pace.slowed
      ? 'Ostatnio część odpowiedzi była błędna, więc zwalniamy z nowym materiałem, żeby to, co już poznałeś, dobrze się utrwaliło. Gdy wyniki się poprawią, nowych słów znów będzie więcej.'
      : `Poznałeś dziś ${pace.quota} nowych słów, czyli tyle, ile przewiduje Twoje tempo. Jutro kolejne, a teraz najlepiej je utrwalić.`;
    actions = (
      <>
        {studied && (
          <button className="btn primary" onClick={() => onStart('weak')}>
            Powtórz trudne słowa
          </button>
        )}
        {AiBtn}
        <button className="btn ghost" onClick={moreCards}>
          Mimo to ucz się dalej (+{BONUS} kart)
        </button>
      </>
    );
  } else if (topic) {
    title = writing ? 'Piszemy dla Ciebie kolejną lekcję' : 'Kolejna lekcja czeka na napisanie';
    text = writing
      ? `AI pisze lekcję „${topic.title}” pod Twój program i sprawdza ją pod kątem błędów. To zwykle trwa do minuty.`
      : `Następna w Twoim programie jest lekcja „${topic.title}”. AI napisze ją specjalnie dla Ciebie.`;
    actions = writing ? (
      <div className="empty-spinner" aria-label="Lekcja się pisze" />
    ) : (
      <>
        {ai ? (
          <button className="btn primary" onClick={write}>
            Napisz ją teraz
          </button>
        ) : (
          <p className="small muted">Zaloguj się, żeby AI mogło pisać lekcje.</p>
        )}
        {studied && (
          <button className="btn" onClick={() => onStart('weak')}>
            Powtórz trudne słowa
          </button>
        )}
      </>
    );
  } else {
    title = 'Cały program przerobiony';
    text = 'Wprowadziłeś już wszystkie lekcje z programu. W zakładce Kurs możesz poprosić AI o lekcję na dowolny temat albo ułożyć program od nowa w Ustawieniach.';
    actions = (
      <>
        {studied && (
          <button className="btn primary" onClick={() => onStart('weak')}>
            Powtórz trudne słowa
          </button>
        )}
        {AiBtn}
      </>
    );
  }

  return (
    <div className="sess">
      <div className="sess-body empty-state">
        <div className="empty-box">
          <h2 className="h2">{title}</h2>
          <p>{text}</p>
          {err && <p className="error">{err}</p>}
          <div className="empty-actions">{actions}</div>
        </div>
      </div>
      <div className="sess-foot">
        <button className="btn ghost" onClick={onClose}>
          Wróć do panelu
        </button>
      </div>
    </div>
  );
}
