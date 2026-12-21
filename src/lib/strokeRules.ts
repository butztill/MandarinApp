// Strichfolge-Regeln: Erklärtexte und eine Abschätzung, welche Regel bei einem bestimmten Strich greift.
// Die Abschätzung arbeitet mit der Geometrie der Strich-Mittellinien (Make-Me-a-Hanzi-Daten, y zeigt nach oben).

export type RuleId = 'start' | 'top' | 'left' | 'hv' | 'piena' | 'middle' | 'outside' | 'close' | 'crosslast' | 'dotlast' | 'wrap';

export interface StrokeRule {
  id: RuleId;
  title: string;
  short: string;
  text: string;
  example: string;
}

export const STROKE_RULES: StrokeRule[] = [
  { id: 'top', title: 'Oben vor unten', short: 'oben vor unten', text: 'Was weiter oben liegt, wird zuerst geschrieben.', example: '三' },
  { id: 'left', title: 'Links vor rechts', short: 'links vor rechts', text: 'Was weiter links liegt, kommt zuerst, auch bei ganzen Zeichenteilen: in 你 erst 亻, dann 尔.', example: '川' },
  { id: 'hv', title: 'Waagerecht vor senkrecht', short: 'waagerecht vor senkrecht', text: 'Kreuzen sich zwei Striche, kommt meist zuerst der waagerechte, dann der senkrechte.', example: '十' },
  { id: 'piena', title: 'Links-fallend vor rechts-fallend', short: 'erst nach links, dann nach rechts fallend', text: 'Der nach links unten fallende Strich (丿) kommt vor dem nach rechts unten fallenden (㇏).', example: '人' },
  { id: 'middle', title: 'Mitte vor den Seiten', short: 'Mitte vor den Seiten', text: 'Ist ein Zeichen symmetrisch, kommt zuerst der mittlere Strich, dann links, dann rechts.', example: '小' },
  { id: 'outside', title: 'Außen vor innen', short: 'außen vor innen', text: 'Erst der Rahmen (links und oben/rechts), dann das, was hineinkommt.', example: '月' },
  { id: 'close', title: 'Erst hinein, dann zumachen', short: 'erst das Innere, dann den Kasten unten schließen', text: 'Bei einem geschlossenen Kasten wird der untere Strich erst ganz am Schluss gezogen, wenn das Innere fertig ist.', example: '国' },
  { id: 'crosslast', title: 'Durchkreuzender Strich zuletzt', short: 'Strich, der alles durchkreuzt, kommt zuletzt', text: 'Ein langer Strich, der durch das ganze Zeichen geht, wird als letzter geschrieben.', example: '中' },
  { id: 'dotlast', title: 'Punkt oben rechts zuletzt', short: 'kleiner Punkt oben rechts kommt zuletzt', text: 'Ein kleiner Punkt oben rechts (wie bei 我 oder 书) ist meist der letzte Strich.', example: '我' },
  { id: 'wrap', title: '辶 kommt zum Schluss', short: 'Teil, der unten links herumgeht (辶), kommt zuletzt', text: 'Umschließt ein Teil das Zeichen von links unten (辶, 廴), wird er erst nach dem Rest geschrieben.', example: '这' },
];

export const RULE_BY_ID = Object.fromEntries(STROKE_RULES.map((r) => [r.id, r])) as Record<RuleId, StrokeRule>;

type Pt = [number, number];
interface Info {
  pts: Pt[];
  sx: number; sy: number; ex: number; ey: number;
  minX: number; maxX: number; minY: number; maxY: number;
  cx: number; cy: number; w: number; h: number;
  len: number;
  kind: 'dot' | 'h' | 'v' | 'pie' | 'na' | 'frame' | 'other';
}

function info(pts: Pt[]): Info {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const [sx, sy] = pts[0];
  const [ex, ey] = pts[pts.length - 1];
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  let len = 0;
  for (let i = 1; i < pts.length; i++) len += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  const dx = ex - sx, dy = ey - sy;
  const w = maxX - minX, h = maxY - minY;
  let kind: Info['kind'] = 'other';
  // Ecke oben rechts (größtes x+y): erst nach rechts, dann nach unten → 横折, also ein Rahmen
  let corner = pts[0];
  for (const p of pts) if (p[0] + p[1] > corner[0] + corner[1]) corner = p;
  if (len < 170) kind = 'dot';
  else if (corner[0] - sx > 150 && Math.abs(corner[1] - sy) < 120 && corner[1] - ey > 150) kind = 'frame';
  else if (Math.abs(dx) > 2.2 * Math.abs(dy) && dx > 0) kind = 'h';
  else if (Math.abs(dy) > 2.2 * Math.abs(dx) && dy < 0) kind = 'v';
  else if (dx < 0 && dy < 0) kind = 'pie';
  else if (dx > 0 && dy < 0) kind = 'na';
  return { pts, sx, sy, ex, ey, minX, maxX, minY, maxY, cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, w, h, len, kind };
}

