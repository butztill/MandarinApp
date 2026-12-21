import { CHARS, GLOSSARY, WORD_LIST, isPunct, shortGloss } from '../data';
import { getState, type SrsCard } from './store';

/**
 * Text-Lupe: beliebigen chinesischen Text offline in Wörter zerlegen.
 * Längste Übereinstimmung zuerst (Vorwärts-Maximum-Matching) mit dem Wortschatz der App
 * (Lernwörter, auch in Langzeichen, plus Glossar). Was nicht im Wortschatz steht, wird Zeichen für Zeichen erklärt.
 */

export type LensKind = 'known' | 'learning' | 'new' | 'extra' | 'unknown' | 'other';

export interface LensToken {
  text: string;
  kind: LensKind;
  /** Lernwort-ID, wenn das Token ein Lernwort ist */
  word?: string;
  pinyin: string;
  gloss: string;
}

const isHan = (c: string) => /\p{Script=Han}/u.test(c);

let dict: Map<string, { word?: string; p: string; g: string }> | null = null;
let maxLen = 1;
function getDict() {
  if (dict) return dict;
  dict = new Map();
  for (const [h, e] of Object.entries(GLOSSARY)) dict.set(h, { p: e.p, g: e.g });
  for (const w of WORD_LIST) {
    // Varianten wie 了 (le/liǎo) haben eigene IDs: die erste gewinnt
    if (!dict.get(w.h)?.word) dict.set(w.h, { word: w.id, p: w.p, g: w.g });
    if (w.t && w.t !== w.h && !dict.has(w.t)) dict.set(w.t, { word: w.id, p: w.p, g: w.g });
  }
  for (const k of dict.keys()) maxLen = Math.max(maxLen, [...k].length);
  return dict;
}

/** Ein Wort gilt als „kann ich“, wenn es mindestens einmal richtig wiederholt wurde und nicht gerade vergessen ist */
export function cardKnown(c?: SrsCard) {
  return !!c && (c.reps > 0 || c.ivl > 0);
}

export function wordStatus(id: string, srs = getState().srs): 'known' | 'learning' | 'new' {
  const c = srs[id];
  if (!c) return 'new';
  return cardKnown(c) ? 'known' : 'learning';
}

export function segment(text: string, srs = getState().srs): LensToken[] {
  const d = getDict();
  const chars = [...text];
  const out: LensToken[] = [];
  let i = 0;
  while (i < chars.length) {
    const c = chars[i];
    if (!isHan(c)) {
      // Nicht-chinesische Zeichen (Satzzeichen, Zahlen, Latein, Leerzeichen) zusammenfassen
      let j = i;
      while (j < chars.length && !isHan(chars[j])) j++;
      out.push({ text: chars.slice(i, j).join(''), kind: 'other', pinyin: '', gloss: '' });
      i = j;
      continue;
    }
    let hit = '';
    for (let n = Math.min(maxLen, chars.length - i); n >= 1; n--) {
      const cand = chars.slice(i, i + n).join('');
      if (d.has(cand)) {
        hit = cand;
        break;
      }
    }
    if (hit) {
      const e = d.get(hit)!;
      out.push({ text: hit, kind: e.word ? wordStatus(e.word, srs) : 'extra', word: e.word, pinyin: e.p, gloss: e.g });
      i += [...hit].length;
    } else {
      const ci = CHARS[c];
      out.push({ text: c, kind: 'unknown', pinyin: ci?.p[0] || '', gloss: ci?.g || '' });
      i++;
    }
  }
  return out;
}

export interface LensStats {
  /** chinesische Wörter (ohne Satzzeichen) */
  total: number;
  known: number;
  learning: number;
  /** Anteil der Wortvorkommen, die man kennt (0..1); Namen/Glossar zählen halb */
  coverage: number;
  /** verschiedene Lernwörter, die noch nicht gelernt sind */
  newWords: string[];
}

export function lensStats(tokens: LensToken[]): LensStats {
  let total = 0;
  let known = 0;
  let learning = 0;
  let extra = 0;
  const newWords: string[] = [];
  for (const t of tokens) {
    if (t.kind === 'other' || isPunct(t.text)) continue;
    total++;
    if (t.kind === 'known') known++;
    else if (t.kind === 'learning') learning++;
    else if (t.kind === 'extra') extra++;
    if (t.kind === 'new' && t.word && !newWords.includes(t.word)) newWords.push(t.word);
  }
  return { total, known, learning, coverage: total ? (known + extra * 0.5) / total : 0, newWords };
}

/**
 * Leseforschung (Hu & Nation 2000; Nation 2006): Ab etwa 98 % bekannten Wörtern liest man
 * ohne Hilfe, ab 95 % mit Hilfe; darunter wird es mühsam.
 */
export function coverageLabel(cov: number): { text: string; cls: string } {
  if (cov >= 0.98) return { text: 'Liest sich flüssig', cls: 'cov-good' };
  if (cov >= 0.95) return { text: 'Mit etwas Nachschlagen gut lesbar', cls: 'cov-ok' };
  if (cov >= 0.8) return { text: 'Anstrengend, aber machbar', cls: 'cov-hard' };
  return { text: 'Noch zu schwer, lieber später', cls: 'cov-bad' };
}

/** Bedeutungen der Einzelzeichen eines unbekannten Tokens */
export function charGlosses(text: string): { c: string; p: string; g: string }[] {
  return [...text].map((c) => ({ c, p: CHARS[c]?.p[0] || '', g: CHARS[c] ? shortGloss(CHARS[c].g) : '' }));
}

export const SAMPLE_TEXTS: { title: string; text: string }[] = [
  {
    title: 'Speisekarte',
    text: '今日推荐：宫保鸡丁 38元，西红柿鸡蛋面 22元，米饭 3元，绿茶 免费。欢迎光临！',
  },
  {
    title: 'Nachricht von einem Freund',
    text: '你好！我明天下午有空，我们一起去喝咖啡吧？三点在学校门口见，好吗？',
  },
  {
    title: 'Schild im Bahnhof',
    text: '请排队上车，注意安全。禁止吸烟。出口在右边。',
  },
];

