import { describe, expect, it } from 'vitest';
import { timeStretch } from '../src/lib/stretch';

const SR = 24000;

/** Grundfrequenz über Nulldurchgänge (reicht für Sinustöne) */
function freq(x: Float32Array, from: number, to: number) {
  let n = 0;
  for (let i = from + 1; i < to; i++) if (x[i - 1] < 0 && x[i] >= 0) n++;
  return (n * SR) / (to - from);
}

describe('timeStretch', () => {
  it('macht länger, lässt Tonhöhe und Lautstärke gleich', () => {
    const x = Float32Array.from({ length: SR }, (_, i) => 0.5 * Math.sin((2 * Math.PI * 220 * i) / SR));
    const y = timeStretch(x, SR, 0.7);
    expect(y.length).toBe(Math.round(SR / 0.7));
    expect(Math.abs(freq(y, 2000, 30000) - 220)).toBeLessThan(4);
    const mid = y.slice(2000, 30000);
    expect(Math.max(...mid)).toBeGreaterThan(0.45);
    expect(Math.max(...mid)).toBeLessThan(0.55);
  });

  it('lässt normale Geschwindigkeit und sehr kurze Aufnahmen unverändert', () => {
    const x = new Float32Array(SR);
    expect(timeStretch(x, SR, 1)).toBe(x);
    const kurz = new Float32Array(100);
    expect(timeStretch(kurz, SR, 0.7)).toBe(kurz);
  });
});
