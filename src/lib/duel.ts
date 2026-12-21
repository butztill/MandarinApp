import { UNITS, WORD_LIST, WORDS, shortGloss, type Word } from '../data';
import { getState, setState } from './store';

/**
 * Freund-Duell ohne Server: Die Runde steckt komplett im Code (Wörter + Ergebnis des Absenders).
 * Wer den Code einfügt, spielt dieselben Fragen in derselben Reihenfolge und bekommt danach
 * einen eigenen Code als Antwort. Funktioniert über jeden Messenger, auch zwischen Handy und PC.
 */

export const DUEL_SIZE = 10;

export interface DuelResult {
  name: string;
  score: number;
  secs: number;
}
export interface DuelCode extends DuelResult {
  words: string[];
}
export interface DuelRecord {
  words: string[];
  me?: DuelResult;
  them?: DuelResult;
  at: number;
}

export interface DuelQuestion {
  word: string;
  /** zh: Zeichen sehen, Bedeutung wählen · de: Bedeutung sehen, Zeichen wählen */
  dir: 'zh' | 'de';
  options: string[];
}

const PREFIX = 'HW1';

/** Wörter über ihre Position in der Wortliste kodieren (2 Zeichen je Wort) */
const enc = (n: number) => n.toString(36).padStart(2, '0');

export function duelId(words: string[]) {
  return words.map((w) => enc(WORD_LIST.findIndex((x) => x.id === w))).join('');
}

export function cleanName(n: string) {
  return n.replace(/[^A-Za-z0-9ÄÖÜäöüß]/g, '').slice(0, 12) || 'Freund';
}

export function encodeDuel(c: DuelCode): string {
  return [PREFIX, cleanName(c.name), c.score, c.secs, duelId(c.words)].join('.');
}

/** Code aus einem beliebigen eingefügten Text herausfischen */
export function decodeDuel(text: string): DuelCode | null {
  const m = text.match(/HW1\.([A-Za-z0-9ÄÖÜäöüß]{1,12})\.(\d{1,2})\.(\d{1,5})\.([0-9a-z]+)/);
  if (!m) return null;
  const ids = m[4].match(/.{2}/g) || [];
  const words = ids.map((x) => WORD_LIST[parseInt(x, 36)]?.id).filter(Boolean) as string[];
  if (words.length !== DUEL_SIZE || new Set(words).size !== DUEL_SIZE) return null;
  const score = Number(m[2]);
  if (score > DUEL_SIZE) return null;
  return { name: m[1], score, secs: Number(m[3]), words };
}

/** Kleiner deterministischer Zufall, damit beide Spieler dieselben Antwortmöglichkeiten sehen */
function rng(seed: string) {
  let h = 1779033703 ^ seed.length;
  for (let i = 0; i < seed.length; i++) {
    h = Math.imul(h ^ seed.charCodeAt(i), 3432918353);
    h = (h << 13) | (h >>> 19);
  }
  return () => {
    h = Math.imul(h ^ (h >>> 16), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    h ^= h >>> 16;
    return (h >>> 0) / 4294967296;
  };
}

function seededShuffle<T>(arr: T[], r: () => number): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function duelQuestions(words: string[]): DuelQuestion[] {
  const r = rng(duelId(words));
  return words.map((id, i) => {
    const w = WORDS[id];
    const dir: 'zh' | 'de' = i % 2 === 0 ? 'zh' : 'de';
    const label = (x: Word) => (dir === 'zh' ? shortGloss(x.g) : x.h);
    const right = label(w);
    const pool = WORD_LIST.filter((x) => x.id !== id && Math.abs(x.lvl - w.lvl) <= 1 && label(x) !== right && [...x.h].length === [...w.h].length);
    const fallback = WORD_LIST.filter((x) => x.id !== id && label(x) !== right);
    const distract: string[] = [];
    for (const x of seededShuffle(pool.length >= 3 ? pool : fallback, r)) {
      const l = label(x);
      if (!distract.includes(l)) distract.push(l);
      if (distract.length === 3) break;
    }
    return { word: id, dir, options: seededShuffle([right, ...distract], r) };
  });
}

export function answerOf(q: DuelQuestion) {
  const w = WORDS[q.word];
  return q.dir === 'zh' ? shortGloss(w.g) : w.h;
}

/** Wörter für ein neues Duell: aus den eigenen gelernten Wörtern oder einer HSK-Stufe */
export function pickDuelWords(source: 'mine' | number): string[] {
  let ids: string[];
  if (source === 'mine') ids = Object.keys(getState().srs).filter((id) => WORDS[id]);
  else ids = UNITS.filter((u) => u.level === source).flatMap((u) => u.words);
  const r = rng(String(Date.now()) + Math.random());
  return seededShuffle(ids, r).slice(0, DUEL_SIZE);
}

export function saveDuel(words: string[], patch: Partial<DuelRecord>) {
  const id = duelId(words);
  setState((s) => {
    const cur = s.duels?.[id] || { words, at: Date.now() };
    return { ...s, duels: { ...(s.duels || {}), [id]: { ...cur, ...patch, at: Date.now() } } };
  });
}

export function shareText(c: DuelCode) {
  return `🀄 Hànzì-Weg-Duell: Ich habe ${c.score} von ${DUEL_SIZE} in ${c.secs} s geschafft. Schaffst du mehr? Code in der App unter Üben → Duell einfügen:\n${encodeDuel(c)}`;
}

/** Wer gewinnt: mehr richtige Antworten, bei Gleichstand die schnellere Zeit */
export function winner(me: DuelResult, them: DuelResult): 'me' | 'them' | 'tie' {
  if (me.score !== them.score) return me.score > them.score ? 'me' : 'them';
  if (me.secs !== them.secs) return me.secs < them.secs ? 'me' : 'them';
  return 'tie';
}
