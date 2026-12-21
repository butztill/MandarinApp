const MARKS: Record<string, string> = {
  a: 'āáǎà',
  e: 'ēéěè',
  i: 'īíǐì',
  o: 'ōóǒò',
  u: 'ūúǔù',
  ü: 'ǖǘǚǜ',
};
const MARK_INFO: Record<string, [string, number]> = {};
for (const [base, m] of Object.entries(MARKS)) {
  [...m].forEach((ch, i) => {
    MARK_INFO[ch] = [base, i + 1];
    MARK_INFO[ch.toUpperCase()] = [base.toUpperCase(), i + 1];
  });
}

export function toneOf(syl: string): number {
  for (const ch of syl) if (MARK_INFO[ch]) return MARK_INFO[ch][1];
  return 5;
}

export function stripTones(s: string): string {
  return [...s].map((c) => (MARK_INFO[c] ? MARK_INFO[c][0] : c)).join('');
}

/** Ton auf eine Silbe setzen (Standardregeln für die Position des Tonzeichens) */
export function applyTone(syl: string, tone: number): string {
  const plain = stripTones(syl).replace(/v/g, 'ü').replace(/V/g, 'Ü');
  if (tone < 1 || tone > 4) return plain;
  const low = plain.toLowerCase();
  let idx = -1;
  if (low.includes('a')) idx = low.indexOf('a');
  else if (low.includes('e')) idx = low.indexOf('e');
  else if (low.includes('ou')) idx = low.indexOf('o');
  else for (let i = low.length - 1; i >= 0; i--) if ('aeiouü'.includes(low[i])) { idx = i; break; }
  if (idx < 0) return plain;
  const ch = plain[idx];
  const base = ch.toLowerCase();
  let mark = MARKS[base]?.[tone - 1];
  if (!mark) return plain;
  if (ch !== base) mark = mark.toUpperCase();
  return plain.slice(0, idx) + mark + plain.slice(idx + 1);
}

/** Zerlegt einen Pinyin-String (ohne Leerzeichen) in Silben – heuristisch für Vergleiche */
export function normalizePinyin(s: string): string {
  return s
    .toLowerCase()
    .replace(/[’'`·\s\-]/g, '')
    .replace(/u:/g, 'ü')
    .replace(/v/g, 'ü');
}

/** Wandelt Zahlen-Pinyin (ni3hao3) in Tonzeichen um */
export function numericToMarks(input: string): string {
  return input.replace(/([a-züv:]+)([1-5])/gi, (_m, syl: string, t: string) => applyTone(syl.replace(/u:/g, 'ü'), Number(t)));
}

/** Prüft eine Pinyin-Eingabe. Liefert 'exact' | 'tones' (nur Töne falsch/fehlen) | 'wrong' */
export function checkPinyin(input: string, syllables: string[]): 'exact' | 'tones' | 'wrong' {
  const target = normalizePinyin(syllables.join(''));
  const converted = normalizePinyin(numericToMarks(input.trim()));
  if (converted === target) return 'exact';
  // ohne Neutralton-Unterschiede: Silben mit Ton 5 dürfen beliebig sein → wir vergleichen tonlos
  if (stripTones(converted) === stripTones(target)) return 'tones';
  return 'wrong';
}

/** Silben zusammenschreiben wie im Wörterbuch: vor a, e, o im Wortinneren steht ein Apostroph (nǚ'ér) */
export function joinSyllables(syllables: string[]): string {
  return syllables.map((s, i) => (i > 0 && /^[aeoāáǎàēéěèōóǒò]/i.test(s) ? "'" + s : s)).join('');
}

/** Falsche Tonvarianten eines Wortes für Multiple-Choice */
export function toneVariants(syllables: string[], count = 3): string[] {
  const results = new Set<string>();
  const orig = joinSyllables(syllables);
  let guard = 0;
  while (results.size < count && guard++ < 60) {
    const changed = syllables.map((s) => {
      if (Math.random() < 0.6 || syllables.length === 1) {
        const t = toneOf(s);
        let nt = 1 + Math.floor(Math.random() * 4);
        if (nt === t) nt = (nt % 4) + 1;
        return applyTone(s, nt);
      }
      return s;
    });
    const joined = joinSyllables(changed);
    if (joined !== orig) results.add(joined);
  }
  return [...results];
}

export const TONE_NAMES = ['', '1. Ton – hoch, gleichbleibend', '2. Ton – steigend', '3. Ton – fallend-steigend', '4. Ton – fallend', 'neutraler Ton'];
export const TONE_COLORS = ['', 'var(--tone1)', 'var(--tone2)', 'var(--tone3)', 'var(--tone4)', 'var(--tone5)'];

/** Silben eines zusammengeschriebenen Pinyin-Tokens grob trennen (für die Tonfarben) */
export function splitSyllables(p: string): string[] {
  if (!p) return [];
  const re = /(?:[bpmfdtnlgkhjqxrzcsyw]|zh|ch|sh)?(?:[aāáǎàeēéěèiīíǐìoōóǒòuūúǔùüǖǘǚǜ]+)(?:ng|n(?![aāáǎàeēéěèiīíǐìoōóǒòuūúǔùüǖǘǚǜ])|r(?![aāáǎàeēéěèiīíǐìoōóǒòuūúǔùüǖǘǚǜ]))?/gi;
  const out = p.replace(/'/g, ' ').match(re);
  return out && out.join('').length === p.replace(/['\s]/g, '').length ? out : [p];
}
