import { getState, setState, type SrsCard } from './store';
import { WORDS } from '../data';

const DAY = 86400000;

export type Grade = 0 | 1 | 2 | 3; // 0 = nochmal, 1 = schwer, 2 = gut, 3 = leicht

export function newCard(now = Date.now()): SrsCard {
  return { due: now + DAY * 0.5, ivl: 0, ease: 2.5, reps: 0, lapses: 0, seen: 0, correct: 0, wrong: 0, last: now };
}

/** SM-2-Variante */
export function schedule(card: SrsCard, grade: Grade, now = Date.now()): SrsCard {
  const c = { ...card, last: now, seen: card.seen + 1 };
  if (grade === 0) {
    c.lapses += 1;
    c.reps = 0;
    c.ivl = 0;
    c.ease = Math.max(1.3, c.ease - 0.2);
    c.due = now + 10 * 60 * 1000; // 10 Minuten
    c.wrong += 1;
    return c;
  }
  c.correct += 1;
  c.reps += 1;
  if (grade === 1) c.ease = Math.max(1.3, c.ease - 0.15);
  if (grade === 3) c.ease = Math.min(3.2, c.ease + 0.15);
  let ivl: number;
  if (c.reps === 1) ivl = grade === 3 ? 3 : 1;
  else if (c.reps === 2) ivl = grade === 1 ? 2 : grade === 3 ? 7 : 4;
  else ivl = Math.max(c.ivl + 1, c.ivl * c.ease * (grade === 1 ? 0.7 : grade === 3 ? 1.3 : 1));
  c.ivl = Math.min(365, Math.round(ivl * 10) / 10);
  // kleine Streuung, damit nicht alles am selben Tag fällig wird
  const fuzz = 1 + (Math.random() * 0.1 - 0.05);
  c.due = now + c.ivl * DAY * fuzz;
  return c;
}

/** Ergebnis einer Übung für ein Wort verbuchen */
export function recordAnswer(wordId: string, correct: boolean, strength: 'weak' | 'normal' = 'normal') {
  if (!WORDS[wordId]) return;
  setState((s) => {
    const cur = s.srs[wordId] || newCard();
    const now = Date.now();
    let next: SrsCard;
    if (!correct) next = schedule(cur, 0, now);
    else if (cur.due > now && cur.reps > 0) {
      // nicht fällig: nur Statistik, kein Intervallsprung
      next = { ...cur, seen: cur.seen + 1, correct: cur.correct + 1, last: now };
    } else next = schedule(cur, strength === 'weak' ? 1 : 2, now);
    return { ...s, srs: { ...s.srs, [wordId]: next } };
  });
}

export function gradeCard(wordId: string, grade: Grade) {
  setState((s) => {
    const cur = s.srs[wordId] || newCard();
    return { ...s, srs: { ...s.srs, [wordId]: schedule(cur, grade) } };
  });
}

/** Wörter nach einer Lektion ins SRS aufnehmen */
export function introduceWords(ids: string[]) {
  setState((s) => {
    const srs = { ...s.srs };
    const now = Date.now();
    for (const id of ids) if (!srs[id]) srs[id] = { ...newCard(now), due: now + DAY * 0.8 };
    return { ...s, srs };
  });
}

/** Wörter als bekannt markieren (z. B. nach Einstufungstest) */
export function markKnown(ids: string[]) {
  setState((s) => {
    const srs = { ...s.srs };
    const now = Date.now();
    for (const id of ids)
      if (!srs[id]) srs[id] = { ...newCard(now), reps: 2, ivl: 6, due: now + DAY * (3 + Math.random() * 6) };
    return { ...s, srs };
  });
}

export function dueWords(now = Date.now()): string[] {
  const srs = getState().srs;
  return Object.keys(srs)
    .filter((id) => WORDS[id] && srs[id].due <= now)
    .sort((a, b) => srs[a].due - srs[b].due);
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
