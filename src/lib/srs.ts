import { createEmptyCard, fsrs, Rating, State, type Card as FsrsCard, type FSRS, type Grade as RatingGrade } from 'ts-fsrs';
import { getState, setState, type AppState, type RevEntry, type SrsCard } from './store';
import { EXAMPLES, WORDS, type Sentence } from '../data';

const DAY = 86400000;

export type Grade = 0 | 1 | 2 | 3; // 0 = nochmal, 1 = schwer, 2 = gut, 3 = leicht

/** Der Lerntag beginnt um 4 Uhr, damit spätes Lernen noch zum Vortag zählt */
const DAY_START = 4;

export function dayStart(now: number, plusDays = 0): number {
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
    scheduler = { retention, f: fsrs({ request_retention: retention, maximum_interval: 365, enable_fuzz: false, learning_steps: [], relearning_steps: [] }) };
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
export function schedule(card: SrsCard, grade: Grade, now = Date.now(), srs?: Record<string, SrsCard>): SrsCard {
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
    c.ivl = balancedInterval(Math.max(1, next.scheduled_days), now, srs);
    c.due = now + c.ivl * DAY;
  }
  c.fi = c.ivl;
  return c;
}

/**
 * Lastenausgleich (wie Ankis „Load Balancer“): Statt zufälliger Streuung um das berechnete Intervall
 * wird in einem kleinen Fenster der Tag mit den wenigsten fälligen Wörtern gewählt.
 */
export function balancedInterval(ivl: number, now: number, srs: Record<string, SrsCard> | undefined): number {
  if (ivl < 3 || !srs) return ivl;
  const delta = Math.max(1, Math.round(ivl * (ivl < 30 ? 0.1 : 0.06)));
  const base = dayStart(now);
  const load = new Map<number, number>();
  for (const id in srs) {
    const d = Math.round((dayStart(srs[id].due) - base) / DAY);
    if (d >= ivl - delta && d <= ivl + delta) load.set(d, (load.get(d) || 0) + 1);
  }
  let best = ivl;
  let bestLoad = Infinity;
  for (let d = Math.max(2, ivl - delta); d <= ivl + delta; d++) {
    const l = load.get(d) || 0;
    if (l < bestLoad || (l === bestLoad && Math.abs(d - ivl) < Math.abs(best - ivl))) {
      best = d;
      bestLoad = l;
    }
  }
  return best;
}

/** Ab diesem Abstand (Tage) sitzt ein Wort: Fragen zeigen sein Pinyin dann erst auf Antippen */
export const SETTLED_IVL = 7;

/** Zeigt eine Frage das Pinyin von Anfang an? Ja, solange eines ihrer Wörter noch nicht sitzt (auch nach dem Vergessen wieder) */
export function needsPinyin(words: string[], srs: Record<string, SrsCard> = getState().srs): boolean {
  return words.some((w) => WORDS[w] && !((srs[w]?.ivl ?? 0) >= SETTLED_IVL));
}

/** Abrufwahrscheinlichkeit jetzt (0..1) nach FSRS */
export function retrievability(card: SrsCard, now = Date.now()): number {
  if (!card.reps && !card.lapses) return 1;
  return getScheduler().get_retrievability(memoryOf(card, now), new Date(now), false) as number;
}

/**
 * Richtig beantwortet, aber noch nicht fällig: zählt nur für die Statistik.
 * Das gilt auch für ein heute neu gelerntes Wort, das in einer anderen Übung schon wieder auftaucht:
 * Seine erste echte Wiederholung bleibt am nächsten Morgen, also nach einmal Schlafen.
 * Ausnahme: ein gerade vergessenes Wort (fällig in Minuten), das darf früher wieder zählen.
 */
function notDueYet(c: SrsCard, now: number) {
  return c.due > now && (c.reps > 0 || c.lapses === 0);
}

/**
 * Übungsarten, bei denen die Antwortzeit etwas über das Gedächtnis sagt (Auswahl, kein langes Tippen).
 * Nicht dabei: Hören (die Antwortzeit hängt an der Länge der Aufnahme).
 */
const TIMED_KINDS = /^(mc:(?!listen)|fill|tone|measure)/;
const MAX_LOG = 4000;

function median(a: number[]) {
  const s = [...a].sort((x, y) => x - y);
  return s[Math.floor(s.length / 2)];
}

