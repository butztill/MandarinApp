import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getState, setState } from '../src/lib/store';
import {
  balancedInterval,
  dayStart,
  gradeCard,
  gradeFromTime,
  introduceWords,
  newCard,
  recordAnswer,
  retrievability,
  schedule,
  settleWord,
} from '../src/lib/srs';
import { WORD_LIST } from '../src/data';
import { clearState, DAY, reviewCard } from './helpers';

const W = WORD_LIST.slice(0, 20).map((w) => w.id);
// Ein Dienstag, 10 Uhr Ortszeit
const NOW = new Date(2026, 2, 10, 10, 0, 0).getTime();

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  clearState();
});

describe('Lerntag', () => {
  it('beginnt um 4 Uhr, spätes Lernen zählt zum Vortag', () => {
    const late = new Date(2026, 2, 11, 2, 30).getTime();
    expect(dayStart(late)).toBe(new Date(2026, 2, 10, 4).getTime());
    expect(dayStart(NOW, 1)).toBe(new Date(2026, 2, 11, 4).getTime());
  });

  it('neues Wort ist am nächsten Morgen fällig', () => {
    expect(newCard(NOW).due).toBe(dayStart(NOW, 1));
  });
});

describe('recordAnswer', () => {
  it('heute gelerntes Wort behält seine Wiederholung am nächsten Morgen, auch wenn es gleich wieder richtig kommt', () => {
    introduceWords([W[0]]);
    recordAnswer(W[0], true, {});
    const c = getState().srs[W[0]];
    expect(c.reps).toBe(0);
    expect(c.due).toBe(dayStart(NOW, 1));
    expect(c.seen).toBe(1);
  });

  it('falsch: Wort kommt nach 10 Minuten wieder', () => {
    introduceWords([W[0]]);
    recordAnswer(W[0], false, {});
    const c = getState().srs[W[0]];
    expect(c.lapses).toBe(1);
    expect(c.due - NOW).toBe(10 * 60 * 1000);
  });

  it('nicht fälliges, bekanntes Wort springt bei richtiger Antwort nicht im Plan', () => {
    const card = reviewCard(NOW, 10, -5); // erst in 5 Tagen fällig
    setState((s) => ({ ...s, srs: { [W[1]]: card } }));
    recordAnswer(W[1], true, {});
    const c = getState().srs[W[1]];
    expect(c.due).toBe(card.due);
    expect(c.ivl).toBe(10);
    expect(c.correct).toBe(card.correct + 1);
  });

  it('fälliges Wort bekommt ein längeres Intervall und landet im Verlauf', () => {
    setState((s) => ({ ...s, srs: { [W[1]]: reviewCard(NOW, 10, 0) } }));
    recordAnswer(W[1], true, { ms: 3000, kind: 'mc:meaning' });
    const c = getState().srs[W[1]];
    expect(c.ivl).toBeGreaterThan(10);
    expect(getState().revlog!.at(-1)!.slice(1)).toEqual([W[1], 2, 3000, 'mc:meaning']);
  });

  it('merkt sich Verwechslungen', () => {
    introduceWords([W[0], W[1]]);
    recordAnswer(W[0], false, { picked: W[1] });
    expect(getState().confusions?.[W[0]]?.[W[1]]).toBe(1);
  });
});

describe('stille Bewertung über die Antwortzeit', () => {
  const withSamples = (kind: string) => ({ ...getState(), rtSamples: { [kind]: Array(10).fill(3000) } });
  it('schnell = leicht, langsam = schwer, sonst gut', () => {
    const s = withSamples('mc:meaning');
    expect(gradeFromTime(s, true, { ms: 1500, kind: 'mc:meaning' })).toBe(3);
    expect(gradeFromTime(s, true, { ms: 6000, kind: 'mc:meaning' })).toBe(1);
    expect(gradeFromTime(s, true, { ms: 3000, kind: 'mc:meaning' })).toBe(2);
    expect(gradeFromTime(s, false, { ms: 1500, kind: 'mc:meaning' })).toBe(0);
  });
  it('Hören wird nicht nach Zeit bewertet', () => {
    expect(gradeFromTime(withSamples('mc:listen'), true, { ms: 500, kind: 'mc:listen' })).toBe(2);
  });
  it('zu wenige Vergleichswerte: gut', () => {
    expect(gradeFromTime(getState(), true, { ms: 100, kind: 'fill' })).toBe(2);
  });
});

describe('Karteikarten', () => {
  it('nicht fällige Karte: nur Statistik, aber im Verlauf', () => {
    const card = reviewCard(NOW, 10, -5);
    setState((s) => ({ ...s, srs: { [W[2]]: card } }));
    gradeCard(W[2], 3);
    expect(getState().srs[W[2]].due).toBe(card.due);
    expect(getState().revlog!.at(-1)![4]).toBe('flash');
  });
  it('„Nochmal“ wirkt immer', () => {
    setState((s) => ({ ...s, srs: { [W[2]]: reviewCard(NOW, 10, -5) } }));
    gradeCard(W[2], 0);
    expect(getState().srs[W[2]].lapses).toBe(1);
  });
});

describe('FSRS', () => {
  it('alte SM-2-Karte: Abrufwahrscheinlichkeit am Fälligkeitstag um 90 %', () => {
    const r = retrievability(reviewCard(NOW, 20, 0));
    expect(r).toBeGreaterThan(0.85);
    expect(r).toBeLessThan(0.95);
  });
  it('richtig nach Vergessen: am nächsten Morgen statt in 10 Minuten', () => {
    introduceWords([W[3]]);
    recordAnswer(W[3], false, {});
    settleWord(W[3]);
    expect(getState().srs[W[3]].due).toBe(dayStart(NOW, 1));
  });
  it('„leicht“ gibt ein längeres Intervall als „schwer“', () => {
    const c = reviewCard(NOW, 10, 0);
    expect(schedule(c, 3, NOW).ivl).toBeGreaterThan(schedule(c, 1, NOW).ivl);
  });
});

describe('Lastenausgleich', () => {
  it('wählt im Fenster den Tag mit den wenigsten fälligen Wörtern', () => {
    const srs: Record<string, ReturnType<typeof reviewCard>> = {};
    // Tag 20 ist voll, Tag 21 leer
    for (let i = 0; i < 10; i++) srs['a' + i] = { ...reviewCard(NOW, 5), due: dayStart(NOW, 20) + 3600e3 };
    const ivl = balancedInterval(20, NOW, srs);
    expect(ivl).not.toBe(20);
    expect(Math.abs(ivl - 20)).toBeLessThanOrEqual(2);
  });
  it('kurze Intervalle bleiben unverändert', () => {
    expect(balancedInterval(2, NOW, {})).toBe(2);
  });
  void DAY;
});
