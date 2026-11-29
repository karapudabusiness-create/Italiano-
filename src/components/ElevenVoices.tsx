import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { updateProgress, useApp } from '../lib/store';
import { getLastTtsError, speak, stopSpeaking } from '../lib/speech';

interface Voice {
  id: string;
  name: string;
  desc: string;
}

const SAMPLE = 'Ciao! Benvenuto al bar. Cosa prendi stamattina?';

const isFemale = (v: Voice) => /\bfemale\b|woman|girl/i.test(v.desc);
const isMale = (v: Voice) => /\bmale\b|man\b|boy/i.test(v.desc) && !isFemale(v);

/** Wybór głosu ElevenLabs do rozmów z AI (gotowe głosy są dostępne na darmowym planie) */
export function ElevenVoices() {
  const session = useApp((s) => s.session);
  const selected = useApp((s) => s.progress.settings.elevenVoice);
  const rate = useApp((s) => s.progress.settings.ttsRate);
  const contentVoice = useApp((s) => s.progress.settings.contentVoice ?? 'eleven');
  const deviceVoice = useApp((s) => s.progress.settings.voice === 'device');
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const [usage, setUsage] = useState<{ used: number; limit: number; resetAt?: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [catPick, setCatPick] = useState<string | null>(null);
  const [hint, setHint] = useState<string | null>(null);

  useEffect(() => {
    if (!supabase || !session) return;
    void (async () => {
      const [v, u] = await Promise.all([
        supabase.functions.invoke<{ voices: Voice[] }>('tts', { body: { provider: 'eleven', action: 'voices' } }),
        supabase.functions.invoke<{ used: number; limit: number; resetAt?: number }>('tts', { body: { provider: 'eleven', action: 'usage' } }),
      ]);
      if (v.error || !v.data?.voices) setErr('ElevenLabs jest niedostępny. Sprawdź, czy w Supabase jest sekret ELEVENLABS_API_KEY.');
      else setVoices(v.data.voices);
      if (u.data) setUsage(u.data);
    })();
  }, [session]);

  // wyjście z Ustawień ucisza próbkę, żeby nie grała już na innym ekranie
  useEffect(() => {
    return () => stopSpeaking();
  }, []);

  /** wybór głosu ucisza poprzednią próbkę (także tę, która jeszcze się ładuje): gra tylko to, co włączysz ręcznie */
  const choose = (id: string) => {
    stopSpeaking();
    setPlaying(null);
    updateProgress((p) => {
      p.settings = { ...p.settings, elevenVoice: id };
    });
  };

  const sample = async (id: string) => {
    if (id !== current) choose(id);
    setPlaying(id);
    // wybrany głos zapisuje się od razu (synchronicznie), więc próbka idzie już nim; bez opóźnienia,
    // żeby zmiana głosu tuż po stuknięciu unieważniła tę próbkę zamiast odpalić ją nowym głosem
    const used = await speak(SAMPLE, rate, { provider: 'eleven', force: true });
    if (used === 'stale') return; // w międzyczasie zmieniono głos albo stuknięto inną próbkę
    setPlaying(null);
    const why = getLastTtsError();
    setHint(
      used === 'eleven'
        ? null
        : used === 'google'
          ? `Nie udało się pobrać głosu ElevenLabs${why ? ` (${why})` : ''}, więc usłyszałeś głos Google.`
          : why
            ? `Nie udało się pobrać nagrania (${why}), więc usłyszałeś głos systemowy telefonu.`
            : 'Telefon zablokował odtworzenie nagrania, więc usłyszałeś głos systemowy. Stuknij ▶ jeszcze raz.',
    );
  };

  if (!session) return null;

  const groups: [string, Voice[]][] = voices
    ? [
        ['Damskie', voices.filter(isFemale)],
        ['Męskie', voices.filter(isMale)],
        ['Pozostałe', voices.filter((v) => !isFemale(v) && !isMale(v))],
      ].filter(([, l]) => (l as Voice[]).length > 0) as [string, Voice[]][]
    : [];
  const current = selected ?? voices?.[0]?.id;
  // kategoria: ta, w której jest wybrany głos (albo wybrana ręcznie przełącznikiem)
  const currentCat = groups.find(([, l]) => l.some((v) => v.id === current))?.[0];
  const cat = catPick ?? currentCat ?? groups[0]?.[0];
  const catList = groups.find(([t]) => t === cat)?.[1] ?? [];
  const pickCat = (t: string) => {
    stopSpeaking();
    setPlaying(null);
    setCatPick(t);
    // po zmianie kategorii od razu wybierz pierwszy głos z niej, żeby lista nie była pusta
    const list = groups.find(([x]) => x === t)?.[1] ?? [];
    if (list.length && !list.some((v) => v.id === current)) choose(list[0].id);
  };

  return (
    <section className="card">
      <p className="eyebrow">Głos ElevenLabs</p>
      <label className="field">
        <span>Słówka, zdania i dialogi</span>
        <select
          value={contentVoice}
          onChange={(e) =>
            updateProgress((p) => {
              p.settings = { ...p.settings, contentVoice: e.target.value as 'eleven' | 'google' };
            })
          }
        >
          <option value="eleven">ElevenLabs</option>
          <option value="google">Google</option>
        </select>
      </label>
      <p className="small">
        Rozmowy z AI zawsze czyta ElevenLabs.{' '}
        {contentVoice === 'eleven'
          ? 'Słówka, zdania i dialogi też. Gdy zużyjesz 90% miesięcznego limitu, treści kursu przejdą na Google, a resztę zostawię na rozmowy.'
          : 'Słówka, zdania i dialogi czyta Google.'}{' '}
        Po wyczerpaniu limitu wszystko przechodzi na Google.
      </p>
      {usage && usage.limit > 0 && (
        <div className="skill">
          <div className="row between">
            <span className="small">Limit w tym miesiącu</span>
            <span className="small">
              {usage.used.toLocaleString('pl-PL')} / {usage.limit.toLocaleString('pl-PL')} kredytów
            </span>
          </div>
          <div className={'bar' + (usage.used / usage.limit > 0.85 ? ' warn' : '')}>
            <i style={{ width: `${Math.min(100, (usage.used / usage.limit) * 100)}%` }} />
          </div>
          {usage.resetAt ? <span className="small muted">Odnowienie: {new Date(usage.resetAt * 1000).toLocaleDateString('pl-PL')}</span> : null}
        </div>
      )}
      {err && <p className="small muted">{err}</p>}
      {!voices && !err && <p className="small muted">Ładuję głosy…</p>}
      {groups.length > 0 && (
        <>
          <div className="seg" role="radiogroup" aria-label="Rodzaj głosu">
            {groups.map(([title]) => (
              <button key={title} role="radio" aria-checked={title === cat} className={title === cat ? 'on' : ''} onClick={() => pickCat(title)}>
                {title === 'Damskie' ? 'Damski' : title === 'Męskie' ? 'Męski' : title}
              </button>
            ))}
          </div>
          <div className="voice-row">
            <label className="sr-only" htmlFor="eleven-voice">
              Głos
            </label>
            <select id="eleven-voice" value={catList.some((v) => v.id === current) ? current : ''} onChange={(e) => e.target.value && choose(e.target.value)}>
              {!catList.some((v) => v.id === current) && <option value="">— wybierz głos —</option>}
              {catList.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name}
                  {v.desc ? ` · ${v.desc}` : ''}
                </option>
              ))}
            </select>
            <button className="btn small" onClick={() => sample(catList.some((v) => v.id === current) ? current! : catList[0].id)} disabled={!!playing || !catList.length} aria-label="Posłuchaj głosu">
              {playing ? '…' : '▶ Próbka'}
            </button>
          </div>
        </>
      )}
      {deviceVoice && (
        <div className="warn-box small">
          W karcie „Wymowa i nauka” masz ustawiony <b>głos systemowy telefonu</b>, więc w lekcjach i rozmowach ElevenLabs nie gra.{' '}
          <button
            className="btn link"
            onClick={() =>
              updateProgress((p) => {
                p.settings = { ...p.settings, voice: 'cloud' };
              })
            }
          >
            Włącz naturalny głos
          </button>
        </div>
      )}
      {hint && <p className="small error">{hint}</p>}
      <p className="small muted">Głos: ElevenLabs (elevenlabs.io). Każda próbka i odpowiedź nagrywa się raz, potem odtwarza się z pamięci bez zużywania limitu.</p>
    </section>
  );
}
