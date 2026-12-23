import { useSyncExternalStore } from 'react';

export interface SrsCard {
  /** Fälligkeit (ms) */
  due: number;
  /** Intervall in Tagen */
  ivl: number;
  ease: number;
  reps: number;
  lapses: number;
  seen: number;
  correct: number;
  wrong: number;
  last: number;
  /** FSRS: Stabilität (Tage, bis die Abrufwahrscheinlichkeit auf 90 % fällt) */
  s?: number;
  /** FSRS: Schwierigkeit 1..10 */
  d?: number;
  /** letzte gewertete Wiederholung (ms); `last` zählt auch Üben außer der Reihe */
  rev?: number;
  /** Intervall beim letzten FSRS-Schritt; weicht es von `ivl` ab, hat eine ältere App-Version die Karte geändert */
  fi?: number;
  /** wann das Wort neu gelernt wurde (ms) */
  intro?: number;
  /** Vergleichstest: mit (1) oder ohne (0) Methode eingeführt */
  x?: { guess?: 0 | 1; say?: 0 | 1 };
  /** Vergleichstest: Ergebnis des 30-Tage-Checks (1 = sitzt) */
  chk?: 0 | 1;
  /** Nummer des Beispielsatzes, in dem das Wort zuletzt abgefragt wurde */
  snt?: number;
}

export interface Settings {
  voiceURI: string;
  rate: number;
  showPinyin: boolean;
  /** Lücken zwischen den Wörtern in chinesischen Sätzen (werden mit der Stufe kleiner) */
  wordGaps: boolean;
  writingExercises: boolean;
  /** Schreibübungen: bekannte Zeichen aus dem Kopf schreiben (sonst immer mit Vorlage) */
  writeFromMemory: boolean;
  /** Bausteine und Merkhilfe bei neuen Wörtern zeigen */
  charHints: boolean;
  listeningExercises: boolean;
  speakingExercises: boolean;
  sounds: boolean;
  autoplay: boolean;
  theme: 'system' | 'light' | 'dark';
  unlockAll: boolean;
  toneInput: 'marks' | 'free';
  /** Bei neuen Wörtern erst die Bedeutung aus den Bausteinen raten */
  guessFirst: boolean;
  /** Bei neuen Wörtern ans laute Nachsprechen erinnern */
  sayAloud: boolean;
  /** Wiederholplan: angestrebte Behaltensquote */
  retention: number;
  /** Vergleichstest: neue Wörter zufällig mit oder ohne Methode einführen */
  experiment: boolean;
  expSeed: string;
  /** Gedächtnis-Himmel (3D) auf der Startseite */
  homeSky: boolean;
  /** Auswahlaufgaben: Antippen prüft sofort, richtige Antworten gehen von selbst weiter */
  quickAnswer: boolean;
  /** Tägliche Wort-Erinnerung (Android) */
  reminder: boolean;
  reminderHour: number;
  /** Name, der beim Freund-Duell angezeigt wird */
  duelName: string;
  /** Name auf der Urkunde */
  certName: string;
  /** Lernzeit pro Tag in Minuten: daraus ergeben sich Wiederholungs-Deckel und Zahl neuer Wörter */
  minutesPerDay: number;
  /** Auf neue App-Versionen hinweisen (Android und Desktop) */
  updateCheck: boolean;
}

export interface LessonRecord {
  done: boolean;
  best: number; // 0..3 Sterne
  count: number;
  last: number;
}

