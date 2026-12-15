// Nagrywanie wypowiedzi i zamiana na tekst na serwerze (ElevenLabs Scribe przez funkcję stt).
// Zastępuje wbudowane rozpoznawanie mowy, które na iPhonie zawiesza się po odtworzeniu dźwięku
// (działało tylko przy pierwszej wypowiedzi w rozmowie).
import { supabase, SUPABASE_ANON, SUPABASE_URL } from './supabase';
import { getState } from './store';

/** Jeden kontekst audio do wykrywania ciszy, uruchomiony stuknięciem (iPhone wymaga gestu) */
let ctx: AudioContext | null = null;
export function warmAudioContext() {
  try {
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    if (!ctx) ctx = new Ctx();
    if (ctx.state === 'suspended') void ctx.resume();
  } catch {
    ctx = null;
  }
}

/** brak mikrofonu do nagrywania (nie odmowa zgody) — wtedy można spróbować rozpoznawania z przeglądarki */
export const NO_MIC = '__no_mic__';

export function recorderSupported() {
  return (
    typeof window !== 'undefined' &&
    !!navigator.mediaDevices?.getUserMedia &&
    typeof window.MediaRecorder !== 'undefined' &&
    !!supabase &&
    !!getState().session
  );
}

function pickType() {
  for (const t of ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus']) {
    try {
      if (MediaRecorder.isTypeSupported(t)) return t;
    } catch {
      /* stare przeglądarki */
    }
  }
  return '';
}

async function transcribe(blob: Blob): Promise<string> {
  const { data } = await supabase!.auth.getSession();
  if (!data.session) throw new Error('Zaloguj się, żeby mówić do aplikacji.');
  const res = await fetch(`${SUPABASE_URL}/functions/v1/stt`, {
    method: 'POST',
    headers: { apikey: SUPABASE_ANON, Authorization: `Bearer ${data.session.access_token}`, 'Content-Type': blob.type || 'audio/mp4', 'x-lang': 'it' },
    body: blob,
  });
  const d = (await res.json().catch(() => ({}))) as { text?: string; error?: string };
  if (!res.ok) throw new Error(d.error ?? `Błąd rozpoznawania mowy (${res.status})`);
  return (d.text ?? '').trim();
}

export interface RecordOpts {
  /** mikrofon naprawdę nagrywa */
  onStart?: () => void;
  /** nagranie skończone, trwa zamiana na tekst */
  onTranscribing?: () => void;
  /** poziom głośności 0–1 (do animacji) */
  onLevel?: (l: number) => void;
  /** ile ciszy po mowie kończy wypowiedź (ms); domyślnie 1300 */
  silenceMs?: number;
}

/**
 * Nagrywa jedną wypowiedź. Kończy sama po ok. 1,3 s ciszy po mowie (albo po stop()),
 * bez mowy przez 8 s kończy się bez wyniku. onText dostaje gotowy tekst, onEnd jest wołane dokładnie raz.
 * Zwraca stop(abort): abort=true porzuca nagranie bez wysyłania.
 */
export function recordUtterance(onText: (t: string, final: boolean) => void, onEnd: (err?: string) => void, opts: RecordOpts = {}) {
  let ended = false;
  let stopped = false;
  let aborted = false;
  let stream: MediaStream | null = null;
  let rec: MediaRecorder | null = null;
  let raf = 0;
  let maxTimer = 0;
  const chunks: Blob[] = [];
  let spoke = false;

  const cleanup = () => {
    cancelAnimationFrame(raf);
    window.clearTimeout(maxTimer);
    // mikrofon wyłączamy od razu: na iPhonie włączony mikrofon ścisza i przekierowuje odtwarzanie głosu
    stream?.getTracks().forEach((t) => t.stop());
    stream = null;
  };
  const end = (err?: string) => {
    if (ended) return;
    ended = true;
    cleanup();
    onEnd(err);
  };
  /** auto: koniec wykryty przez ciszę; ręczny stop (stuknięcie) zawsze wysyła to, co nagrane */
  const finish = (abort = false, auto = false) => {
    if (ended || stopped) return;
    if (!abort && !auto && rec) spoke = true;
    stopped = true;
    aborted = abort;
    if (rec && rec.state !== 'inactive') {
      try {
        rec.stop();
      } catch {
        end();
      }
    } else end();
  };
  const stop = (abort = false) => finish(abort);

  void (async () => {
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
    } catch (e) {
      const name = (e as { name?: string }).name;
      return end(name === 'NotAllowedError' ? 'Brak zgody na mikrofon. Włącz ją w ustawieniach przeglądarki.' : NO_MIC);
    }
    if (stopped) return end();
    const type = pickType();
    try {
      rec = type ? new MediaRecorder(stream, { mimeType: type }) : new MediaRecorder(stream);
    } catch {
      return end('Nagrywanie nie działa w tej przeglądarce.');
    }
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = async () => {
      cleanup();
      if (aborted || !spoke) return end();
      const blob = new Blob(chunks, { type: rec?.mimeType || type || 'audio/mp4' });
      opts.onTranscribing?.();
      try {
        const text = await transcribe(blob);
        if (text) onText(text, true);
        end();
      } catch (err) {
        end(err instanceof Error ? err.message : 'Błąd rozpoznawania mowy.');
      }
    };
    rec.start(250);
    opts.onStart?.();

    // wykrywanie mowy i ciszy; bez działającego kontekstu audio uczeń kończy stuknięciem
    const startedAt = performance.now();
    warmAudioContext();
    const c = ctx;
    if (!c || c.state !== 'running') {
      spoke = true; // nie wiemy, czy mówił — wyślemy nagranie
      maxTimer = window.setTimeout(() => finish(false, true), 25_000);
      return;
    }
    const src = c.createMediaStreamSource(stream);
    const an = c.createAnalyser();
    an.fftSize = 1024;
    src.connect(an);
    const buf = new Float32Array(an.fftSize);
    let floor = 0.01;
    let lastVoice = 0;
    let voiced = 0;
    const loop = () => {
      if (ended || stopped) return src.disconnect();
      an.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i] * buf[i];
      const rms = Math.sqrt(sum / buf.length);
      const t = performance.now() - startedAt;
      if (t < 300) floor = Math.max(floor, rms); // tło przez pierwsze 0,3 s
      const thr = Math.max(0.015, floor * 2.5);
      opts.onLevel?.(Math.min(1, rms / (thr * 3)));
      if (rms > thr) {
        voiced++;
        if (voiced >= 3) {
          spoke = true;
          lastVoice = t;
        }
      } else voiced = 0;
      if (spoke && t - lastVoice > (opts.silenceMs ?? 1300)) return finish(false, true);
      if (!spoke && t > 8000) return finish(false, true); // nic nie powiedział
      if (t > 25_000) return finish(false, true);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
  })();

  return stop;
}
