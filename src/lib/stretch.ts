/**
 * Aufnahme langsamer machen, ohne die Tonhöhe zu ändern (WSOLA): kurze Fenster überlappend
 * aneinandersetzen, jedes an der Stelle, die am besten zum Vorgänger passt.
 * `rate` 0.7 heißt: 70 % der Geschwindigkeit, also rund 1,43-mal so lang.
 */
export function timeStretch(x: Float32Array, sampleRate: number, rate: number): Float32Array {
  const hop = Math.round(sampleRate * 0.015);
  const win = hop * 2;
  const search = Math.round(sampleRate * 0.008);
  if (rate === 1 || x.length < win + search) return x;
  const len = Math.round(x.length / rate);
  const out = new Float32Array(len + win);
  const at = (i: number) => (i >= 0 && i < x.length ? x[i] : 0);
  let prev = 0;
  for (let i = 0; i < hop; i++) out[i] = x[i];
  for (let start = 0; start < len; start += hop) {
    const target = Math.round(start * rate);
    let pos = target;
    if (start > 0) {
      // Fortsetzung des vorigen Fensters suchen: höchste normierte Übereinstimmung
      let best = -Infinity;
      for (let p = target - search; p <= target + search; p++) {
        let dot = 0;
        let energy = 1e-9;
        for (let i = 0; i < hop; i += 2) {
          const b = at(p + i);
          dot += at(prev + hop + i) * b;
          energy += b * b;
        }
        const score = dot / Math.sqrt(energy);
        if (score > best) {
          best = score;
          pos = p;
        }
      }
    }
    for (let i = 0; i < win; i++) {
      // Hann-Fenster mit halber Überlappung ergibt in Summe 1; der Anfang wird nicht eingeblendet
      const w = start === 0 && i < hop ? 0 : 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / win);
      out[start + i] += w * at(pos + i);
    }
    prev = pos;
  }
  return out.slice(0, len);
}
