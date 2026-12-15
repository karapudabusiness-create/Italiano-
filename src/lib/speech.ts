import { useSyncExternalStore } from 'react';
// Wymowa (synteza mowy) i rozpoznawanie mowy z przeglądarki, po włosku.

let itVoice: SpeechSynthesisVoice | null = null;

function pickVoice() {
  if (!('speechSynthesis' in window)) return;
  const voices = speechSynthesis.getVoices();
  itVoice =
    voices.find((v) => v.lang === 'it-IT' && /google|alice|federica|elsa|enhanced|premium/i.test(v.name)) ??
    voices.find((v) => v.lang?.toLowerCase().startsWith('it')) ??
    null;
}
if ('speechSynthesis' in window) {
  pickVoice();
  speechSynthesis.onvoiceschanged = pickVoice;
}

export const ttsSupported = () => 'speechSynthesis' in window;

import { supabase } from './supabase';
import { getState } from './store';
import { NO_MIC, recordUtterance, recorderSupported, warmAudioContext } from './recorder';

// ---- naturalny głos z chmury (ElevenLabs przez funkcję tts, z cache) ----
const LS_TTS = 'italiano.tts.v1';
let urlCache: Record<string, string> = {};
try {
  urlCache = JSON.parse(localStorage.getItem(LS_TTS) ?? '{}');
} catch {
  urlCache = {};
}
/** ostatni błąd pobrania nagrania z serwera — pokazywany przy próbce głosu */
let lastTtsError: string | null = null;
export const getLastTtsError = () => lastTtsError;
/** limit ElevenLabs wyczerpany albo brak klucza — do końca sesji awaryjnie czyta głos telefonu */
let elevenDown = false;
let current: HTMLAudioElement | null = null;

/** Jedyny głos z chmury: ElevenLabs (Google usunięty, bo dwa różne głosy myliły) */
export type Provider = 'eleven';

/** Ile zwykle trwa przygotowanie nagrania na serwerze (średnia z ostatnich), do szacowania postępu */
const LS_MS = 'italiano.tts.ms';
let serverMs: Record<string, number> = { eleven: 2500 };
try {
  serverMs = { ...serverMs, ...JSON.parse(localStorage.getItem(LS_MS) ?? '{}') };
} catch {
  /* domyślne */
}
function noteServerMs(prov: Provider, ms: number) {
  serverMs[prov] = Math.round(serverMs[prov] * 0.7 + ms * 0.3);
  try {
    localStorage.setItem(LS_MS, JSON.stringify(serverMs));
  } catch {
    /* tryb prywatny */
  }
}
const urlKey = (text: string, _provider: Provider = 'eleven') => `eleven|${getState().progress.settings.elevenVoice ?? ''}|${text}`;

/** Pobiera plik nagrania z postępem (bajty), zwraca lokalny adres do odtworzenia */
let lastBlobUrl: string | null = null;
async function download(url: string, onFrac: (f: number) => void): Promise<string> {
  try {
    const res = await fetch(url);
    if (!res.ok || !res.body) return url;
    const total = Number(res.headers.get('content-length')) || 0;
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let got = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      chunks.push(value);
      got += value.length;
      // bez rozmiaru w nagłówku: krótkie nagranie ma zwykle kilkadziesiąt kB
      onFrac(total ? got / total : 1 - Math.exp(-got / 30_000));
    }
    if (lastBlobUrl) URL.revokeObjectURL(lastBlobUrl);
    const blob = new Blob(chunks as BlobPart[], { type: res.headers.get('content-type') ?? 'audio/mpeg' });
    lastBlobUrl = URL.createObjectURL(blob);
    envelope = null;
    void buildEnvelope(blob, lastBlobUrl);
    return lastBlobUrl;
  } catch {
    return url;
  }
}