export interface AppState {
  version: number;
  createdAt: number;
  settings: Settings;
  lessons: Record<string, LessonRecord>;
  srs: Record<string, SrsCard>;
  xp: number;
  /** XP je Tag */
  daily: Record<string, number>;
  /** gelernte Sekunden je Tag, für das Tagesziel in Minuten */
  dailySec?: Record<string, number>;
  streak: { current: number; best: number; lastDay: string };
  achievements: Record<string, number>;
  stats: { answers: number; correct: number; seconds: number; sessions: number };
  readDialogues: Record<string, number>;
  seenGrammar: Record<string, number>;
  readStories: Record<string, number>;
  favorites: Record<string, number>;
  mistakes: Record<string, MistakeEntry>;
  exams: Record<string, { best: number; last: number; date: number; passed: boolean; /** erstmals bestanden (für die Urkunde) */ passedAt?: number }>;
  /** bereits gezeigte Erklärkarten */
  seenTips: Record<string, number>;
  /** Namen/Glossarwörter, die schon auf einer „Neu im Satz“-Karte erklärt wurden */
  seenGloss?: Record<string, 1>;
  /** Schriftzeichen: wie oft schon gut aus dem Kopf geschrieben (0 = noch geführt üben) */
  written?: Record<string, number>;
  /** Zeichen, deren Bausteine schon bei einem neuen Wort gezeigt wurden */
  seenChars?: Record<string, 1>;
  /** Satzbau-Regeln: wie oft in Folge richtig angewendet (ab 3 erinnert die App nur noch auf Wunsch) */
  orderOk?: Record<string, number>;
  /** Hörübungen pausiert bis (ms) */
  listenPausedUntil: number;
  /** Erinnerung ans laute Sprechen pausiert bis (ms) */
  speakPausedUntil?: number;
  /** Text-Lupe: gespeicherte eigene Texte */
  lensTexts?: Record<string, { text: string; at: number }>;
  /** Freund-Duelle, nach Wortsatz */
  duels?: Record<string, import('./duel').DuelRecord>;
  /** Bewertungsverlauf: [Zeit, Wort, Note 0–3, Antwortzeit ms (−1 = unbekannt), Übungsart] */
  revlog?: RevEntry[];
  /** letzte Antwortzeiten richtiger Antworten je Übungsart (ms), für die stille Bewertung */
  rtSamples?: Record<string, number[]>;
  /** Sekunden pro neuem Wort in Lektionen (gleitender Mittelwert) */
  paceNew?: number;
  /** Verwechslungen: Wort → falsch gewähltes Wort → Anzahl */
  confusions?: Record<string, Record<string, number>>;
  /** eigene Eselsbrücken zu Wörtern */
  notes?: Record<string, string>;
  /** Datenmigrationen */
  migrations: Record<string, boolean>;
}

export type RevEntry = [number, string, number, number, string];

export interface MistakeEntry {
  tokens: string[];
  pinyin: string[];
  de: string;
  words: string[];
  n: number;
  last: number;
}

export const DEFAULT_SETTINGS: Settings = {
  voiceURI: '',
  rate: 0.85,
  showPinyin: true,
  wordGaps: true,
  writingExercises: true,
  writeFromMemory: false,
  charHints: true,
  listeningExercises: true,
  speakingExercises: true,
  sounds: true,
  autoplay: true,
  theme: 'system',
  unlockAll: false,
  toneInput: 'free',
  guessFirst: true,
  sayAloud: true,
  retention: 0.9,
  experiment: false,
  expSeed: '',
  homeSky: true,
  quickAnswer: true,
  duelName: '',
  certName: '',
  reminder: false,
  reminderHour: 18,
  minutesPerDay: 15,
  updateCheck: true,
};

const KEY = 'hanzi-weg-state-v1';