export interface AnswerInfo {
  /** Antwortzeit in ms (nur wenn die App die ganze Zeit sichtbar war) */
  ms?: number;
  /** Übungsart, z. B. „mc:meaning“ */
  kind?: string;
  /** bei falscher Auswahl: das gewählte Wort */
  picked?: string;
  /** Pinyin wurde vor der Antwort aufgedeckt */
  hint?: boolean;
  /** Satz, in dem das Wort abgefragt wurde */
  sentence?: Sentence;
}

/**
 * Stille Bewertung: Richtig und deutlich schneller als sonst = „leicht“, deutlich langsamer = „schwer“.
 * Vergleich mit den eigenen letzten Antworten derselben Übungsart (ARTS, Mettler u. a. 2016).
 */
export function gradeFromTime(s: AppState, correct: boolean, info: AnswerInfo): Grade {
  if (!correct) return 0;
  if (info.hint) return 1;
  const { ms, kind } = info;
  if (!ms || ms <= 0 || ms > 30000 || !kind || !TIMED_KINDS.test(kind)) return 2;
  const arr = s.rtSamples?.[kind] || [];
  if (arr.length < 8) return 2;
  const med = median(arr);
  if (ms <= med * 0.6) return 3;
  if (ms >= med * 1.8) return 1;
  return 2;
}

/** Ergebnis einer Übung für ein Wort verbuchen */
export function recordAnswer(wordId: string, correct: boolean, info: AnswerInfo = {}) {
  if (!WORDS[wordId]) return;
  setState((s) => {
    const cur = s.srs[wordId] || newCard();
    const now = Date.now();
    const grade = gradeFromTime(s, correct, info);
    let next: SrsCard;
    if (!correct) next = schedule(cur, 0, now, s.srs);
    else if (notDueYet(cur, now)) {
      // nicht fällig: nur Statistik, kein Intervallsprung
      next = { ...cur, seen: cur.seen + 1, correct: cur.correct + 1, last: now };
    } else next = schedule(cur, grade, now, s.srs);
    const snt = info.sentence ? (EXAMPLES[wordId] || []).findIndex((e) => e.tokens === info.sentence!.tokens) : -1;
    if (snt >= 0) next = { ...next, snt };
    const out: AppState = { ...s, srs: { ...s.srs, [wordId]: next } };
    const ms = info.ms && info.ms > 0 && info.ms < 120000 ? Math.round(info.ms) : -1;
    const entry: RevEntry = [now, wordId, grade, ms, info.kind || ''];
    out.revlog = [...(s.revlog || []).slice(-(MAX_LOG - 1)), entry];
    if (correct && !info.hint && ms > 0 && ms <= 30000 && info.kind && TIMED_KINDS.test(info.kind)) {
      const arr = s.rtSamples?.[info.kind] || [];
      out.rtSamples = { ...s.rtSamples, [info.kind]: [...arr, ms].slice(-40) };
    }
    if (!correct && info.picked && info.picked !== wordId && WORDS[info.picked]) {
      const m = s.confusions?.[wordId] || {};
      out.confusions = { ...s.confusions, [wordId]: { ...m, [info.picked]: (m[info.picked] || 0) + 1 } };
    }
    return out;
  });
}

/** Wort, mit dem dieses Wort am häufigsten verwechselt wurde */
export function confusedWith(wordId: string): string | null {
  const m = getState().confusions?.[wordId];
  if (!m) return null;
  const best = Object.entries(m).sort((a, b) => b[1] - a[1])[0];
  return best && WORDS[best[0]] ? best[0] : null;
}

/** Wort für eine Weile aus den Wiederholungen nehmen */
export function pauseWord(wordId: string, days: number) {
  setState((s) => {
    const cur = s.srs[wordId];
    if (!cur) return s;
    return { ...s, srs: { ...s.srs, [wordId]: { ...cur, due: dayStart(Date.now(), days) } } };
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

/** Selbstbewertung (Karteikarten): wie recordAnswer, nur mit der Note, die man selbst wählt */
export function gradeCard(wordId: string, grade: Grade) {
  if (!WORDS[wordId]) return;
  setState((s) => {
    const cur = s.srs[wordId] || newCard();
    const now = Date.now();
    const next =
      grade > 0 && notDueYet(cur, now)
        ? { ...cur, seen: cur.seen + 1, correct: cur.correct + 1, last: now }
        : schedule(cur, grade, now, s.srs);
    const entry: RevEntry = [now, wordId, grade, -1, 'flash'];
    return { ...s, srs: { ...s.srs, [wordId]: next }, revlog: [...(s.revlog || []).slice(-(MAX_LOG - 1)), entry] };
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