async function cloudUrl(text: string, provider: Provider, kind: 'content' | 'chat'): Promise<string | null> {
  const voice = getState().progress.settings.elevenVoice ?? '';
  const cacheKey = urlKey(text, provider);
  if (urlCache[cacheKey]) return urlCache[cacheKey];
  if (!supabase || !getState().session) {
    lastTtsError = 'nie jesteś zalogowany';
    return null;
  }
  if (elevenDown) return null;
  const { data, error } = await supabase.functions.invoke<{ url?: string }>('tts', { body: { text, provider, voice: voice || undefined, kind } });
  if (error || !data?.url) {
    lastTtsError = error?.message ?? 'brak adresu nagrania';
    try {
      const ctx = (error as { context?: Response } | null)?.context;
      const body = ctx ? ((await ctx.clone().json()) as { error?: string }) : null;
      if (body?.error) lastTtsError = body.error;
    } catch {
      /* brak szczegółów */
    }
    elevenDown = true;
    return null;
  }
  lastTtsError = null;
  urlCache[cacheKey] = data.url;
  try {
    localStorage.setItem(LS_TTS, JSON.stringify(urlCache));
  } catch {
    /* pełna pamięć */
  }
  return data.url;
}

// ---- jeden wspólny odtwarzacz, odblokowany pierwszym stuknięciem ----
// iPhone (i część Androidów) pozwala odtwarzać dźwięk tylko w bezpośredniej reakcji na stuknięcie.
// Nagranie przychodzi z serwera z opóźnieniem, więc nowy odtwarzacz byłby zablokowany i aplikacja
// spadałaby na głos systemowy. Odtwarzacz odblokowany raz można potem używać bez ograniczeń.
const SILENT = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';
let player: HTMLAudioElement | null = null;
let unlocked = false;

function getPlayer() {
  if (!player) {
    player = new Audio();
    player.preload = 'auto';
    player.setAttribute('playsinline', '');
  }
  return player;
}

let unlocking = false;
let deviceWarmed = false;
function unlock() {
  warmAudioContext(); // wykrywanie końca wypowiedzi przy nagrywaniu też potrzebuje stuknięcia na iPhonie
  if (unlocked || unlocking) return;
  unlocking = true;
  const p = getPlayer();
  p.src = SILENT;
  p.play()
    .then(() => {
      unlocked = true;
      p.pause();
    })
    .catch(() => {
      /* spróbujemy przy następnym stuknięciu */
    })
    .finally(() => {
      unlocking = false;
    });
  // głos systemowy na iOS też wymaga pierwszego wywołania w reakcji na gest — wystarczy raz
  if (!deviceWarmed && 'speechSynthesis' in window) {
    deviceWarmed = true;
    const u = new SpeechSynthesisUtterance(' ');
    u.volume = 0;
    speechSynthesis.speak(u);
  }
}

if (typeof window !== 'undefined') {
  // tylko stuknięcia: odblokowanie przy każdym naciśnięciu klawisza spowalniało pisanie na iPhonie
  const onGesture = () => {
    unlock();
    if (unlocked) {
      window.removeEventListener('pointerdown', onGesture, true);
      window.removeEventListener('touchend', onGesture, true);
    }
  };
  window.addEventListener('pointerdown', onGesture, true);
  window.addEventListener('touchend', onGesture, true);
}

/** Zwalnia odtwarzacz, żeby mikrofon dostał dźwięk (iPhone po odtwarzaniu potrafi „nie słyszeć”) */
export function releaseAudio() {
  if (!player) return;
  // tylko pauza: zmiana źródła mogłaby na iPhonie znów zablokować odtwarzacz odblokowany stuknięciem
  player.pause();
}

/** Odtwarza plik dźwiękowy wspólnym odtwarzaczem; false = nie udało się (wtedy używamy innego głosu) */
export function playUrl(url: string, rate: number, onStart?: () => void) {
  return new Promise<boolean>((resolve) => {
    const a = getPlayer();
    current = a;
    a.onplaying = () => onStart?.();
    let done = false;
    const finish = (ok: boolean) => {
      if (done) return;
      done = true;
      a.onended = a.onerror = a.onplaying = null;
      resolve(ok);
    };
    a.onended = () => finish(true);
    a.onerror = () => finish(false);
    a.src = url;
    a.playbackRate = Math.max(0.6, Math.min(1.3, rate / 0.95));
    a.play().catch(() => finish(false));
  });
}