function fresh(): AppState {
  return {
    version: 1,
    createdAt: Date.now(),
    settings: { ...DEFAULT_SETTINGS },
    lessons: {},
    srs: {},
    xp: 0,
    daily: {},
    streak: { current: 0, best: 0, lastDay: '' },
    achievements: {},
    stats: { answers: 0, correct: 0, seconds: 0, sessions: 0 },
    readDialogues: {},
    seenGrammar: {},
    readStories: {},
    favorites: {},
    mistakes: {},
    exams: {},
    seenTips: {},
    listenPausedUntil: 0,
    migrations: { pinyinFix1: true, peekTimes1: true },
  };
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const base = fresh();
    const st: AppState = {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      streak: { ...base.streak, ...(parsed.streak || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
      migrations: { ...(parsed.migrations || {}) },
    };
    // Früher schaltete „Pinyin aus“ im Leser das Pinyin auch in allen Übungen ab → einmalig wieder einschalten
    if (!st.migrations.pinyinFix1) {
      st.settings = { ...st.settings, showPinyin: true };
      st.migrations = { ...st.migrations, pinyinFix1: true };
    }
    // Fragen zeigen kein Pinyin mehr und dauern länger: alte Vergleichszeiten würden zu oft „schwer“ ergeben
    if (!st.migrations.peekTimes1) {
      st.rtSamples = {};
      st.migrations = { ...st.migrations, peekTimes1: true };
    }
    return st;
  } catch {
    return fresh();
  }
}

let state: AppState = load();
const listeners = new Set<() => void>();
let saveTimer: number | undefined;

/** Sofort speichern, auch vor einem Neustart durch den Updater */
export function saveNow() {
  window.clearTimeout(saveTimer);
  saveTimer = undefined;
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {
    /* Speicher voll oder blockiert */
  }
}

/** Gebündelt speichern: Der ganze Stand wird jedes Mal neu geschrieben, also nicht nach jeder einzelnen Antwort */
function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(saveNow, 800);
}

export function getState() {
  return state;
}

export function setState(updater: (s: AppState) => AppState) {
  state = updater(state);
  persist();
  listeners.forEach((l) => l());
}

export function subscribe(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function useAppState<T>(selector: (s: AppState) => T): T {
  return useSyncExternalStore(subscribe, () => selector(state));
}

export function useSettings() {
  return useAppState((s) => s.settings);
}

export function updateSettings(patch: Partial<Settings>) {
  setState((s) => ({ ...s, settings: { ...s.settings, ...patch } }));
}

export function exportState(): string {
  return JSON.stringify(state, null, 1);
}

export function importState(json: string) {
  const parsed = JSON.parse(json) as AppState;
  if (!parsed || typeof parsed !== 'object' || !parsed.srs || !parsed.settings) throw new Error('Ungültige Sicherungsdatei');
  localStorage.setItem(KEY, JSON.stringify(parsed));
  state = load();
  listeners.forEach((l) => l());
}

export function resetState() {
  const settings = state.settings;
  state = { ...fresh(), settings };
  persist();
  listeners.forEach((l) => l());
}

// Sofort speichern, wenn die Seite verlassen wird
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', saveNow);
  // Android beendet Apps im Hintergrund oft ohne „pagehide“: beim Wegschalten sofort sichern
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && saveTimer !== undefined) saveNow();
  });
}

