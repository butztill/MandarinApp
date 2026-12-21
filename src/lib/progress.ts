import { UNITS, BAUSTEIN_GROUPS, getUnitIndex, type Unit } from '../data';
import { getState, setState, type AppState } from './store';
import { markKnown } from './srs';

export type ItemKind = 'basics' | 'bausteine' | 'lesson' | 'grammar' | 'dialogue' | 'test';
export interface UnitItem {
  id: string;
  kind: ItemKind;
  label: string;
  index: number;
}

export function unitItems(u: Unit): UnitItem[] {
  const items: UnitItem[] = [];
  // Ganz am Anfang: Grundwissen zu Pinyin und Tönen
  if (u.id === 'h1u1') items.push({ id: 'h1u1-basics', kind: 'basics', label: 'Grundlagen: Pinyin & Töne', index: 0 });
  // Zeichen-Bausteine: je eine kurze Lektion am Anfang der ersten HSK-1-Einheiten
  const bg = UNITS.filter((x) => x.level === 1).indexOf(u);
  if (bg >= 0 && bg < BAUSTEIN_GROUPS.length)
    items.push({ id: `${u.id}-bausteine`, kind: 'bausteine', label: `Zeichen-Bausteine ${bg + 1}`, index: items.length });
  u.lessons.forEach((l, i) => items.push({ id: l.id, kind: 'lesson', label: `Lektion ${i + 1}`, index: items.length }));
  if (u.grammar.length) items.push({ id: `${u.id}-grammar`, kind: 'grammar', label: 'Grammatik', index: items.length });
  if (u.dialogues.length) items.push({ id: `${u.id}-dialogue`, kind: 'dialogue', label: 'Dialog', index: items.length });
  items.push({ id: `${u.id}-test`, kind: 'test', label: 'Einheitentest', index: items.length });
  return items;
}

export function isDone(s: AppState, id: string) {
  return !!s.lessons[id]?.done;
}

export function unitComplete(s: AppState, u: Unit) {
  return isDone(s, `${u.id}-test`);
}

export function unitProgress(s: AppState, u: Unit) {
  const items = unitItems(u);
  const done = items.filter((i) => isDone(s, i.id)).length;
  return { done, total: items.length, ratio: done / items.length };
}

export function unitUnlocked(s: AppState, u: Unit) {
  const i = getUnitIndex(u.id);
  if (i <= 0 || s.settings.unlockAll) return true;
  if (unitComplete(s, UNITS[i - 1])) return true;
  return unitItems(u).some((it) => isDone(s, it.id));
}

export function itemUnlocked(s: AppState, u: Unit, item: UnitItem) {
  if (s.settings.unlockAll) return true;
  if (!unitUnlocked(s, u)) return false;
  if (item.kind === 'test') return true; // Test darf man jederzeit versuchen („Abkürzung“)
  if (item.index === 0) return true;
  const items = unitItems(u);
  // Bausteine-Lektionen sind ein Angebot und sperren nichts
  const prev = items.slice(0, item.index).filter((it) => it.kind !== 'bausteine').pop();
  return !prev || isDone(s, prev.id) || isDone(s, item.id);
}

/** Nächstes empfohlenes Element im Kurs */
export function nextItem(s: AppState): { unit: Unit; item: UnitItem } | null {
  for (const u of UNITS) {
    if (!unitUnlocked(s, u)) return null;
    const items = unitItems(u);
    for (const it of items) {
      if (isDone(s, it.id) || !itemUnlocked(s, u, it)) continue;
      // Wer in der Einheit schon weiter ist, wird nicht zur Bausteine-Lektion zurückgeschickt
      if (it.kind === 'bausteine' && items.some((x) => x.index > it.index && isDone(s, x.id))) continue;
      return { unit: u, item: it };
    }
  }
  return null;
}

/** Nach bestandenem Einstufungstest: alle vorherigen Einheiten als erledigt markieren */
export function applyPlacement(targetUnitId: string) {
  const ui = getUnitIndex(targetUnitId);
  const prev = UNITS.slice(0, ui);
  setState((s) => {
    const lessons = { ...s.lessons };
    for (const u of prev)
      for (const it of unitItems(u))
        if (!lessons[it.id]?.done) lessons[it.id] = { done: true, best: 1, count: 0, last: Date.now() };
    return { ...s, lessons };
  });
  markKnown(prev.flatMap((u) => u.words));
}

export function wordsLearnedByLevel(s: AppState) {
  const res: Record<number, { learned: number; mastered: number; total: number }> = {};
  for (const u of UNITS) {
    const r = (res[u.level] ||= { learned: 0, mastered: 0, total: 0 });
    for (const w of u.words) {
      r.total++;
      const c = s.srs[w];
      if (c) {
        r.learned++;
        if (c.ivl >= 21) r.mastered++;
      }
    }
  }
  return res;
}

export function levelComplete(s: AppState, level: number) {
  return UNITS.filter((u) => u.level === level).every((u) => unitComplete(s, u));
}

export function getProgressState() {
  return getState();
}
