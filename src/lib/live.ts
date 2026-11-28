import { supabase, SUPABASE_ANON, SUPABASE_URL } from './supabase';
import { getState, updateToday } from './store';
import { elevenUnavailable, markElevenDown, speakDevice } from './speech';
import type { Msg } from './ai';

async function authHeaders() {
  if (!supabase) throw new Error('Chmura nie jest skonfigurowana.');
  const { data } = await supabase.auth.getSession();
  if (!data.session) throw new Error('Zaloguj się, żeby rozmawiać z AI.');
  return { 'Content-Type': 'application/json', apikey: SUPABASE_ANON, Authorization: `Bearer ${data.session.access_token}` };
}

/** Odpowiedź AI strumieniem: onDelta dostaje kolejne kawałki tekstu. Zwraca cały tekst. */
export async function streamAsk(system: string, messages: Msg[], onDelta: (chunk: string) => void, signal?: AbortSignal) {
  const res = await fetch(`${SUPABASE_URL}/functions/v1/ai`, {
    method: 'POST',
    headers: await authHeaders(),
    body: JSON.stringify({ system, messages, tier: 'quick', maxTokens: 300, stream: true }),
    signal,
  });
  if (!res.ok || !res.body) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(err.error ?? `Błąd AI (${res.status})`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let full = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const chunk = dec.decode(value, { stream: true });
    full += chunk;
    onDelta(chunk);
  }
  updateToday((d) => {
    d.aiTurns++;
  });
  return full;
}

/** Jednorazowe nagranie zdania (bez zapisu w chmurze): ElevenLabs, potem Google; null = użyj głosu telefonu */
async function sentenceAudio(text: string): Promise<string | null> {
  const st = getState().progress.settings;
  if (st.voice !== 'cloud' || !supabase) return null;
  const headers = await authHeaders().catch(() => null);
  if (!headers) return null;
  const providers: ('eleven' | 'google')[] = elevenUnavailable() ? ['google'] : ['eleven', 'google'];
  for (const provider of providers) {
    try {
      const res = await fetch(`${SUPABASE_URL}/functions/v1/tts`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ text, provider, voice: provider === 'eleven' ? st.elevenVoice || undefined : undefined, kind: 'chat', direct: true }),
      });
      if (res.ok && (res.headers.get('content-type') ?? '').includes('audio')) return URL.createObjectURL(await res.blob());
      if (provider === 'eleven' && (res.status === 429 || res.status === 503)) markElevenDown();
    } catch {
      /* spróbuj następnego */
    }
  }
  return null;
}

/**
 * Kolejka mowy: każde zdanie zaczyna się generować od razu po dodaniu,
 * a odtwarzane są po kolei — dzięki temu AI mówi już po pierwszym zdaniu.
 */
export class SpeechQueue {
  private items: { text: string; audio: Promise<string | null> }[] = [];
  private playing = false;
  private stopped = false;
  private current: HTMLAudioElement | null = null;
  private idleResolvers: (() => void)[] = [];
  onStart?: () => void;
  private rate: number;
  constructor(rate = 0.95) {
    this.rate = rate;
  }

  add(text: string) {
    if (this.stopped || !text.trim()) return;
    this.items.push({ text, audio: sentenceAudio(text) });
    if (!this.playing) void this.loop();
  }

  private async loop() {
    this.playing = true;
    while (this.items.length && !this.stopped) {
      const it = this.items.shift()!;
      const url = await it.audio;
      if (this.stopped) {
        if (url) URL.revokeObjectURL(url);
        break;
      }
      this.onStart?.();
      if (url) {
        await new Promise<void>((resolve) => {
          const a = new Audio(url);
          this.current = a;
          a.playbackRate = Math.max(0.6, Math.min(1.3, this.rate / 0.95));
          a.onended = a.onerror = () => resolve();
          a.play().catch(() => resolve());
        });
        URL.revokeObjectURL(url);
        this.current = null;
      } else {
        await speakDevice(it.text, this.rate);
      }
    }
    this.playing = false;
    this.idleResolvers.splice(0).forEach((r) => r());
  }

  /** Czeka, aż wszystko zostanie wypowiedziane */
  idle(): Promise<void> {
    if (!this.playing && !this.items.length) return Promise.resolve();
    return new Promise((r) => this.idleResolvers.push(r));
  }

  stop() {
    this.stopped = true;
    this.items = [];
    this.current?.pause();
    this.current = null;
    if ('speechSynthesis' in window) speechSynthesis.cancel();
    this.playing = false;
    this.idleResolvers.splice(0).forEach((r) => r());
  }

  /** Po przerwaniu (np. uczeń zaczął mówić) kolejkę można używać dalej */
  reset() {
    this.stop();
    this.stopped = false;
  }
}
