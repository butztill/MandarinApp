import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getState, setState, updateSettings } from '../src/lib/store';
import { todayPlan, lessonFits, siblings, steadyNewPerDay, secPerReview } from '../src/lib/today';
import { WORD_LIST } from '../src/data';
import { clearState, reviewCard } from './helpers';

const NOW = new Date(2026, 2, 10, 10, 0, 0).getTime();
const single = WORD_LIST.filter((w) => [...w.id].length === 1).map((w) => w.id);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  clearState();
});

describe('Heute-Plan', () => {
  it('deckelt die Wiederholungen nach dem Zeitbudget', () => {
    const srs: Record<string, ReturnType<typeof reviewCard>> = {};
    for (const id of single.slice(0, 300)) srs[id] = reviewCard(NOW, 5, 1);
    setState((s) => ({ ...s, srs }));
    updateSettings({ minutesPerDay: 15 });
    const p = todayPlan(NOW);
    // 15 Minuten / 9 s pro Wiederholung = 100
    expect(p.reviews.length).toBe(100);
    expect(p.due).toBe(300);
    expect(p.deferred).toBe(200);
    expect(p.newAllowed).toBe(0);
  });

  it('hält Geschwisterwörter (你 / 你们) bis morgen zurück', () => {
    const pair = WORD_LIST.find((w) => [...w.id].length === 2 && WORD_LIST.some((x) => x.id === w.id[0]))!;
    setState((s) => ({ ...s, srs: { [pair.id]: reviewCard(NOW, 5, 1), [pair.id[0]]: reviewCard(NOW, 5, 1) } }));
    const p = todayPlan(NOW);
    expect(p.reviews.length).toBe(1);
    expect(p.siblingsHeld).toBe(1);
  });

  it('ohne Rückstand passen neue Wörter ins Budget', () => {
    const p = todayPlan(NOW);
    expect(p.reviews.length).toBe(0);
    expect(p.newAllowed).toBe(steadyNewPerDay(15));
  });

  it('nutzt die eigene Antwortzeit, sobald genug Werte da sind', () => {
    expect(secPerReview(getState())).toBe(9);
    setState((s) => ({ ...s, revlog: Array.from({ length: 30 }, (_, i) => [NOW - i * 1000, 'x', 2, 2000, 'mc:meaning'] as [number, string, number, number, string]) }));
    expect(secPerReview(getState())).toBe(5);
  });
});

describe('Lektion passt?', () => {
  it('erst ab der halben Lektion', () => {
    expect(lessonFits({ newAllowed: 0 }, 6)).toBe(false);
    expect(lessonFits({ newAllowed: 2 }, 6)).toBe(false);
    expect(lessonFits({ newAllowed: 3 }, 6)).toBe(true);
    expect(lessonFits({ newAllowed: 1 }, 1)).toBe(true);
  });
});

describe('Geschwister', () => {
  it('erkennt enthaltene Wörter', () => {
    expect(siblings('你', '你们')).toBe(true);
    expect(siblings('你们', '你')).toBe(true);
    expect(siblings('你', '你')).toBe(false);
    expect(siblings('好', '你们')).toBe(false);
  });
});
