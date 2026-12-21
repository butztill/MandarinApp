import { CHARS, WORD_LIST, WORDS } from '../data';
import type { SrsCard } from './store';

/**
 * Gedächtnis-Himmel: Jedes Zeichen aus HSK 1–4 hat einen festen Platz im Raum.
 * Gelernte Zeichen leuchten so hell, wie gut sie gerade sitzen; Wörter verbinden ihre Zeichen zu Sternbildern.
 * Die Anordnung hängt nur von den Kursdaten ab, nicht vom Lernstand: Ein Stern bleibt immer an seinem Ort.
 */

const DAY = 86400000;
/** FSRS-6-Vergessenskurve mit den Standardwerten von ts-fsrs (w[20]); bei t = S ergibt sie 90 % */
const DECAY = 0.1542;
const FACTOR = Math.pow(0.9, -1 / DECAY) - 1;

/** Wahrscheinlichkeit, dass ein Wort gerade noch sitzt (0..1), wie FSRS sie rechnet */
export function recall(card: (SrsCard & { s?: number; rev?: number; fi?: number }) | undefined, now = Date.now()): number {
  // s/rev/fi setzt der FSRS-Plan; ältere Karten haben nur das SM-2-Intervall
  if (!card) return 0;
  let s: number;
  let rev: number;
  if (card.s !== undefined && card.rev !== undefined && card.fi === card.ivl) {
    s = card.s;
    rev = card.rev;
  } else {
    // SM-2-Karten: Das Intervall zielt auf ~90 % und entspricht so ungefähr der Stabilität
    s = Math.max(0.4, card.ivl);
    rev = card.ivl > 0 ? card.due - card.ivl * DAY : card.last;
  }
  const t = Math.max(0, now - Math.min(rev, now)) / DAY;
  return Math.pow(1 + FACTOR * (t / s), -DECAY);
}

export interface SkyLayout {
  chars: string[];
  index: Map<string, number>;
  /** x,y,z je Zeichen */
  pos: Float32Array;
  level: Uint8Array;
  /** wie viele Kurswörter das Zeichen enthalten (Größe des Sterns) */
  weight: Float32Array;
}

let layoutCache: SkyLayout | null = null;

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Radius der Kugelschale einer HSK-Stufe */
export const shellRadius = (level: number) => 0.75 + 0.42 * (Math.max(1, Math.min(4, level)) - 1);

const isHan = (c: string) => /\p{Script=Han}/u.test(c);