/**
 * Odtwarza tekst po włosku głosem ElevenLabs (słówka, zdania, dialogi i rozmowy).
 * Gdy ElevenLabs nie działa albo limit się skończył — awaryjnie głos systemowy telefonu.
 */
export async function speak(text: string, rate = 0.95, opts: { provider?: Provider; force?: boolean } = {}): Promise<Provider | 'device' | 'stale'> {
  stopSpeaking();
  // każde nowe odtworzenie (albo przejście dalej) unieważnia poprzednie, które jeszcze czeka na nagranie z serwera
  const my = speakSeq;
  const stale = () => my !== speakSeq;
  setStatus(text, 'loading');
  const started = () => !stale() && setStatus(text, 'playing');
  const res = await speakInner(text, rate, opts, stale, started);
  if (!stale()) setStatus('', 'idle');
  return res;
}

async function speakInner(
  text: string,
  rate: number,
  opts: { provider?: Provider; force?: boolean },
  stale: () => boolean,
  started: () => void,
): Promise<Provider | 'device' | 'stale'> {
  // force: próbka głosu w Ustawieniach gra głosem z chmury niezależnie od ustawienia „Głos”
  if (opts.force || getState().progress.settings.voice === 'cloud') {
    const chat = opts.provider === 'eleven';
    const order: Provider[] = ['eleven'];
    for (const prov of order) {
      // próbka zawsze próbuje ElevenLabs od nowa, nawet jeśli wcześniej w tej sesji się nie udało
      if (opts.force && prov === 'eleven') elevenDown = false;
      // postęp obwódki: przygotowanie na serwerze (szacowane ze średniego czasu), potem pobieranie pliku (bajty)
      const cached = !!urlCache[urlKey(text, prov)];
      const share = cached ? 0.1 : 0.75;
      const t0 = performance.now();
      const tick = window.setInterval(() => {
        const t = performance.now() - t0;
        if (!stale()) setProgress(text, share * 0.95 * (1 - Math.exp(-t / serverMs[prov])));
      }, 60);
      const url = await cloudUrl(text, prov, chat ? 'chat' : 'content')
        .catch((e) => {
          lastTtsError = String(e);
          return null;
        })
        .finally(() => clearInterval(tick));
      if (stale()) return 'stale';
      if (!url) continue;
      if (!cached) noteServerMs(prov, performance.now() - t0);
      setProgress(text, share);
      const local = await download(url, (f) => !stale() && setProgress(text, share + (0.97 - share) * f));
      if (stale()) return 'stale';
      if (await playUrl(local, rate, started)) return prov;
      if (stale()) return 'stale';
    }
  }
  if (stale()) return 'stale';
  started();
  await speakDevice(text, rate);
  return 'device';
}

export function markElevenDown() {
  elevenDown = true;
}

export function elevenUnavailable() {
  return elevenDown;
}

export function isCloudVoiceAvailable() {
  return !!supabase && !!getState().session && !elevenDown;
}

export function speakDevice(text: string, rate = 0.95): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsSupported()) return resolve();
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT';
    if (itVoice) u.voice = itVoice;
    u.rate = rate;
    u.onend = finish;
    u.onerror = finish;
    u.onboundary = () => {
      lastBoundary = performance.now();
    };
    // zabezpieczenie: niektóre przeglądarki nie zgłaszają końca mowy — nie blokujemy kolejki
    setTimeout(finish, 1500 + text.length * 110 / rate);
    speechSynthesis.speak(u);
  });
}

