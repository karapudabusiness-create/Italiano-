import { useEffect, useState } from 'react';
import { currentSubscription, enablePush, isIosBrowserTab, pushSupported } from '../lib/push';
import { useApp } from '../lib/store';

const DISMISS = 'italiano.push.dismissed';

/**
 * Propozycja włączenia przypomnień (4 dziennie, w losowych porach rano, w ciągu dnia, po południu i wieczorem).
 * Pokazuje się na ekranie Dziś, dopóki ktoś ich nie włączy albo nie odłoży na później.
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
    void currentSubscription().then((sub) => setShow(!sub || Notification.permission !== 'granted'));
  }, [session]);

  if (!show) return null;
  return (
    <section className="card push-prompt">
      <p className="eyebrow">Przypomnienia</p>
      <p>Cztery krótkie przypomnienia dziennie: rano, w ciągu dnia, po południu i wieczorem, za każdym razem o trochę innej porze. Gdy zrobisz dzienny cel, resztę dnia nie przeszkadzamy.</p>
      {msg && <p className="small error">{msg}</p>}
      <div className="row gap">
        <button
          className="btn primary"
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
          className="btn ghost"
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
    </section>
  );
}
