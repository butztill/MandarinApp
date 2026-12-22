import { describe, expect, it } from 'vitest';
import { toneFromSwipe, type Point } from '../src/lib/toneSwipe';

/** Linie durch die Eckpunkte, mit Zwischenpunkten wie beim echten Wischen */
const line = (...c: [number, number][]): Point[] =>
  c.flatMap(([x, y], i) => {
    const [nx, ny] = c[i + 1] ?? [x, y];
    return Array.from({ length: i < c.length - 1 ? 10 : 1 }, (_, k) => ({ x: x + ((nx - x) * k) / 10, y: y + ((ny - y) * k) / 10 }));
  });

describe('Töne zeichnen', () => {
  const shapes: [string, number | null, Point[]][] = [
    ['waagerecht', 1, line([20, 50], [150, 54])],
    ['steigend', 2, line([20, 90], [100, 30])],
    ['runter und hoch', 3, line([20, 30], [60, 90], [110, 25])],
    ['fallend', 4, line([20, 30], [100, 90])],
    ['hoch und runter', null, line([20, 90], [60, 30], [100, 90])],
  ];
  it.each(shapes)('%s: gleiche Form, gleicher Ton, egal wo man anfängt', (_name, tone, pts) => {
    expect(toneFromSwipe(pts)).toBe(tone);
    expect(toneFromSwipe([...pts].reverse())).toBe(tone);
  });

  it('erkennt den von rechts oben gezogenen 2. Ton mit Häkchen am Ende', () => {
    expect(toneFromSwipe(line([200, 26], [165, 45], [140, 62], [115, 80], [112, 92]))).toBe(2);
  });

  it('nimmt bei fast senkrechten Strichen die Zeichenrichtung', () => {
    expect(toneFromSwipe(line([60, 20], [50, 100]))).toBe(4);
    expect(toneFromSwipe(line([60, 20], [70, 100]))).toBe(4);
    expect(toneFromSwipe(line([60, 100], [50, 20]))).toBe(2);
    expect(toneFromSwipe(line([60, 100], [70, 20]))).toBe(2);
  });

  it('wertet einen kurzen Tipp als neutralen Ton', () => {
    expect(toneFromSwipe([{ x: 50, y: 50 }, { x: 53, y: 51 }])).toBe(5);
  });
});
