import { setState, DEFAULT_SETTINGS, type SrsCard } from '../src/lib/store';

/** Lernstand leeren, Einstellungen auf Standard */
export function clearState() {
  setState((s) => ({
    ...s,
    settings: { ...DEFAULT_SETTINGS },
    srs: {},
    revlog: [],
    rtSamples: {},
    confusions: {},
    lessons: {},
    paceNew: undefined,
  }));
}

export const DAY = 86400000;

/** Gelernte Karte, die seit `ageDays` fällig ist */
export function reviewCard(now: number, ivl: number, ageDays = 0, extra: Partial<SrsCard> = {}): SrsCard {
  const due = now - ageDays * DAY;
  return { due, ivl, ease: 2.5, reps: 3, lapses: 0, seen: 3, correct: 3, wrong: 0, last: due - ivl * DAY, ...extra };
}
