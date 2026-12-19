// Welche Silben (Grundsilbe + Ton) braucht der Kurs, und welches Zeichen spricht sie? → sylmap.json
const fs = require('fs');
const root = process.argv[2] || '../..';
const W = require(`${root}/src/data/generated/words.json`); const words = W.words || W;
const C = require(`${root}/src/data/generated/chars.json`); const chars = C.chars || C;
const MARK = { ā: ['a', 1], á: ['a', 2], ǎ: ['a', 3], à: ['a', 4], ē: ['e', 1], é: ['e', 2], ě: ['e', 3], è: ['e', 4], ī: ['i', 1], í: ['i', 2], ǐ: ['i', 3], ì: ['i', 4], ō: ['o', 1], ó: ['o', 2], ǒ: ['o', 3], ò: ['o', 4], ū: ['u', 1], ú: ['u', 2], ǔ: ['u', 3], ù: ['u', 4], ǖ: ['ü', 1], ǘ: ['ü', 2], ǚ: ['ü', 3], ǜ: ['ü', 4] };
const base = (s) => [...s.toLowerCase()].map((c) => (MARK[c] ? MARK[c][0] : c)).join('').replace(/ü/g, 'v');
const bases = new Set();
for (const x of Object.values(words)) for (const y of x.s) { const b = base(y); if (/^[a-z]+$/.test(b)) bases.add(b); }
const lex = {};
for (const line of fs.readFileSync('matcha-icefall-zh-baker/lexicon.txt', 'utf8').split('\n')) {
  const parts = line.split(' ');
  if (parts.length === 2 && [...parts[0]].length === 1) (lex[parts[1]] ||= []).push(parts[0]);
}
const known = new Set(Object.keys(chars)); const out = {};
for (const b of bases) for (const t of [1, 2, 3, 4]) { const c = lex[b + t]; if (c) out[b + t] = c.find((x) => known.has(x)) || c[0]; }
fs.writeFileSync('sylmap.json', JSON.stringify(out));
console.log('Grundsilben', bases.size, 'Silben mit Zeichen', Object.keys(out).length);
