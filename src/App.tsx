import { useEffect, useState } from 'react';
import { Today } from './views/Today';
import { Course } from './views/Course';
import { Ai } from './views/Ai';
import { Stats } from './views/Stats';
import { SessionView } from './views/Session';
import type { SessionKind, Task } from './engine/session';

type Tab = 'oggi' | 'corso' | 'ai' | 'progressi';

const TABS: { id: Tab; label: string; icon: React.ReactNode }[] = [
  { id: 'oggi', label: 'Dziś', icon: <path d="M12 3a9 9 0 1 0 9 9M12 7v5l3 2" /> },
  { id: 'corso', label: 'Kurs', icon: <path d="M4 5h7a2 2 0 0 1 2 2v12a2 2 0 0 0-2-2H4zM20 5h-5a2 2 0 0 0-2 2v12a2 2 0 0 1 2-2h5z" /> },
  { id: 'ai', label: 'AI', icon: <path d="M4 5h16v11H9l-5 4zM8 10h8M8 13h5" /> },
  { id: 'progressi', label: 'Postępy', icon: <path d="M5 20V11M12 20V5M19 20v-6" /> },
];

interface Active {
  kind: SessionKind;
  unitId?: string;
  tasks?: Task[];
  weakIds?: string[];
  key: number;
}

export default function App() {
  const [tab, setTab] = useState<Tab>(() => (location.hash.slice(1) as Tab) || 'oggi');
  const [active, setActive] = useState<Active | null>(null);

  useEffect(() => {
    history.replaceState(null, '', '#' + tab);
    window.scrollTo(0, 0);
  }, [tab]);

  const start = (kind: SessionKind, unitId?: string, tasks?: Task[], weakIds?: string[]) => setActive({ kind, unitId, tasks, weakIds, key: Date.now() });

  return (
    <div className="app">
      <main>
        {tab === 'oggi' && <Today start={(k) => start(k)} openAi={() => setTab('ai')} />}
        {tab === 'corso' && <Course startUnit={(u) => start('new', u)} />}
        {tab === 'ai' && <Ai startDrill={(t) => start('weak', undefined, t)} />}
        {tab === 'progressi' && <Stats start={(k) => start(k)} trainIds={(ids) => start('weak', undefined, undefined, ids)} />}
      </main>
      <nav className="tabs" aria-label="Nawigacja">
        {TABS.map((t) => (
          <button key={t.id} className={tab === t.id ? 'on' : ''} onClick={() => setTab(t.id)} aria-current={tab === t.id ? 'page' : undefined}>
            <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
              {t.icon}
            </svg>
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      {active && <SessionView key={active.key} kind={active.kind} unitId={active.unitId} presetTasks={active.tasks} weakIds={active.weakIds} onClose={() => setActive(null)} />}
    </div>
  );
}
