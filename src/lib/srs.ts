import { createEmptyCard, fsrs, Rating, State, type Card as FsrsCard, type FSRS, type Grade as RatingGrade } from 'ts-fsrs';
import { getState, setState, type SrsCard } from './store';
import { WORDS } from '../data';

const DAY = 86400000;

export type Grade = 0 | 1 | 2 | 3; // 0 = nochmal, 1 = schwer, 2 = gut, 3 = leicht

/** Der Lerntag beginnt um 4 Uhr, damit spätes Lernen noch zum Vortag zählt */
const DAY_START = 4;

function dayStart(now: number, plusDays = 0): number {
  const d = new Date(now);
  if (d.getHours() < DAY_START) d.setDate(d.getDate() - 1);
  d.setDate(d.getDate() + plusDays);
  d.setHours(DAY_START, 0, 0, 0);
  return d.getTime();
}

/** Neues Wort: Die erste Wiederholung kommt am nächsten Morgen, also nach einmal Schlafen */
export function newCard(now = Date.now()): SrsCard {
  return { due: dayStart(now, 1), ivl: 0, ease: 2.5, reps: 0, lapses: 0, seen: 0, correct: 0, wrong: 0, last: now, intro: now };
}

const RATING: Record<Grade, RatingGrade> = { 0: Rating.Again, 1: Rating.Hard, 2: Rating.Good, 3: Rating.Easy };

let scheduler: { retention: number; f: FSRS } | null = null;
function getScheduler(): FSRS {
  const retention = Math.min(0.97, Math.max(0.7, getState().settings.retention || 0.9));
  if (scheduler?.retention !== retention)
    scheduler = { retention, f: fsrs({ request_retention: retention, maximum_interval: 365, enable_fuzz: true, learning_steps: [], relearning_steps: [] }) };
  return scheduler.f;
}

/** Gedächtniszustand einer Karte; Karten aus dem früheren SM-2-Plan werden umgerechnet */
function memoryOf(card: SrsCard, now: number): FsrsCard {
  const empty = createEmptyCard(new Date(now));
  if (!card.reps && !card.lapses) return empty;
  let { s, d, rev } = card;
  if (s === undefined || d === undefined || rev === undefined || card.fi !== card.ivl) {
    // SM-2 zielte auf rund 90 %: Das Intervall entspricht dann der Stabilität
    s = Math.max(0.5, card.ivl);
    d = Math.min(10, Math.max(1, 5 + (2.5 - card.ease) * 4));
    rev = card.ivl > 0 ? card.due - card.ivl * DAY : card.last;
  }
  rev = Math.min(rev, now);
  return {
    ...empty,
    stability: s,
    difficulty: d,
    reps: Math.max(1, card.reps + card.lapses),
    lapses: card.lapses,
    state: State.Review,
    last_review: new Date(rev),
  };
}

/** Nächste Wiederholung nach FSRS */
export function schedule(card: SrsCard, grade: Grade, now = Date.now()): SrsCard {
  const next = getScheduler().next(memoryOf(card, now), new Date(now), RATING[grade]).card;
  const c: SrsCard = { ...card, last: now, rev: now, seen: card.seen + 1, s: next.stability, d: next.difficulty };
  if (grade === 0) {
    c.lapses += 1;
    c.wrong += 1;
    c.reps = 0;
    c.ivl = 0;
    c.due = now + 10 * 60 * 1000; // 10 Minuten
  } else {
    c.correct += 1;
    c.reps += 1;
    c.ivl = Math.max(1, next.scheduled_days);
    c.due = now + c.ivl * DAY;
  }
  c.fi = c.ivl;
  return c;
}

/** Ergebnis einer Übung für ein Wort verbuchen */
export function recordAnswer(wordId: string, correct: boolean) {
  if (!WORDS[wordId]) return;
  setState((s) => {
    const cur = s.srs[wordId] || newCard();
    const now = Date.now();
    let next: SrsCard;
    if (!correct) next = schedule(cur, 0, now);
    else if (cur.due > now && cur.reps > 0) {
      // nicht fällig: nur Statistik, kein Intervallsprung
      next = { ...cur, seen: cur.seen + 1, correct: cur.correct + 1, last: now };
    } else next = schedule(cur, 2, now);
    return { ...s, srs: { ...s.srs, [wordId]: next } };
  });
}