/** Co teraz robi głos: ładuje nagranie albo mówi — do obwódki przy przycisku głośnika */
export type SpeechPhase = 'idle' | 'loading' | 'playing';
let status: { text: string; phase: SpeechPhase; progress: number } = { text: '', phase: 'idle', progress: 0 };
const statusListeners = new Set<() => void>();
function setStatus(text: string, phase: SpeechPhase, progress = phase === 'playing' ? 1 : 0) {
  if (status.text === text && status.phase === phase && status.progress === progress) return;
  status = { text, phase, progress };
  statusListeners.forEach((l) => l());
}
function setProgress(text: string, progress: number) {
  if (status.text !== text || status.phase !== 'loading') return;
  setStatus(text, 'loading', Math.max(status.progress, Math.min(0.98, progress)));
}
/** Postęp ładowania nagrania dla danego tekstu, 0–1 */
export function useSpeechProgress(text: string): number {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => (status.text === text ? status.progress : 0),
  );
}
/** Stan głosu dla danego tekstu (inne teksty widzą „idle”) */
export function useSpeechPhase(text: string): SpeechPhase {
  return useSyncExternalStore(
    (l) => {
      statusListeners.add(l);
      return () => statusListeners.delete(l);
    },
    () => (status.text === text ? status.phase : 'idle'),
  );
}

/** licznik odtworzeń: zmienia się przy każdym zatrzymaniu, więc spóźnione nagranie wie, że ma już nie grać */
let speakSeq = 0;

export function stopSpeaking() {
  speakSeq++;
  setStatus('', 'idle');
  if (current) {
    current.pause();
    current.onended?.(new Event('ended'));
    current = null;
  }
  if (ttsSupported()) speechSynthesis.cancel();
}

type Rec = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  stop(): void;
  abort(): void;
  onstart: (() => void) | null;
  onaudiostart: (() => void) | null;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

const RecCtor = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec })
  .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;

export const sttSupported = () => recorderSupported() || !!RecCtor;

/**
 * Nasłuch po włosku; zwraca funkcję stop (abort=true porzuca nagranie bez wyniku).
 * onText dostaje cały dotychczasowy transkrypt, onEnd wywoływane jest dokładnie raz.
 * onStart: mikrofon naprawdę zaczął słuchać (pozwala wykryć nieudany start).
 */
export function listen(
  onText: (t: string, final: boolean) => void,
  onEnd: (err?: string) => void,
  opts: { onStart?: () => void; onTranscribing?: () => void; silenceMs?: number } = {},
): (abort?: boolean) => void {
  // zalogowany: własne nagranie + rozpoznawanie na serwerze (niezawodne na iPhonie także po odtworzeniu głosu)
  if (recorderSupported()) {
    stopSpeaking();
    releaseAudio();
    warmAudioContext();
    let inner: (abort?: boolean) => void = () => {};
    inner = recordUtterance(onText, (err) => {
      if (err === NO_MIC) {
        // brak mikrofonu do nagrywania: rozpoznawanie z przeglądarki, jeśli jest
        if (RecCtor) inner = browserListen(onText, onEnd, opts);
        else onEnd('Nie udało się włączyć mikrofonu.');
        return;
      }
      onEnd(err);
    }, opts);
    return (abort = false) => inner(abort);
  }
  return browserListen(onText, onEnd, opts);
}

/** Wbudowane rozpoznawanie mowy przeglądarki (zapas: bez logowania albo bez nagrywania) */
function browserListen(onText: (t: string, final: boolean) => void, onEnd: (err?: string) => void, opts: { onStart?: () => void } = {}) {
  if (!RecCtor) {
    onEnd('Ta przeglądarka nie obsługuje rozpoznawania mowy.');
    return () => {};
  }
  stopSpeaking();
  releaseAudio();
  const r = new RecCtor();
  r.lang = 'it-IT';
  r.interimResults = true;
  r.maxAlternatives = 1;
  r.continuous = false;
  let ended = false;
  const end = (err?: string) => {
    if (ended) return;
    ended = true;
    r.onresult = r.onerror = r.onend = null;
    r.onstart = r.onaudiostart = null;
    onEnd(err);
  };
  let startedFlag = false;
  const started = () => {
    if (startedFlag || ended) return;
    startedFlag = true;
    opts.onStart?.();
  };
  r.onstart = started;
  r.onaudiostart = started;
  r.onresult = (e) => {
    started();
    let txt = '';
    let fin = false;
    for (let i = 0; i < e.results.length; i++) {
      txt += e.results[i][0].transcript;
      fin = e.results[i].isFinal;
    }
    onText(txt.trim(), fin);
  };
  r.onerror = (e) => end(e.error === 'not-allowed' ? 'Brak zgody na mikrofon.' : e.error === 'no-speech' || e.error === 'aborted' ? undefined : e.error);
  r.onend = () => end();
  try {
    r.start();
  } catch {
    end('Mikrofon jest zajęty. Stuknij jeszcze raz.');
  }
  return (abort = false) => {
    if (ended) return;
    try {
      if (abort) {
        r.abort();
        end();
      } else r.stop();
    } catch {
      end();
    }
  };
}

