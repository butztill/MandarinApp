import { describe, expect, it } from 'vitest';
import { mergeData, toSyncData } from '../src/lib/sync';
import { addXp, dayKey, getState, setState, type SrsCard } from '../src/lib/store';

const base = () => toSyncData(getState());
const card = (last: number, reps = 1): SrsCard => ({ due: last + 1e6, ivl: 1, ease: 2.5, reps, lapses: 0, seen: 1, correct: 1, wrong: 0, last });

describe('Sync-Zusammenführung', () => {
  it('neuere Karte gewinnt, Karten von beiden Geräten bleiben', () => {
    const b = base();
    const a = { ...b, srs: { 你: card(100), 好: card(50) } };
    const r = { ...b, srs: { 你: card(200, 2), 们: card(10) } };
    const m = mergeData(b, a, r);
    expect(m.srs.你.last).toBe(200);
    expect(Object.keys(m.srs).sort()).toEqual(['们', '你', '好'].sort());
  });

  it('auf einem Gerät gelöscht bleibt gelöscht', () => {
    const b = { ...base(), favorites: { 你: 1, 好: 1 } };
    const a = { ...b, favorites: { 你: 1 } };
    const r = { ...b, favorites: { 你: 1, 好: 1 } };
    expect(Object.keys(mergeData(b, a, r).favorites)).toEqual(['你']);
  });

  it('ohne gemeinsame Basis wird vereinigt', () => {
    const b = base();
    const a = { ...b, favorites: { 你: 1 } };
    const r = { ...b, favorites: { 好: 1 } };
    expect(Object.keys(mergeData(null, a, r).favorites).sort()).toEqual(['你', '好'].sort());
  });

  it('XP: Zuwächse beider Geräte werden addiert', () => {
    const b = { ...base(), xp: 100 };
    expect(mergeData(b, { ...b, xp: 130 }, { ...b, xp: 150 }).xp).toBe(180);
  });

  it('Lernzeit: Zuwächse werden addiert, auch wenn ein Gerät sie noch nicht kennt', () => {
    const b = { ...base(), dailySec: { d: 60 } };
    expect(mergeData(b, { ...b, dailySec: { d: 100 } }, { ...b, dailySec: { d: 90 } }).dailySec).toEqual({ d: 130 });
    expect(mergeData(null, { ...b }, { ...b, dailySec: undefined }).dailySec).toEqual({ d: 60 });
  });

  it('eine offen gelassene Übung füllt das Tagesziel nicht', () => {
    setState((s) => ({ ...s, dailySec: {} }));
    addXp(5, 8 * 3600, 4, 4);
    expect(getState().dailySec![dayKey()]).toBe(300);
  });

  it('Bewertungsverlauf ohne Doppelte, nach Zeit sortiert', () => {
    const b = base();
    const a = { ...b, revlog: [[1, '你', 2, 100, 'x'], [3, '好', 2, 100, 'x']] as [number, string, number, number, string][] };
    const r = { ...b, revlog: [[1, '你', 2, 100, 'x'], [2, '们', 0, 100, 'x']] as [number, string, number, number, string][] };
    expect(mergeData(b, a, r).revlog!.map((e) => e[0])).toEqual([1, 2, 3]);
  });
});
