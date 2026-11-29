import { useEffect, useMemo, useState } from 'react';
import { fetchAdminStats, fetchAdminVisits, type AdminStats, type AdminUser, type AdminVisits } from '../lib/admin';

const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' }) : '—');
const daysAgo = (s: string | null) => {
  if (!s) return null;
  const d = Math.floor((Date.now() - new Date(s + (s.length === 10 ? 'T12:00:00' : '')).getTime()) / 86_400_000);
  return d <= 0 ? 'dziś' : d === 1 ? 'wczoraj' : `${d} dni temu`;
};

/** Panel administratora — dane przychodzą z funkcji admin_stats, którą serwer wykonuje tylko dla administratora */
export function Admin({ onClose }: { onClose: () => void }) {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [visits, setVisits] = useState<AdminVisits | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState('');
  const [sort, setSort] = useState<'active' | 'known' | 'minutes' | 'new'>('active');

  async function load() {
    setBusy(true);
    setErr(null);
    try {
      setStats(await fetchAdminStats());
      // odwiedziny osobno: brak tabeli (np. przed migracją) nie psuje reszty panelu
      setVisits(await fetchAdminVisits().catch(() => null));
    } catch (e) {
      setErr(e instanceof Error ? e.message : 'Błąd');
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void load();
  }, []);

  const users = useMemo(() => {
    const list = (stats?.users ?? []).filter((u) => !q.trim() || u.email.toLowerCase().includes(q.trim().toLowerCase()));
    const key: Record<typeof sort, (u: AdminUser) => number> = {
      active: (u) => (u.last_active ? new Date(u.last_active).getTime() : 0),
      known: (u) => u.known,
      minutes: (u) => u.minutes_total,
      new: (u) => new Date(u.created_at).getTime(),
    };
    return [...list].sort((a, b) => key[sort](b) - key[sort](a));
  }, [stats, q, sort]);

  if (err)
    return (
      <div className="view">
        <header className="top">
          <div>
            <p className="eyebrow">Administrator</p>
            <h1 className="h1">Pannello</h1>
          </div>
        </header>
        <div className="card">
          <p className="error">{err}</p>
          <button className="btn ghost" onClick={onClose}>
            Wróć
          </button>
        </div>
      </div>
    );

  const t = stats?.totals;
  const maxActive = Math.max(1, ...(stats?.daily ?? []).map((d) => d.active));
  const maxMin = Math.max(1, ...(stats?.daily ?? []).map((d) => d.minutes));
  const maxVisitors = Math.max(1, ...(visits?.daily ?? []).map((d) => d.visitors));
  const maxOpens = Math.max(1, ...(visits?.daily ?? []).map((d) => d.opens));

  return (
    <div className="view admin">
      <header className="top">
        <div>
          <p className="eyebrow">Administrator · widoczne tylko dla Ciebie</p>
          <h1 className="h1">Pannello</h1>
        </div>
      </header>
      <div className="row between">
        <span className="small muted">{stats ? `Stan na ${new Date(stats.generated_at).toLocaleString('pl-PL', { hour: '2-digit', minute: '2-digit', day: 'numeric', month: 'short' })}` : 'Ładuję…'}</span>
        <button className="btn small ghost" onClick={load} disabled={busy}>
          {busy ? 'Odświeżam…' : '↻ Odśwież'}
        </button>
      </div>

      {t && (
        <section className="kpis admin-kpis">
          <div>
            <b>{t.accounts}</b>
            <span>kont (+{t.signups7} w 7 dni)</span>
          </div>
          <div>
            <b>{t.active7}</b>
            <span>aktywnych w 7 dni</span>
          </div>
          <div>
            <b>{t.active30}</b>
            <span>aktywnych w 30 dni</span>
          </div>
          <div>
            <b>{t.minutes7}</b>
            <span>minut nauki w 7 dni</span>
          </div>
          <div>
            <b>{t.answers7}</b>
            <span>odpowiedzi w 7 dni</span>
          </div>
          <div>
            <b>{t.accuracy7 === null ? '–' : Math.round(t.accuracy7 * 100) + '%'}</b>
            <span>skuteczność w 7 dni</span>
          </div>
          <div>
            <b>{t.ai7}</b>
            <span>zapytań do AI w 7 dni</span>
          </div>
          <div>
            <b>{t.push}</b>
            <span>z przypomnieniami</span>
          </div>
        </section>
      )}

      {stats && (
        <section className="card">
          <p className="eyebrow">Ostatnie 14 dni · aktywni użytkownicy i minuty</p>
          <div className="admin-chart">
            {stats.daily.map((d) => (
              <div key={d.day} className="ac-col" title={`${d.day}: ${d.active} aktywnych, ${d.minutes} min, ${d.signups} nowych kont`}>
                <span className="col-v">{d.active || ''}</span>
                <div className="ac-bars">
                  <i className="ac-a" style={{ height: `${(d.active / maxActive) * 100}%` }} />
                  <i className="ac-m" style={{ height: `${(d.minutes / maxMin) * 100}%` }} />
                </div>
                <span className="col-l">{new Date(d.day + 'T12:00:00').getDate()}</span>
              </div>
            ))}
          </div>
          <p className="small muted">
            <span className="dot a" /> aktywni użytkownicy (liczba nad słupkiem) <span className="dot m" /> minuty nauki
          </p>
        </section>
      )}

      {visits && (
        <section className="card">
          <p className="eyebrow">Odwiedziny · unikalne urządzenia</p>
          <div className="kpis admin-kpis">
            <div>
              <b>{visits.today}</b>
              <span>dziś</span>
            </div>
            <div>
              <b>{visits.visitors7}</b>
              <span>7 dni</span>
            </div>
            <div>
              <b>{visits.visitors30}</b>
              <span>30 dni</span>
            </div>
            <div>
              <b>{visits.opens7}</b>
              <span>otwarć w 7 dni</span>
            </div>
          </div>
          <div className="admin-chart">
            {visits.daily.map((d) => (
              <div key={d.day} className="ac-col" title={`${d.day}: ${d.visitors} urządzeń, ${d.opens} otwarć`}>
                <span className="col-v">{d.visitors || ''}</span>
                <div className="ac-bars">
                  <i className="ac-a" style={{ height: `${(d.visitors / maxVisitors) * 100}%` }} />
                  <i className="ac-m" style={{ height: `${(d.opens / maxOpens) * 100}%` }} />
                </div>
                <span className="col-l">{new Date(d.day + 'T12:00:00').getDate()}</span>
              </div>
            ))}
          </div>
          <p className="small muted">
            <span className="dot a" /> urządzenia (liczba nad słupkiem) <span className="dot m" /> otwarcia aplikacji · w tym {visits.guests7} bez logowania w 7 dni
          </p>
          <p className="small muted">
            Szczegóły (kraje, urządzenia, źródła wejść):{' '}
            <a href="https://vercel.com/dashboard" target="_blank" rel="noreferrer">
              Vercel → projekt parliamo1 → Analytics
            </a>
          </p>
        </section>
      )}

      {stats && (
        <section className="card">
          <p className="eyebrow">Użytkownicy ({users.length})</p>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Szukaj po e-mailu" />
          <div className="seg small-seg">
            {(
              [
                ['active', 'Aktywni'],
                ['known', 'Postęp'],
                ['minutes', 'Minuty'],
                ['new', 'Nowi'],
              ] as const
            ).map(([k, l]) => (
              <button key={k} className={sort === k ? 'on' : ''} onClick={() => setSort(k)}>
                {l}
              </button>
            ))}
          </div>
          <ul className="admin-users">
            {users.map((u) => (
              <li key={u.email}>
                <div>
                  <b className="au-email">{u.email}</b>
                  <span className="small muted"> · {u.provider === 'google' ? 'Google' : 'e-mail'}</span>
                </div>
                <div className="au-grid">
                  <span>
                    <b>{u.known}</b> opanowanych
                  </span>
                  <span>
                    <b>{u.introduced}</b> wprowadzonych
                  </span>
                  <span>
                    <b>{u.minutes7}</b> min / 7 dni
                  </span>
                  <span>
                    <b>{u.minutes_total}</b> min łącznie
                  </span>
                  <span>
                    <b>{u.days7}</b> dni nauki / 7
                  </span>
                  <span>
                    <b>{u.ai7}</b> AI / 7 dni
                  </span>
                </div>
                <p className="small muted">
                  Aktywność: {daysAgo(u.last_active) ?? 'jeszcze brak'} · konto od {fmtDate(u.created_at)} · logowanie {fmtDate(u.last_sign_in_at)}
                  {u.last_test !== null ? ` · test ${Math.round(u.last_test * 100)}%` : ''}
                  {u.push ? ' · przypomnienia ✓' : ''}
                </p>
              </li>
            ))}
          </ul>
        </section>
      )}
      <button className="btn ghost" onClick={onClose}>
        Zamknij panel
      </button>
    </div>
  );
}