// ---------- Datum & Tagesziele ----------
export function dayKey(d = new Date()) {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function daysBetween(a: string, b: string) {
  const da = new Date(a + 'T12:00:00');
  const db = new Date(b + 'T12:00:00');
  return Math.round((db.getTime() - da.getTime()) / 86400000);
}

/** Streak prüfen (beim Start): wenn ein Tag verpasst wurde, Serie zurücksetzen */
export function checkStreak() {
  setState((s) => {
    const today = dayKey();
    if (!s.streak.lastDay) return s;
    const gap = daysBetween(s.streak.lastDay, today);
    if (gap <= 1) return s;
    return { ...s, streak: { ...s.streak, current: 0 } };
  });
}

export function addXp(amount: number, seconds: number, answers: number, correct: number) {
  setState((s) => {
    const today = dayKey();
    const daily = { ...s.daily, [today]: (s.daily[today] || 0) + amount };
    // Blieb die App zwischendurch offen liegen, zählt nicht die ganze Zeit
    const learned = Math.min(seconds, 60 + answers * 60);
    const dailySec = { ...s.dailySec, [today]: (s.dailySec?.[today] || 0) + learned };
    let streak = s.streak;
    if (s.streak.lastDay !== today) {
      const gap = s.streak.lastDay ? daysBetween(s.streak.lastDay, today) : 99;
      const current = gap === 1 ? s.streak.current + 1 : 1;
      streak = { ...s.streak, current, best: Math.max(s.streak.best, current), lastDay: today };
    }
    return {
      ...s,
      xp: s.xp + amount,
      daily,
      dailySec,
      streak,
      stats: {
        answers: s.stats.answers + answers,
        correct: s.stats.correct + correct,
        seconds: s.stats.seconds + seconds,
        sessions: s.stats.sessions + 1,
      },
    };
  });
}

export function markLesson(id: string, stars: number) {
  setState((s) => {
    const prev = s.lessons[id];
    return {
      ...s,
      lessons: {
        ...s.lessons,
        [id]: { done: true, best: Math.max(prev?.best || 0, stars), count: (prev?.count || 0) + 1, last: Date.now() },
      },
    };
  });
}

/** Station gespielt, aber nicht geschafft: zählt als Versuch, nicht als erledigt */
export function markTried(id: string) {
  setState((s) => (s.lessons[id] ? s : { ...s, lessons: { ...s.lessons, [id]: { done: false, best: 0, count: 1, last: Date.now() } } }));
}

// ---------- Merkliste ----------
export function toggleFavorite(id: string) {
  setState((s) => {
    const favorites = { ...s.favorites };
    if (favorites[id]) delete favorites[id];
    else favorites[id] = Date.now();
    return { ...s, favorites };
  });
}

// ---------- Fehlerheft ----------
export const mistakeKey = (tokens: string[]) => tokens.join('');

export function addMistake(s: { tokens: string[]; pinyin: string[]; de: string; words: string[] }) {
  setState((st) => {
    const key = mistakeKey(s.tokens);
    const prev = st.mistakes[key];
    return {
      ...st,
      mistakes: { ...st.mistakes, [key]: { tokens: s.tokens, pinyin: s.pinyin, de: s.de, words: s.words, n: (prev?.n || 0) + 1, last: Date.now() } },
    };
  });
}

export function resolveMistake(tokens: string[]) {
  setState((st) => {
    const key = mistakeKey(tokens);
    if (!st.mistakes[key]) return st;
    const mistakes = { ...st.mistakes };
    delete mistakes[key];
    return { ...st, mistakes };
  });
}

// ---------- Hörübungen pausieren ----------
export function listeningEnabled() {
  return state.settings.listeningExercises && Date.now() > (state.listenPausedUntil || 0);
}

export function pauseListening(minutes = 15) {
  setState((s) => ({ ...s, listenPausedUntil: Date.now() + minutes * 60000 }));
}

export function pauseSpeaking(minutes = 15) {
  setState((s) => ({ ...s, speakPausedUntil: Date.now() + minutes * 60000 }));
}

export function markTipSeen(id: string) {
  setState((s) => (s.seenTips?.[id] ? s : { ...s, seenTips: { ...s.seenTips, [id]: Date.now() } }));
}

export function markGlossSeen(tokens: string[]) {
  setState((s) => {
    const add = tokens.filter((t) => !s.seenGloss?.[t]);
    if (!add.length) return s;
    const seenGloss = { ...(s.seenGloss || {}) };
    add.forEach((t) => (seenGloss[t] = 1));
    return { ...s, seenGloss };
  });
}

export function markCharsSeen(chars: string[]) {
  setState((s) => {
    const add = chars.filter((c) => !s.seenChars?.[c]);
    if (!add.length) return s;
    const seenChars = { ...(s.seenChars || {}) };
    add.forEach((c) => (seenChars[c] = 1));
    return { ...s, seenChars };
  });
}

/** Satzbau-Regel richtig angewendet oder verletzt (dann erinnert die App wieder von selbst) */
export function noteOrderRule(rule: string, ok: boolean) {
  setState((s) => ({ ...s, orderOk: { ...s.orderOk, [rule]: ok ? (s.orderOk?.[rule] || 0) + 1 : 0 } }));
}

export function writtenLevel(ch: string) {
  return state.written?.[ch] ?? 0;
}

export function setWrittenLevel(ch: string, level: number) {
  setState((s) => ({ ...s, written: { ...(s.written || {}), [ch]: Math.max(0, level) } }));
}
