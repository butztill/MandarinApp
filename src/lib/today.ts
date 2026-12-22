import { WORDS } from '../data';
import { getState, type AppState } from './store';
import { dayStart, dueWords, morningWords, retrievability } from './srs';

/**
 * Wiederholungen pro Tag, die ein täglich neu gelerntes Wort nach etwa einem halben Jahr verursacht.
 * Ergebnis einer Simulation mit dem Wiederholplan der App (FSRS, 90 % Behalten): 20 neue Wörter am Tag
 * ergeben nach 6 Monaten rund 112 Wiederholungen am Tag, 100 neue rund 544.
 */
export const REVIEWS_PER_DAILY_WORD = 5.5;
/** Wiederholungen, die ein neues Wort im ersten Monat ungefähr braucht (Tag 2, 11, 46 … plus Fehler) */
export const REVIEWS_PER_WORD_MONTH = 3.5;

const DEFAULT_SEC_REVIEW = 9;
const DEFAULT_SEC_NEW = 45;
/** Wiederholungen pro Runde im Heute-Ablauf */
export const ROUND_SIZE = 20;

function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

/** Sekunden pro Wiederholung: eigene Antwortzeit plus ein paar Sekunden für die Rückmeldung */
export function secPerReview(s: AppState = getState()): number {
  const ms = (s.revlog || []).slice(-300).map((e) => e[3]).filter((x) => x > 0 && x < 60000);
  if (ms.length < 20) return DEFAULT_SEC_REVIEW;
  return Math.min(30, Math.max(4, median(ms) / 1000 + 3));
}

/** Sekunden pro neuem Wort in einer Lektion */
export function secPerNew(s: AppState = getState()): number {
  return Math.min(180, Math.max(20, s.paceNew || DEFAULT_SEC_NEW));
}

export function reviewsDoneToday(s: AppState = getState(), now = Date.now()): number {
  const from = dayStart(now);
  let n = 0;
  const log = s.revlog || [];
  for (let i = log.length - 1; i >= 0 && log[i][0] >= from; i--) n++;
  return n;
}

export function wordsIntroducedToday(s: AppState = getState(), now = Date.now()): number {
  const from = dayStart(now);
  return Object.values(s.srs).filter((c) => c.intro && c.intro >= from).length;
}

/** Ist das eine Wort im anderen enthalten (你 / 你们)? Dann verrät das eine das andere. */
export function siblings(a: string, b: string) {
  return a !== b && (a.includes(b) || b.includes(a));
}

export interface TodayPlan {
  /** Wiederholungen, die heute noch anstehen (gedeckelt, ohne Geschwister) */
  reviews: string[];
  /** alle fälligen Wörter */
  due: number;
  /** wegen des Tagesdeckels auf später verschoben */
  deferred: number;
  /** wegen eines Geschwisterworts auf morgen verschoben */
  siblingsHeld: number;
  /** neue Wörter, die heute noch ins Zeitbudget passen */
  newAllowed: number;
  newToday: number;
  /** Minuten, die heute noch anstehen (Wiederholungen + neue Wörter) */
  minutesLeft: number;
  secReview: number;
  secNew: number;
}

/**
 * Plan für heute aus dem Zeitbudget:
 * - Wiederholungen werden gedeckelt. Bei Rückstand zuerst die, die man am ehesten noch weiß (absteigende
 *   Abrufwahrscheinlichkeit, wie es die FSRS-Autoren für Rückstände empfehlen); der Rest bleibt fällig.
 * - Wörter, die ein heute schon abgefragtes oder ausgewähltes Wort enthalten (oder darin stecken), warten bis morgen.
 * - Neue Wörter: so viele, dass das Budget auch in einem halben Jahr noch reicht, und nur, was heute noch passt.
 */
export function todayPlan(now = Date.now(), s: AppState = getState()): TodayPlan {
  const budget = Math.max(5, s.settings.minutesPerDay || 15) * 60;
  const secReview = secPerReview(s);
  const secNew = secPerNew(s);
  const done = reviewsDoneToday(s, now);
  const cap = Math.max(30, Math.round(budget / secReview));
  const remainingCap = Math.max(0, cap - done);

  const due = dueWords(now);
  const morning = new Set(morningWords(now));
  const today = dayStart(now);
  const reviewedToday = Object.keys(s.srs).filter((id) => WORDS[id] && (s.srs[id].rev || 0) >= today);
  const r = new Map(due.map((id) => [id, retrievability(s.srs[id], now)]));
  const ordered = [...due].sort((a, b) => Number(morning.has(b)) - Number(morning.has(a)) || r.get(b)! - r.get(a)!);
  const picked: string[] = [];
  let siblingsHeld = 0;
  for (const id of ordered) {
    if (picked.length >= remainingCap) break;
    // Ein Wort, das gerade falsch war (fällig in Minuten), darf trotzdem wiederkommen
    const relearning = s.srs[id].reps === 0 && s.srs[id].lapses > 0 && (s.srs[id].rev || 0) >= today;
    if (!relearning && (picked.some((p) => siblings(p, id)) || reviewedToday.some((p) => p !== id && siblings(p, id)))) {
      siblingsHeld++;
      continue;
    }
    picked.push(id);
  }
  const deferred = Math.max(0, due.length - picked.length - siblingsHeld);

  const newToday = wordsIntroducedToday(s, now);
  const steady = Math.floor(budget / (secNew + REVIEWS_PER_DAILY_WORD * secReview));
  const leftSec = budget - done * secReview - picked.length * secReview - newToday * secNew;
  const fit = Math.floor(leftSec / secNew);
  const newAllowed = Math.max(0, Math.min(steady - newToday, fit));
  const minutesLeft = Math.ceil((picked.length * secReview + newAllowed * secNew) / 60);
  return { reviews: picked, due: due.length, deferred, siblingsHeld, newAllowed, newToday, minutesLeft, secReview, secNew };
}

/**
 * Passt die nächste Lektion heute noch? Erst, wenn mindestens die Hälfte ihrer Wörter ins Budget passt.
 * Sonst würde schon ein einziger freier Platz eine ganze Lektion starten.
 */
export function lessonFits(plan: Pick<TodayPlan, 'newAllowed'>, lessonWords: number): boolean {
  return plan.newAllowed > 0 && plan.newAllowed >= Math.ceil(lessonWords / 2);
}

/** Wörter der Lektion, die als Nächstes dran ist */
export function lessonWordCount(nxt: { unit: { lessons: { id: string; words: string[] }[] }; item: { id: string } }): number {
  return nxt.unit.lessons.find((l) => l.id === nxt.item.id)?.words.length || 5;
}

/** Wie viele Wiederholungen kommen im nächsten Monat ungefähr dazu, wenn man heute n Wörter mehr lernt? */
export function extraReviewsFor(n: number) {
  return Math.round(n * REVIEWS_PER_WORD_MONTH);
}

/** Neue Wörter pro Tag, die bei diesem Zeitbudget auf Dauer (nach etwa einem halben Jahr) noch hineinpassen */
export function steadyNewPerDay(minutes: number, s: AppState = getState()): number {
  return Math.max(1, Math.floor((minutes * 60) / (secPerNew(s) + REVIEWS_PER_DAILY_WORD * secPerReview(s))));
}