/** Feste Anordnung aller Kurszeichen; wird einmal berechnet (rund 10 ms) */
export function skyLayout(): SkyLayout {
  if (layoutCache) return layoutCache;
  const rand = rng(8102);
  const set = new Set<string>();
  for (const w of WORD_LIST) for (const c of w.h) if (isHan(c)) set.add(c);
  const chars = [...set].sort((a, b) => (CHARS[a]?.l ?? 9) - (CHARS[b]?.l ?? 9) || (CHARS[a]?.f ?? 9999) - (CHARS[b]?.f ?? 9999) || (a < b ? -1 : 1));
  const n = chars.length;
  const index = new Map(chars.map((c, i) => [c, i]));
  const level = new Uint8Array(n);
  const weight = new Float32Array(n);
  for (const w of WORD_LIST) for (const c of new Set(w.h)) if (index.has(c)) weight[index.get(c)!] += 1;

  // Familien: Zeichen mit gleichem Radikal (sonst erstem Baustein) liegen als Fleck beieinander
  const famOf = (c: string) => CHARS[c]?.r || CHARS[c]?.z?.[0] || c;
  const famSize = new Map<string, number>();
  chars.forEach((c, i) => {
    level[i] = Math.max(1, Math.min(4, CHARS[c]?.l || 4));
    famSize.set(famOf(c), (famSize.get(famOf(c)) || 0) + 1);
  });
  const famRank = new Map([...famSize.keys()].sort((a, b) => famSize.get(b)! - famSize.get(a)! || (a < b ? -1 : 1)).map((f, k) => [f, k]));

  // Jede HSK-Stufe ist eine eigene Kugelschale (der Himmel wächst nach außen).
  // Gleichmäßige Punkte (Fibonacci-Kugel) in Schlangenlinien sortiert; Zeichen nach Familie darauf verteilt,
  // so bleiben Familien beisammen und kein Fleck wird zu dicht.
  const pos = new Float32Array(n * 3);
  const golden = Math.PI * (3 - Math.sqrt(5));
  for (let L = 1; L <= 4; L++) {
    const ids = chars.map((_, i) => i).filter((i) => level[i] === L);
    const m = ids.length;
    if (!m) continue;
    ids.sort((a, b) => famRank.get(famOf(chars[a]))! - famRank.get(famOf(chars[b]))! || a - b);
    const bands = Math.max(1, Math.round(Math.sqrt(m / 2)));
    const pts = Array.from({ length: m }, (_, k) => {
      const y = 1 - (2 * (k + 0.5)) / m;
      const th = golden * k + L * 0.9;
      const r = Math.sqrt(1 - y * y);
      const lon = Math.atan2(Math.sin(th), Math.cos(th));
      const band = Math.min(bands - 1, Math.floor(((1 - y) / 2) * bands));
      return { x: Math.cos(th) * r, y, z: Math.sin(th) * r, key: band * 10 + (band % 2 ? -lon : lon) / 4 };
    });
    pts.sort((p, q) => p.key - q.key);
    const R = shellRadius(L);
    ids.forEach((i, k) => {
      const p = pts[k];
      const j = 1 + (rand() - 0.5) * 0.05;
      pos[i * 3] = p.x * R * j;
      pos[i * 3 + 1] = p.y * R * j;
      pos[i * 3 + 2] = p.z * R * j;
    });
  }
  layoutCache = { chars, index, pos, level, weight };
  return layoutCache;
}

export interface SkyStar {
  c: string;
  /** Erinnerung 0..1 (bestes Wort mit diesem Zeichen) */
  r: number;
  /** gelernte Wörter mit diesem Zeichen */
  words: string[];
  /** zuletzt geübt (ms) */
  last: number;
  /** wann das erste Wort mit diesem Zeichen neu gelernt wurde (ms, 0 = unbekannt) */
  born: number;
}

export interface SkyState {
  stars: Map<number, SkyStar>;
  /** Linien: Indexpaare und Erinnerung des Wortes */
  links: { a: number; b: number; r: number }[];
  /** Zeichen der nächsten Lektion, die noch nicht leuchten */
  ghosts: number[];
  fading: number;
}

/** Wie der Himmel gerade aussieht */
export function skyState(srs: Record<string, SrsCard>, nextWords: string[], now = Date.now()): SkyState {
  const L = skyLayout();
  const stars = new Map<number, SkyStar>();
  const links: SkyState['links'] = [];
  let fading = 0;
  for (const id in srs) {
    const w = WORDS[id];
    if (!w) continue;
    const r = recall(srs[id], now);
    if (r < 0.8) fading++;
    const idx = [...w.h].map((c) => L.index.get(c)).filter((i): i is number => i !== undefined);
    idx.forEach((i) => {
      const intro = (srs[id] as SrsCard & { intro?: number }).intro || 0;
      const st = stars.get(i) || { c: L.chars[i], r: 0, words: [], last: 0, born: intro };
      st.born = Math.min(st.born, intro);
      st.r = Math.max(st.r, r);
      st.words.push(id);
      st.last = Math.max(st.last, srs[id].last || 0);
      stars.set(i, st);
    });
    for (let k = 1; k < idx.length; k++) if (idx[k] !== idx[k - 1]) links.push({ a: idx[k - 1], b: idx[k], r });
  }
  const ghosts = new Set<number>();
  for (const id of nextWords) {
    const w = WORDS[id];
    if (!w) continue;
    for (const c of w.h) {
      const i = L.index.get(c);
      if (i !== undefined && !stars.has(i)) ghosts.add(i);
    }
  }
  return { stars, links, ghosts: [...ghosts], fading };
}
