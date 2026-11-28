// Struktura materiału kursu. Jednostki autorskie są w course.ts,
// jednostki generowane przez AI mają ten sam kształt i trafiają do bazy.

/** Słowo lub zwrot: [włoski, polski, hiszpański odpowiednik, przykład IT, przykład PL] */
export type VocabRow = [it: string, pl: string, es: string, exIt?: string, exPl?: string];

/** Odmiana czasownika: 6 form w kolejności io, tu, lui/lei, noi, voi, loro */
export interface ConjEntry {
  v: string; // bezokolicznik
  pl: string;
  es: string; // hiszpański bezokolicznik (do podpowiedzi i wykrywania interferencji)
  tense: string; // np. "presente"
  forms: [string, string, string, string, string, string];
  esForms?: [string, string, string, string, string, string];
}

/** Most ES→IT: [hiszpański, włoski, polski, reguła] */
export type BridgeRow = [es: string, it: string, pl: string, rule: string];

/** Fałszywy przyjaciel: [włoski, polskie znaczenie, pułapka (znaczenie hiszpańskiego podobnego słowa), hiszpańskie słowo] */
export type FalseFriendRow = [it: string, pl: string, trapPl: string, esWord: string];

/** Ćwiczenie gramatyczne: [zdanie z luką ___, poprawna odpowiedź, opcje rozdzielone |, tłumaczenie PL, wyjaśnienie] */
export type GramRow = [sentence: string, answer: string, options: string, pl: string, why: string];

export interface Unit {
  id: string;
  week: number;
  level: 'A1' | 'A2' | 'B1' | 'B2';
  title: string; // tytuł po włosku
  sub: string; // opis po polsku
  /** Notatka gramatyczna — HTML w jednostkach autorskich, zwykły tekst w jednostkach AI */
  note: string;
  noteIsHtml?: boolean;
  items?: VocabRow[];
  conj?: ConjEntry[];
  bridge?: BridgeRow[];
  ff?: FalseFriendRow[];
  gram?: GramRow[];
  source?: 'course' | 'ai';
}

/** Temat z planu, który nie ma jeszcze materiału — AI generuje go na żądanie */
export interface RoadmapTopic {
  id: string;
  week: number;
  level: Unit['level'];
  title: string;
  sub: string;
  brief: string; // instrukcja dla generatora: gramatyka + słownictwo + sytuacje
}
