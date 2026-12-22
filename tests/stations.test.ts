import { beforeEach, describe, expect, it } from 'vitest';
import { LEVELS, MISSIONS, UNITS, getUnit, missionOf } from '../src/data';
import { applyPlacement, isExtra, itemUnlocked, nextItem, unitItems, unitProgress } from '../src/lib/progress';
import { getState, markLesson, markTipSeen, markTried, setState } from '../src/lib/store';
import { BLITZ_MS, blitzQuestions, blitzStars, hitDamage } from '../src/lib/blitz';
import { certificateSvg } from '../src/lib/certificate';
import { clearState } from './helpers';

const item = (unit: string, kind: string) => unitItems(getUnit(unit)!).find((i) => i.kind === kind)!;
const finishUnit = (id: string) => unitItems(getUnit(id)!).filter((i) => !isExtra(i)).forEach((i) => markLesson(i.id, 3));

beforeEach(() => {
  clearState();
  setState((s) => ({ ...s, exams: {}, seenTips: {} }));
});

describe('Extra-Stationen im Pfad', () => {
  it('jede Stufe hat vier Missionen, Blitzrunden und am Ende genau eine Prüfung', () => {
    for (const l of LEVELS) {
      const items = l.units.map((u) => unitItems(getUnit(u)!));
      expect(items.flat().filter((i) => i.kind === 'mission')).toHaveLength(4);
      expect(items.flat().filter((i) => i.kind === 'blitz').length).toBeGreaterThanOrEqual(3);
      expect(items.flat().filter((i) => i.kind === 'exam')).toHaveLength(1);
      expect(items[items.length - 1].at(-1)!.kind).toBe('exam');
    }
  });

  it('Extras zählen nicht zum Fortschritt und sperren den Test nicht', () => {
    finishUnit('h1u2');
    const p = unitProgress(getState(), getUnit('h1u2')!);
    expect(p.done).toBe(p.total);
  });

  it('nach dem Dialog kommt die Mission, nach dem Test der dritten Einheit die Blitzrunde', () => {
    finishUnit('h1u1');
    unitItems(getUnit('h1u2')!).filter((i) => !isExtra(i) && i.kind !== 'test').forEach((i) => markLesson(i.id, 3));
    expect(nextItem(getState())!.item.id).toBe('h1u2-mission');
    markLesson('h1u2-mission', 3);
    expect(nextItem(getState())!.item.id).toBe('h1u2-test');
    markLesson('h1u2-test', 3);
    finishUnit('h1u3');
    expect(itemUnlocked(getState(), getUnit('h1u3')!, item('h1u3', 'blitz'))).toBe(true);
    expect(nextItem(getState())!.item.id).toBe('h1u3-blitz');
  });

  it('verlorene oder verschobene Stationen halten den Kurs nicht auf', () => {
    ['h1u1', 'h1u2', 'h1u3'].forEach(finishUnit);
    markTried('h1u3-blitz');
    expect(getState().lessons['h1u3-blitz'].done).toBe(false);
    expect(nextItem(getState())!.unit.id).toBe('h1u4');
    setState((s) => ({ ...s, lessons: Object.fromEntries(Object.entries(s.lessons).filter(([k]) => k !== 'h1u3-blitz')) }));
    markTipSeen('h1u3-blitz');
    expect(nextItem(getState())!.unit.id).toBe('h1u4');
  });

  it('wer schon weiter ist, wird nicht zurückgeschickt', () => {
    ['h1u1', 'h1u2', 'h1u3'].forEach(finishUnit);
    markLesson(getUnit('h1u4')!.lessons[0].id, 3);
    expect(nextItem(getState())!.unit.id).toBe('h1u4');
  });

  it('Einstufung überspringt Extras, ohne sie als geschafft zu markieren', () => {
    applyPlacement('h2u1');
    expect(nextItem(getState())!.unit.id).toBe('h2u1');
    expect(getState().lessons['h1u2-mission']).toBeUndefined();
    expect(getState().lessons['exam-1']).toBeUndefined();
  });

  it('nach der letzten Einheit einer Stufe folgt die Prüfung, auch nach einem Fehlversuch geht es weiter', () => {
    LEVELS[0].units.forEach(finishUnit);
    expect(nextItem(getState())!.item.id).toBe('exam-1');
    setState((s) => ({ ...s, exams: { 1: { best: 0.4, last: 0.4, date: 1, passed: false } } }));
    expect(nextItem(getState())!.unit.id).toBe('h2u1');
  });
});

describe('Anfang des Kurses', () => {
  it('erst Pinyin, dann die ersten Wörter, dann Bausteine', () => {
    const first = getUnit('h1u1')!.lessons[0].id;
    expect(nextItem(getState())!.item.id).toBe('h1u1-basics');
    markLesson('h1u1-basics', 3);
    expect(nextItem(getState())!.item.id).toBe(first);
    markLesson(first, 3);
    expect(nextItem(getState())!.item.id).toBe('h1u1-bausteine');
  });

  it('die Abschlussprüfung darf man jederzeit versuchen, vorgeschlagen wird sie erst am Ende', () => {
    const last = getUnit(LEVELS[1].units.at(-1)!)!;
    expect(itemUnlocked(getState(), last, item(last.id, 'exam'))).toBe(true);
    LEVELS[0].units.slice(0, -1).forEach(finishUnit);
    expect(nextItem(getState())!.item.kind).not.toBe('exam');
  });
});

describe('Rollen-Missionen', () => {
  it('jeder Schritt hat genau eine passende Antwort und Hinweise zu den anderen', () => {
    for (const m of MISSIONS) {
      expect(missionOf(m.unit)).toBe(m);
      expect(m.goals.length).toBeGreaterThan(0);
      m.turns.slice(0, -1).forEach((t) => {
        expect(t.options.filter((o) => o.ok)).toHaveLength(1);
        expect(t.options.filter((o) => !o.ok).every((o) => o.hint)).toBe(true);
      });
      expect(m.turns.at(-1)!.options).toHaveLength(0);
    }
  });
});

describe('Blitzrunde', () => {
  it('fragt nur Wörter aus dem bisherigen Kurs, stumm und mit richtiger Antwort', () => {
    for (const u of UNITS.filter((x) => unitItems(x).some((i) => i.kind === 'blitz'))) {
      const known = new Set(UNITS.slice(0, UNITS.indexOf(u) + 1).flatMap((x) => x.words));
      const qs = blitzQuestions(u.id);
      expect(qs.length).toBeGreaterThanOrEqual(20);
      for (const q of qs) {
        expect(known.has(q.word)).toBe(true);
        expect(q.options).toHaveLength(4);
        expect(q.options).toContain(q.answer);
        expect(['meaning', 'hanzi']).toContain(q.mode);
      }
    }
  });
  it('Serien treffen doppelt, schnelle Siege geben mehr Sterne', () => {
    expect([1, 3, 4, 9].map(hitDamage)).toEqual([1, 1, 2, 2]);
    expect([BLITZ_MS / 2, 10_000, 100].map(blitzStars)).toEqual([3, 2, 1]);
  });
});

describe('Urkunde', () => {
  it('maskiert den Namen', () => {
    const svg = certificateSvg({ level: 1, name: '<b>&"', best: 0.8, at: 0, words: 163 });
    expect(svg).not.toContain('<b>');
    expect(svg).toContain('HSK 1');
  });
});