function segCross(a: Pt, b: Pt, c: Pt, d: Pt) {
  const o = (p: Pt, q: Pt, r: Pt) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0;
}

function crosses(a: Info, b: Info) {
  for (let i = 1; i < a.pts.length; i++) for (let j = 1; j < b.pts.length; j++) if (segCross(a.pts[i - 1], a.pts[i], b.pts[j - 1], b.pts[j])) return true;
  return false;
}

const inside = (p: Info, frame: Info, m = 20) => p.cx > frame.minX + m && p.cx < frame.maxX - m && p.cy > frame.minY + m && p.cy < frame.maxY - m;

/** Welche Regel erklärt am besten, warum Strich k (0-basiert) gerade jetzt dran ist? */
export function ruleForStroke(medians: Pt[][], k: number): RuleId | null {
  const S = medians.map(info);
  const n = S.length;
  const s = S[k];
  if (!s) return null;
  if (k === 0) return 'start';
  const minX = Math.min(...S.map((x) => x.minX)), maxX = Math.max(...S.map((x) => x.maxX));
  const minY = Math.min(...S.map((x) => x.minY)), maxY = Math.max(...S.map((x) => x.maxY));
  const W = Math.max(1, maxX - minX), H = Math.max(1, maxY - minY);
  const prev = S[k - 1];
  const before = S.slice(0, k);
  const last = k === n - 1;

  // 辶 / 廴: breiter Bogen unten links, als letzter Strich
  if (last && n >= 4 && s.w > 0.55 * W && s.minY < minY + 0.2 * H && s.sx < minX + 0.15 * W) {
    const leftPart = before.filter((b) => b.maxX < minX + 0.35 * W).length;
    const rightPart = before.filter((b) => b.minX > minX + 0.35 * W).length;
    if (leftPart >= 2 && rightPart >= 2) return 'wrap';
  }
  // Kleiner Punkt oben rechts zum Schluss
  if (last && n >= 3 && s.kind === 'dot' && s.cx > minX + 0.6 * W && s.cy > minY + 0.6 * H) return 'dotlast';
  // Langer Strich durch alles, zum Schluss
  if (last && n >= 3 && ((s.kind === 'v' && s.h > 0.7 * H) || (s.kind === 'h' && s.w > 0.7 * W)) && before.filter((b) => crosses(s, b)).length >= 2) return 'crosslast';
  // Kasten unten schließen
  if (s.kind === 'h' && k >= 3) {
    for (let j = 0; j < k - 1; j++) {
      const f = S[j];
      if (f.kind === 'frame' && Math.abs(s.cy - f.minY) < 120 && s.cx > f.minX && s.cx < f.maxX && S.slice(j + 1, k).some((m) => inside(m, f))) return 'close';
    }
  }
  // Außen vor innen
  if (before.some((f) => f.kind === 'frame' && f.w > 0.3 * W && f.h > 0.3 * H && inside(s, f))) return 'outside';
  // Mitte vor den Seiten
  if (prev.h > 0.6 * H && prev.w < 0.35 * W && Math.abs(prev.cx - (minX + W / 2)) < 0.12 * W && s.cx < prev.cx - 60) {
    if (S.slice(k + 1).some((r) => r.cx > prev.cx + 60 && Math.abs(r.cy - s.cy) < 0.35 * H)) return 'middle';
  }
  // Waagerecht vor senkrecht
  if (s.kind === 'v' && before.some((b) => b.kind === 'h' && crosses(s, b))) return 'hv';
  // Links-fallend vor rechts-fallend
  if (s.kind === 'na' && prev.kind === 'pie') return 'piena';
  // Oben vor unten / links vor rechts
  const lower = prev.cy - s.cy;
  const right = s.cx - prev.cx;
  if (lower > 60 && lower >= right) return 'top';
  if (right > 60) return 'left';
  if (lower > 60) return 'top';
  return null;
}

export function ruleHint(medians: Pt[][], k: number): string | null {
  const id = ruleForStroke(medians, k);
  if (!id) return null;
  if (id === 'start') return 'Der erste Strich: man fängt oben bzw. links an.';
  return 'Regel: ' + RULE_BY_ID[id].short + '.';
}
