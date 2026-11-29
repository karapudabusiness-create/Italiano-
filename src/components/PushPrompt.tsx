import { useEffect, useState } from 'react';
import { currentSubscription, enablePush, isIosBrowserTab, pushSupported } from '../lib/push';
import { useApp } from '../lib/store';

const DISMISS = 'italiano.push.dismissed';

const Icon = ({ d, size = 18 }: { d: React.ReactNode; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {d}
  </svg>
);
const SLOTS: [React.ReactNode, string, string][] = [
  [<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>, 'Rano', '7:30–9:30'],
  [<><path d="M17 8h1a4 4 0 0 1 0 8h-1" /><path d="M3 8h14v9a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4z" /><path d="M6 2v2M10 2v2M14 2v2" /></>, 'W ciągu dnia', '11:30–13:30'],
  [<><circle cx="12" cy="12" r="9" /><path d="M12 7v5l3 2" /></>, 'Po południu', '15:30–17:30'],
  [<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />, 'Wieczorem', '19:30–21:00'],
];

/**
 * Okienko z propozycją przypomnień (4 dziennie, w losowych porach): raz po wejściu do panelu,
 * tylko gdy przypomnienia nie są włączone; „Nie teraz” chowa je na tydzień, odmowa w telefonie — na zawsze.
 */
export function PushPrompt() {
  const session = useApp((s) => s.session);
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!session || !pushSupported() || isIosBrowserTab()) return;
    if (Notification.permission === 'denied') return;
    try {
      const until = Number(localStorage.getItem(DISMISS) ?? 0);
      if (until > Date.now()) return;
    } catch {
      /* tryb prywatny */
    }
    // chwila po wejściu do panelu, żeby okienko nie wyskoczyło w trakcie przejścia ekranów
    let alive = true;
    const t = window.setTimeout(() => {
      // gdy service worker jeszcze nie wstał, nie czekamy w nieskończoność: brak subskrypcji
      const sub = Promise.race([currentSubscription().catch(() => null), new Promise<null>((r) => setTimeout(() => r(null), 3000))]);
      void sub.then((s) => alive && setShow(!s || Notification.permission !== 'granted'));
    }, 900);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [session]);

  // tło pod okienkiem stoi w miejscu
  useEffect(() => {
    if (!show) return;
    document.documentElement.classList.add('locked');
    return () => document.documentElement.classList.remove('locked');
  }, [show]);

  if (!show) return null;
  return (
    <div className="modal-back" role="dialog" aria-modal="true" aria-labelledby="push-title">
      <div className="modal push-modal">
        <span className="auth-badge push-bell">
          <Icon size={40} d={<><path d="M6 8a6 6 0 1 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" /></>} />
        </span>
        <h2 id="push-title" className="push-title">
          Włączyć przypomnienia?
        </h2>
        <p className="muted">4 krótkie przypomnienia dziennie, za każdym razem o trochę innej porze.</p>
        <ul className="push-slots">
          {SLOTS.map(([d, t, w]) => (
            <li key={t}>
              <span className="push-ic">
                <Icon d={d} />
              </span>
              <b>{t}</b>
              <span className="muted">{w}</span>
            </li>
          ))}
        </ul>
        <p className="small muted">Gdy zrobisz dzienny cel, resztę dnia nie przeszkadzamy. Wyłączysz je w ustawieniach telefonu.</p>
        {msg && <p className="small error">{msg}</p>}
        <div className="push-actions">
        <button
          className="btn primary auth-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            setMsg(null);
            try {
              await enablePush(8, 20);
              setShow(false);
            } catch (e) {
              setMsg(e instanceof Error ? e.message : 'Nie udało się włączyć przypomnień.');
            } finally {
              setBusy(false);
            }
          }}
        >
          Włącz przypomnienia
        </button>
        <button
          className="btn link"
          onClick={() => {
            try {
              localStorage.setItem(DISMISS, String(Date.now() + 7 * 86_400_000));
            } catch {
              /* tryb prywatny */
            }
            setShow(false);
          }}
        >
          Nie teraz
        </button>
        </div>
      </div>
    </div>
  );
}
