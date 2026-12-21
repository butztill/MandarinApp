export type Point = { x: number; y: number };

const TAP = 12; // px: darunter gilt die Berührung als Tipp

/**
 * Erkennt aus einer Wischbewegung den Ton: waagerecht = 1, hoch = 2, runter und wieder hoch = 3,
 * runter = 4, kurzer Tipp = 5 (neutral). null, wenn die Form zu keinem Ton passt.
 */
export function toneFromSwipe(pts: Point[]): number | null {
  if (!pts.length) return null;
  const xs = pts.map((p) => p.x);
  const ys = pts.map((p) => p.y);
  const size = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
  if (size < TAP) return 5;
  const first = pts[0];
  const last = pts[pts.length - 1];
  const low = Math.max(...ys); // Bildschirm: großes y = tief
  const high = Math.min(...ys);
  const min = size * 0.2;
  if (low - first.y > min && low - last.y > min) return 3;
  // erst hoch, dann runter: diesen Ton gibt es nicht
  if (first.y - high > min && last.y - high > min) return null;
  const rise = first.y - last.y;
  const angle = (Math.atan2(rise, Math.abs(last.x - first.x)) * 180) / Math.PI;
  if (Math.hypot(rise, last.x - first.x) < size * 0.4) return null; // Gekringel
  return angle > 17 ? 2 : angle < -17 ? 4 : 1;
}
