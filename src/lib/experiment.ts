import { WORDS } from '../data';
import { getState, setState, type SrsCard } from './store';
import { GUESS_WORDS } from './guessWords';

/**
 * Eingebauter Vergleich: Neue Wörter werden zufällig mit oder ohne eine Methode eingeführt.
 * Nach 30 Tagen fragt die App jedes Wort einmal ab.
 *
 * Der Wiederholplan holt vergessene Wörter schneller zurück und gleicht die Trefferquoten damit an.
 * Deshalb zählt ein Wort nur als „sitzt“, wenn es beim Check stimmt und vorher nie vergessen wurde.
 */
export type Method = 'guess' | 'say';
/** 1 = mit Methode eingeführt, 0 = ohne */
export type Arms = Partial<Record<Method, 0 | 1>>;

export const METHODS: { id: Method; title: string; desc: string }[] = [
  { id: 'guess', title: 'Erst raten', desc: `Nur bei den ${GUESS_WORDS.size} Wörtern, deren Teile zur Bedeutung führen. Geht ohne Ton.` },
  { id: 'say', title: 'Laut nachsprechen', desc: 'Bei allen neuen Wörtern. Tippst du in einer Lektion auf „Geht gerade nicht“, zählt sie hierfür nicht mit.' },
];

export const CHECK_DAYS = 30;
/** Ab so vielen geprüften Wörtern je Gruppe gibt es ein Urteil */
export const MIN_WORDS = 30;

export const newSeed = () => Math.random().toString(36).slice(2, 10);

/** Zufällige, aber feste Gruppe eines Wortes, damit ein Neustart der Lektion nichts ändert */
export function armOf(seed: string, method: Method, word: string): 0 | 1 {
  let h = 2166136261;
  for (const c of `${seed}|${method}|${word}`) h = Math.imul(h ^ c.codePointAt(0)!, 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) & 1) as 0 | 1;
}

/** Wörter, deren 30-Tage-Check ansteht */
export function checkWords(now = Date.now()): string[] {
  const srs = getState().srs;
  return Object.keys(srs)
    .filter((id) => WORDS[id] && srs[id].x && srs[id].chk === undefined && now >= (srs[id].intro ?? Infinity) + CHECK_DAYS * 86400000)
    .sort((a, b) => srs[a].intro! - srs[b].intro!);
}

/** Ergebnis des Checks festhalten, bevor die Antwort in den Wiederholplan eingeht */
export function recordCheck(word: string, correct: boolean) {
  setState((s) => {
    const c = s.srs[word];
    if (!c?.x || c.chk !== undefined) return s;
    return { ...s, srs: { ...s.srs, [word]: { ...c, chk: correct && c.lapses === 0 ? 1 : 0 } } };
  });
}

export interface ArmStats {
  /** eingeführte Wörter */
  words: number;
  /** davon nach 30 Tagen geprüft */
  checked: number;
  /** davon sitzen */
  ok: number;
}

export function experimentStats(srs: Record<string, SrsCard>, method: Method): { on: ArmStats; off: ArmStats } {
  const res = { on: { words: 0, checked: 0, ok: 0 }, off: { words: 0, checked: 0, ok: 0 } };
  for (const c of Object.values(srs)) {
    const arm = c.x?.[method];
    if (arm === undefined) continue;
    const r = arm ? res.on : res.off;
    r.words++;
    if (c.chk === undefined) continue;
    r.checked++;
    r.ok += c.chk;
  }
  return res;
}

export type Verdict = 'wait' | 'better' | 'worse' | 'unclear';

/** 95-%-Bereich für den Unterschied der Anteile (Agresti-Caffo) */
export function verdict(on: ArmStats, off: ArmStats): Verdict {
  if (on.checked < MIN_WORDS || off.checked < MIN_WORDS) return 'wait';
  const n1 = on.checked + 2;
  const n2 = off.checked + 2;
  const p1 = (on.ok + 1) / n1;
  const p2 = (off.ok + 1) / n2;
  const half = 1.96 * Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2);
  return p1 - p2 > half ? 'better' : p1 - p2 < -half ? 'worse' : 'unclear';
}
