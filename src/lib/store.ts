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
}

export interface Settings {
  dailyGoal: number;
  voiceURI: string;
  rate: number;
  showPinyin: boolean;
  writingExercises: boolean;
  listeningExercises: boolean;
  speakingExercises: boolean;
  sounds: boolean;
  autoplay: boolean;
  theme: 'system' | 'light' | 'dark';
  unlockAll: boolean;
  toneInput: 'marks' | 'free';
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
  daily: Record<string, number>;
  streak: { current: number; best: number; lastDay: string; freezes: number };
  achievements: Record<string, number>;
  stats: { answers: number; correct: number; seconds: number; sessions: number };
  readDialogues: Record<string, number>;
  seenGrammar: Record<string, number>;
}

export const DEFAULT_SETTINGS: Settings = {
  dailyGoal: 30,
  voiceURI: '',
  rate: 0.85,
  showPinyin: true,
  writingExercises: true,
  listeningExercises: true,
  speakingExercises: true,
  sounds: true,
  autoplay: true,
  theme: 'system',
  unlockAll: false,
  toneInput: 'free',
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
    streak: { current: 0, best: 0, lastDay: '', freezes: 0 },
    achievements: {},
    stats: { answers: 0, correct: 0, seconds: 0, sessions: 0 },
    readDialogues: {},
    seenGrammar: {},
  };
}

function load(): AppState {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return fresh();
    const parsed = JSON.parse(raw) as Partial<AppState>;
    const base = fresh();
    return {
      ...base,
      ...parsed,
      settings: { ...base.settings, ...(parsed.settings || {}) },
      streak: { ...base.streak, ...(parsed.streak || {}) },
      stats: { ...base.stats, ...(parsed.stats || {}) },
    };
  } catch {
    return fresh();
  }
}

let state: AppState = load();
const listeners = new Set<() => void>();
let saveTimer: number | undefined;

function persist() {
  window.clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* Speicher voll oder blockiert */
    }
  }, 150);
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
  window.addEventListener('pagehide', () => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
    } catch {
      /* ignorieren */
    }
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
