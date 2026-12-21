import { describe, expect, it } from 'vitest';
import { checkPinyin, joinSyllables, toneVariants, numericToMarks } from '../src/lib/pinyin';
import { decodeDuel, encodeDuel, duelQuestions, answerOf, DUEL_SIZE } from '../src/lib/duel';
import { WORD_LIST } from '../src/data';

describe('Pinyin', () => {
  it('schreibt Silben wie im Wörterbuch zusammen', () => {
    for (const w of WORD_LIST) expect(joinSyllables(w.s)).toBe(w.p);
  });
  it('falsche Tonvarianten sehen aus wie die richtige Schreibung, sind aber nie gleich', () => {
    for (const w of WORD_LIST.filter((x) => x.p.includes("'"))) {
      for (const v of toneVariants(w.s)) {
        expect(v).not.toBe(w.p);
        expect(v.includes("'")).toBe(true);
      }
    }
  });
  it('prüft Eingaben mit Zahlen oder Tonzeichen', () => {
    expect(numericToMarks('ni3hao3')).toBe('nǐhǎo');
    expect(checkPinyin('ni3hao3', ['nǐ', 'hǎo'])).toBe('exact');
    expect(checkPinyin('nihao', ['nǐ', 'hǎo'])).toBe('tones');
    expect(checkPinyin('nihan', ['nǐ', 'hǎo'])).toBe('wrong');
    expect(checkPinyin('nv3', ['nǚ'])).toBe('exact');
  });
});

describe('Freund-Duell', () => {
  const words = WORD_LIST.slice(100, 100 + DUEL_SIZE).map((w) => w.id);
  it('Code hin und zurück', () => {
    const code = encodeDuel({ name: 'Bütz!', score: 7, secs: 42, words });
    expect(decodeDuel(`Schau mal: ${code} :)`)).toEqual({ name: 'Bütz', score: 7, secs: 42, words });
  });
  it('kaputte Codes werden abgelehnt', () => {
    expect(decodeDuel('HW1.A.11.5.00')).toBeNull();
    expect(decodeDuel('nichts')).toBeNull();
  });
  it('beide Spieler sehen dieselben Fragen, die Antwort ist immer dabei', () => {
    const a = duelQuestions(words);
    expect(duelQuestions(words)).toEqual(a);
    for (const q of a) {
      expect(q.options).toContain(answerOf(q));
      expect(new Set(q.options).size).toBe(q.options.length);
    }
  });
});