/**
 * Vergessenes Wort in derselben Sitzung doch noch gewusst: erst am nächsten Morgen wieder abfragen
 * statt schon in 10 Minuten. Über mehrere Tage verteilt bringt es mehr.
 */
export function settleWord(wordId: string) {
  setState((s) => {
    const cur = s.srs[wordId];
    const morning = dayStart(Date.now(), 1);
    if (!cur || cur.reps > 0 || !cur.lapses || cur.due >= morning) return s;
    return { ...s, srs: { ...s.srs, [wordId]: { ...cur, due: morning } } };
  });
}

export function gradeCard(wordId: string, grade: Grade) {
  setState((s) => {
    const cur = s.srs[wordId] || newCard();
    return { ...s, srs: { ...s.srs, [wordId]: schedule(cur, grade) } };
  });
}

/** Wörter nach einer Lektion ins SRS aufnehmen */
export function introduceWords(ids: string[], arms: Record<string, SrsCard['x']> = {}) {
  setState((s) => {
    const srs = { ...s.srs };
    const now = Date.now();
    for (const id of ids) if (!srs[id]) srs[id] = arms[id] ? { ...newCard(now), x: arms[id] } : newCard(now);
    return { ...s, srs };
  });
}

/** Wörter als bekannt markieren (z. B. nach Einstufungstest) */
export function markKnown(ids: string[]) {
  setState((s) => {
    const srs = { ...s.srs };
    const now = Date.now();
    for (const id of ids)
      if (!srs[id]) srs[id] = { ...newCard(now), reps: 2, ivl: 6, due: now + DAY * (3 + Math.random() * 6), intro: undefined };
    return { ...s, srs };
  });
}

export function dueWords(now = Date.now()): string[] {
  const srs = getState().srs;
  return Object.keys(srs)
    .filter((id) => WORDS[id] && srs[id].due <= now)
    .sort((a, b) => srs[a].due - srs[b].due);
}

const isEvening = (now: number) => new Date(now).getHours() >= 17 || new Date(now).getHours() < DAY_START;

/** Lernabend: ab 17 Uhr sind neue Wörter besonders gut aufgehoben */
export const eveningNow = (now = Date.now()) => isEvening(now);

/** Am Vorabend gelernte Wörter, die am Morgen (4–12 Uhr) noch nicht aufgefrischt wurden */
export function morningWords(now = Date.now()): string[] {
  const h = new Date(now).getHours();
  if (h < DAY_START || h >= 12) return [];
  const srs = getState().srs;
  const from = dayStart(now, -1);
  const to = dayStart(now);
  return dueWords(now).filter((id) => {
    const c = srs[id];
    return c.reps === 0 && c.lapses === 0 && !!c.intro && c.intro >= from && c.intro < to && isEvening(c.intro);
  });
}

export function learnedWords(): string[] {
  return Object.keys(getState().srs).filter((id) => WORDS[id]);
}

/** Wörter mit schlechtester Trefferquote */
export function weakWords(limit = 20): string[] {
  const srs = getState().srs;
  return Object.keys(srs)
    .filter((id) => WORDS[id] && srs[id].seen > 0)
    .map((id) => ({ id, score: (srs[id].correct + 1) / (srs[id].seen + 2) - srs[id].lapses * 0.05 }))
    .sort((a, b) => a.score - b.score)
    .slice(0, limit)
    .map((x) => x.id);
}

/** Beherrschungsgrad 0..4 */
export function mastery(card?: SrsCard): number {
  if (!card) return 0;
  if (card.ivl >= 21) return 4;
  if (card.ivl >= 7) return 3;
  if (card.ivl >= 2) return 2;
  return 1;
}
