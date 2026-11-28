import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { updateProgress, useApp } from '../lib/store';
import { speak } from '../lib/speech';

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
  const [voices, setVoices] = useState<Voice[] | null>(null);
  const [usage, setUsage] = useState<{ used: number; limit: number; resetAt?: number } | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);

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

  const choose = (id: string) =>
    updateProgress((p) => {
      p.settings = { ...p.settings, elevenVoice: id };
    });

  const sample = async (id: string) => {
    choose(id);
    setPlaying(id);
    // wybrany głos zapisuje się od razu, więc próbka idzie już nim (i trafia do cache — kolejne odsłuchania nie zużywają limitu)
    await new Promise((r) => setTimeout(r, 50));
    await speak(SAMPLE, rate, { provider: 'eleven' });
    setPlaying(null);
  };

  if (!session) return null;

  const groups: [string, Voice[]][] = voices
    ? [
        ['Damskie', voices.filter(isFemale)],
        ['Męskie', voices.filter(isMale)],
        ['Inne', voices.filter((v) => !isFemale(v) && !isMale(v))],
      ].filter(([, l]) => (l as Voice[]).length > 0) as [string, Voice[]][]
    : [];
  const current = selected ?? voices?.[0]?.id;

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
      {voices && voices.length > 0 && (
        <div className="voice-row">
          <label className="sr-only" htmlFor="eleven-voice">
            Głos
          </label>
          <select id="eleven-voice" value={current} onChange={(e) => choose(e.target.value)}>
            {groups.map(([title, list]) => (
              <optgroup key={title} label={title}>
                {list.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.name}
                    {v.desc ? ` · ${v.desc}` : ''}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <button className="btn small" onClick={() => current && sample(current)} disabled={!!playing || !current} aria-label="Posłuchaj wybranego głosu">
            {playing ? '…' : '▶ Próbka'}
          </button>
        </div>
      )}
      <p className="small muted">Głos: ElevenLabs (elevenlabs.io). Każda próbka i odpowiedź nagrywa się raz, potem odtwarza się z pamięci bez zużywania limitu.</p>
    </section>
  );
}
