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

export function speak(text: string, rate = 0.95): Promise<void> {
  return new Promise((resolve) => {
    if (!ttsSupported()) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'it-IT';
    if (itVoice) u.voice = itVoice;
    u.rate = rate;
    u.onend = () => resolve();
    u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}

export function stopSpeaking() {
  if (ttsSupported()) speechSynthesis.cancel();
}

type Rec = {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  start(): void;
  stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error: string }) => void) | null;
};

const RecCtor = (window as unknown as { SpeechRecognition?: new () => Rec; webkitSpeechRecognition?: new () => Rec })
  .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Rec }).webkitSpeechRecognition;

export const sttSupported = () => !!RecCtor;

/** Nasłuch po włosku; zwraca funkcję stop. onText dostaje cały dotychczasowy transkrypt. */
export function listen(onText: (t: string, final: boolean) => void, onEnd: (err?: string) => void) {
  if (!RecCtor) {
    onEnd('Ta przeglądarka nie obsługuje rozpoznawania mowy.');
    return () => {};
  }
  const r = new RecCtor();
  r.lang = 'it-IT';
  r.interimResults = true;
  r.maxAlternatives = 1;
  r.continuous = false;
  r.onresult = (e) => {
    let txt = '';
    let fin = false;
    for (let i = 0; i < e.results.length; i++) {
      txt += e.results[i][0].transcript;
      fin = e.results[i].isFinal;
    }
    onText(txt.trim(), fin);
  };
  r.onerror = (e) => onEnd(e.error === 'not-allowed' ? 'Brak zgody na mikrofon.' : e.error);
  r.onend = () => onEnd();
  r.start();
  return () => r.stop();
}