/**
 * Pobiera z wyprzedzeniem nagrania do kolejnych ćwiczeń (adres + sam plik do pamięci podręcznej),
 * żeby głos startował od razu po przejściu dalej. Po kolei, bez blokowania tego, co gra teraz.
 */
const prefetched = new Set<string>();
let prefetchChain: Promise<void> = Promise.resolve();
export function prefetchSpeech(texts: string[]) {
  const { settings } = getState().progress;
  if (settings.voice !== 'cloud' || !supabase || !getState().session) return;
  if (elevenDown) return;
  const prov: Provider = 'eleven';
  for (const text of texts) {
    const key = prov + '|' + text;
    if (!text?.trim() || prefetched.has(key)) continue;
    prefetched.add(key);
    prefetchChain = prefetchChain.then(async () => {
      const url = await cloudUrl(text, prov, 'content').catch(() => null);
      if (url) await fetch(url).catch(() => undefined);
    });
  }
}

// ---- poziom głośności mowy (do pulsowania ikony głośnika w rytm wymowy) ----
const ENV_FPS = 40;
/** obwiednia głośności bieżącego nagrania: poziom 0–1 co 1/40 s, liczona z pliku bez zmiany toru dźwięku */
let envelope: { url: string; levels: Float32Array } | null = null;
async function buildEnvelope(blob: Blob, url: string) {
  try {
    const Ctx = window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
    if (!Ctx) return;
    const buf = await new Ctx(1, 1, 44_100).decodeAudioData(await blob.arrayBuffer());
    const data = buf.getChannelData(0);
    const step = Math.max(1, Math.floor(buf.sampleRate / ENV_FPS));
    const levels = new Float32Array(Math.ceil(data.length / step));
    for (let f = 0; f < levels.length; f++) {
      let sum = 0;
      const end = Math.min(data.length, (f + 1) * step);
      for (let i = f * step; i < end; i++) sum += data[i] * data[i];
      levels[f] = Math.sqrt(sum / Math.max(1, end - f * step));
    }
    // normalizacja do głośnych fragmentów (95. percentyl), żeby ciche nagrania też wyraźnie pulsowały
    const top = [...levels].sort((a, b) => a - b)[Math.floor(levels.length * 0.95)] || 1;
    for (let f = 0; f < levels.length; f++) levels[f] = Math.min(1, levels[f] / top);
    if (url === lastBlobUrl) envelope = { url, levels };
  } catch {
    /* bez obwiedni ikona pulsuje równym rytmem */
  }
}

/** ostatnie słowo wypowiedziane przez głos systemowy (zdarzenie boundary) */
let lastBoundary = 0;

/** Bieżący poziom mowy 0–1 dla danego tekstu (0, gdy ten tekst nie jest odtwarzany) */
export function getSpeechLevel(text: string): number {
  if (status.text !== text || status.phase !== 'playing') return 0;
  const a = current;
  if (a && !a.paused) {
    if (envelope && envelope.url === a.src) return envelope.levels[Math.floor(a.currentTime * ENV_FPS)] ?? 0;
    return 0.45 + 0.35 * Math.sin(performance.now() / 110); // obwiednia jeszcze się liczy
  }
  // głos systemowy: impuls na każde słowo, a bez zdarzeń słów równy rytm sylab
  const since = performance.now() - lastBoundary;
  return since < 600 ? Math.exp(-since / 140) : 0.45 + 0.35 * Math.sin(performance.now() / 110);
}
