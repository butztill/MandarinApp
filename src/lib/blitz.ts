import { UNITS, WORDS, getUnitIndex, levelOf } from '../data';
import { mcExercise, shuffle, type Exercise } from './exercises';
import { getState } from './store';

export type BlitzQuestion = Extract<Exercise, { kind: 'mc' }>;

/** Zeit für eine Blitzrunde (ms) */
export const BLITZ_MS = 60_000;
/** Lebenspunkte des Endgegners */
export const BOSS_HP = 20;
/** Zeitabzug für eine falsche Antwort (ms) */
export const PENALTY_MS = 3000;
/** Ab so vielen richtigen Antworten in Folge zählt jeder Treffer doppelt */
export const COMBO_FROM = 4;

const BOSSES = [
  { icon: '猴', name: 'Affenkönig' },
  { icon: '虎', name: 'Papiertiger' },
  { icon: '龙', name: 'Tuschedrache' },
  { icon: '狐', name: 'Fuchsgeist' },
  { icon: '蛇', name: 'Weiße Schlange' },
];

/** Jede Blitzrunde im Kurs hat ihren festen Gegner */
export function bossOf(unitId: string) {
  const inLevel = levelOf(UNITS[getUnitIndex(unitId)].level).units;
  return BOSSES[(Math.floor(inLevel.indexOf(unitId) / 3) + UNITS[getUnitIndex(unitId)].level - 1) % BOSSES.length];
}

/** Treffer nach so vielen richtigen Antworten in Folge (die aktuelle mitgezählt) */
export const hitDamage = (combo: number) => (combo >= COMBO_FROM ? 2 : 1);

export function blitzStars(msLeft: number) {
  return msLeft >= 20_000 ? 3 : msLeft >= 8000 ? 2 : 1;
}

/**
 * Wörter der Runde: zwei Drittel aus den letzten drei Einheiten, ein Drittel aus älteren.
 * Schon einmal vergessene Wörter kommen jeweils zuerst.
 */
export function blitzWords(unitId: string): string[] {
  const ui = getUnitIndex(unitId);
  const srs = getState().srs;
  const order = (words: string[]) => {
    const w = shuffle(words);
    return [...w.filter((x) => srs[x]?.lapses), ...w.filter((x) => !srs[x]?.lapses)];
  };
  const recent = order(UNITS.slice(Math.max(0, ui - 2), ui + 1).flatMap((u) => u.words));
  const older = order(UNITS.slice(0, Math.max(0, ui - 2)).flatMap((u) => u.words));
  const n = 40;
  const old = older.slice(0, Math.round(n / 3));
  return shuffle([...recent.slice(0, n - old.length), ...old]);
}

/** Fragen ohne Ton: Bedeutung zum Zeichen oder Zeichen zur Bedeutung */
export function blitzQuestions(unitId: string): BlitzQuestion[] {
  const pool = UNITS.slice(0, getUnitIndex(unitId) + 1).flatMap((u) => u.words);
  return blitzWords(unitId)
    .filter((w) => WORDS[w])
    .map((w, i) => mcExercise(w, i % 2 ? 'hanzi' : 'meaning', pool) as BlitzQuestion);
}
