import { WORDS } from '../data';
import { normalizePinyin, numericToMarks, stripTones, toneOf } from './pinyin';

const HAN = /[\u3400-\u9fff]/;
export const hasHanzi = (s: string) => HAN.test(s);

const plain = (s: string) => stripTones(normalizePinyin(s));

/** Schreibweisen ohne Töne; 哪儿 tippt man als „nar“ oder wie auf der Tastatur als „naer“ */
function spellings(id: string): string[] {
  const w = WORDS[id];
  const base = plain(w.s.join(''));
  return w.h.endsWith('儿') && /[^e]r$/.test(base) ? [base, base.slice(0, -1) + 'er'] : [base];
}

/**
 * Welche Wörter passen zur getippten Lautschrift? Wie bei einer chinesischen Tastatur erst,
 * wenn das ganze Wort dasteht. Getippte Töne (ta1, tā) grenzen die Auswahl ein, wenn sie zu einem Wort passen.
 */
export function pinyinCandidates(input: string, words: Iterable<string>): string[] {
  const marked = normalizePinyin(numericToMarks(input.trim()));
  const typed = stripTones(marked).replace(/[1-5]/g, '');
  if (!typed || hasHanzi(typed)) return [];
  const all = [...new Set(words)].filter((id) => WORDS[id] && spellings(id).includes(typed));
  if (toneOf(marked) === 5) return all;
  const exact = all.filter((id) => normalizePinyin(WORDS[id].s.join('')) === marked);
  return exact.length ? exact : all;
}

const meanings = (id: string) =>
  WORDS[id].g
    .replace(/\([^)]*\)/g, '')
    .split(/[;,]/)
    .map((x) => x.replace(/[!?….]/g, '').trim().toLowerCase())
    .filter(Boolean);

/** Zwei Wörter mit (teilweise) gleicher deutscher Bedeutung, z. B. 帮助 und 帮忙 */
export function sameMeaning(a: string, b: string): boolean {
  const m = new Set(meanings(a));
  return meanings(b).some((x) => m.has(x));
}

export type RecallResult = { kind: 'right' } | { kind: 'synonym'; word: string } | { kind: 'wrong'; word?: string };

/** Eingabe (Zeichen oder Lautschrift) prüfen */
export function checkRecall(input: string, target: string, words: Iterable<string>): RecallResult {
  const text = input.replace(/[\s。，！？!?.,]/g, '');
  const w = WORDS[target];
  if (text === w.h || text === w.t) return { kind: 'right' };
  const ids = hasHanzi(text) ? (WORDS[text] ? [text] : []) : pinyinCandidates(input, [target, ...words]);
  if (ids.includes(target)) return { kind: 'right' };
  const syn = ids.find((id) => sameMeaning(id, target));
  if (syn) return { kind: 'synonym', word: syn };
  return { kind: 'wrong', word: ids[0] };
}

/** Kleine Hilfe: Anfangsbuchstaben der Silben, z. B. „x… h…“ */
export const recallHint = (id: string) => WORDS[id].s.map((s) => `${stripTones(s)[0]}…`).join(' ');
