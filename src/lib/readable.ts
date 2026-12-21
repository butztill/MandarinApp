import { EXAMPLES, STORIES, UNITS, WORDS, unitSentences, type Sentence } from '../data';
import { cardKnown } from './textLens';
import type { SrsCard } from './store';

/**
 * „Jetzt lesbar“: Sätze, deren Lernwörter man alle schon kann.
 * Lesen mit fast nur bekannten Wörtern festigt den Wortschatz und macht Spaß (extensives Lesen).
 */

export interface PoolSentence {
  tokens: string[];
  pinyin: string[];
  de: string;
  words: string[];
}

let pool: PoolSentence[] | null = null;

/** Alle Sätze der App ohne Dubletten (Einheiten, Dialoge, Grammatik, Wortbeispiele) */
export function sentencePool(): PoolSentence[] {
  if (pool) return pool;
  const seen = new Set<string>();
  const out: PoolSentence[] = [];
  const add = (s: Sentence | PoolSentence) => {
    const key = s.tokens.join('');
    if (seen.has(key) || s.tokens.length < 3) return;
    seen.add(key);
    out.push({ tokens: s.tokens, pinyin: s.pinyin, de: s.de, words: s.words });
  };
  for (const u of UNITS) unitSentences(u).forEach(add);
  for (const s of STORIES) s.sentences.forEach(add);
  for (const list of Object.values(EXAMPLES))
    for (const e of list) add({ ...e, words: e.tokens.filter((t) => WORDS[t]) });
  pool = out;
  return out;
}

export function sentenceReadable(s: PoolSentence, srs: Record<string, SrsCard>) {
  return s.words.length > 0 && s.words.every((w) => !WORDS[w] || cardKnown(srs[w]));
}

export function readableSentences(srs: Record<string, SrsCard>): PoolSentence[] {
  return sentencePool().filter((s) => sentenceReadable(s, srs));
}

/** Anteil bekannter Lernwort-Vorkommen in einer Geschichte (0..1) */
export function storyCoverage(id: string, srs: Record<string, SrsCard>): number {
  const st = STORIES.find((s) => s.id === id);
  if (!st) return 0;
  const words = st.sentences.flatMap((s) => s.words).filter((w) => WORDS[w]);
  if (!words.length) return 1;
  return words.filter((w) => cardKnown(srs[w])).length / words.length;
}

/** Wie frisch der Satz ist: Sätze mit kürzlich gelernten Wörtern zuerst (festigt sie im Zusammenhang) */
export function freshness(s: PoolSentence, srs: Record<string, SrsCard>) {
  return Math.max(0, ...s.words.map((w) => srs[w]?.intro || 0));
}
