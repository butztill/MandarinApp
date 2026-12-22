import { beforeEach, describe, expect, it, vi } from 'vitest';
import { reviewSession } from '../src/lib/exercises';
import { getState, setState, type SrsCard } from '../src/lib/store';
import { needsPinyin, recordAnswer } from '../src/lib/srs';
import { EXAMPLES, isPunct, WORDS, WORD_LIST } from '../src/data';
import { clearState, reviewCard } from './helpers';

const NOW = new Date(2026, 2, 10, 10, 0, 0).getTime();
const all = (extra: Partial<SrsCard>) => Object.fromEntries(WORD_LIST.map((w) => [w.id, reviewCard(NOW, 20, 1, extra)]));

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  clearState();
});

describe('Wiederholung älterer Wörter', () => {
  const word = WORD_LIST.find((w) => EXAMPLES[w.id]?.filter((e) => e.tokens.length <= 14 && e.tokens.length >= 4 && e.tokens.every((t) => WORDS[t] || isPunct(t))).length >= 2)!.id;
  const ask = () => reviewSession([word]).exercises[0];

  it('fragt jedes zweite Mal nach der Bedeutung', () => {
    setState((s) => ({ ...s, srs: all({ reps: 4 }) }));
    expect(ask()).toMatchObject({ kind: 'mc', mode: 'meaning', word });
    setState((s) => ({ ...s, srs: all({ reps: 5 }) }));
    expect(ask()).not.toMatchObject({ mode: 'meaning' });
  });

  it('nimmt nur Sätze aus bekannten Wörtern', () => {
    setState((s) => ({ ...s, srs: { [word]: reviewCard(NOW, 20, 1, { reps: 4 }) } }));
    expect(ask()).toMatchObject({ mode: 'meaning' });
    const s = (ask() as { sentence?: { tokens: string[] } }).sentence;
    if (s) expect(s.tokens.filter((t) => WORDS[t])).toEqual([word]);
  });

  it('wechselt den Satz nach jeder Antwort', () => {
    setState((s) => ({ ...s, srs: all({ reps: 4 }) }));
    const seen: string[] = [];
    for (let i = 0; i < 2; i++) {
      const ex = ask() as { sentence?: { tokens: string[] } & Record<string, unknown> };
      expect(ex.sentence).toBeTruthy();
      seen.push(ex.sentence!.tokens.join(''));
      // noch nicht fällig nach der ersten Antwort: reps bleibt gleich, nur der Satz wird gemerkt
      setState((s) => ({ ...s, srs: { ...s.srs, [word]: { ...s.srs[word], due: NOW + 1e9 } } }));
      recordAnswer(word, true, { sentence: ex.sentence as never });
    }
    expect(seen[0]).not.toBe(seen[1]);
  });
});

describe('Aufgedecktes Pinyin', () => {
  it('führt zu einem kürzeren Abstand als ohne Hilfe', () => {
    const w = WORD_LIST[0].id;
    const run = (hint: boolean) => {
      setState((s) => ({ ...s, srs: { [w]: reviewCard(NOW, 20, 0) } }));
      recordAnswer(w, true, { hint });
      return getState().srs[w].ivl;
    };
    expect(run(true)).toBeLessThan(run(false));
  });
});

describe('Pinyin in Fragen', () => {
  const [a, b] = WORD_LIST.map((w) => w.id);
  it('steht da, bis alle Wörter sitzen, und kommt nach dem Vergessen wieder', () => {
    expect(needsPinyin([a])).toBe(true); // neu, noch keine Karte
    setState((s) => ({ ...s, srs: { [a]: reviewCard(NOW, 7), [b]: reviewCard(NOW, 6) } }));
    expect(needsPinyin([a])).toBe(false);
    expect(needsPinyin([a, b])).toBe(true);
    expect(needsPinyin([a, '。'])).toBe(false);
    recordAnswer(a, false);
    expect(needsPinyin([a])).toBe(true);
  });
});
