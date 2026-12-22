import { fileURLToPath } from 'node:url';
// Baut aus content/*.txt + vendor/hsk2-words.json die App-Daten.
// Aufruf: node scripts/build-data.mjs [--strict]
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pinyin } from 'pinyin-pro';

const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'src/data/generated');
const STROKES_OUT = path.join(ROOT, 'public/strokes');
const strict = process.argv.includes('--strict');

const LEVEL_TITLES = {
  1: { title: 'HSK 1', subtitle: 'Einstieg · ca. A1', color: '#2bb673' },
  2: { title: 'HSK 2', subtitle: 'Grundlagen · A1+', color: '#1cb0f6' },
  3: { title: 'HSK 3', subtitle: 'Alltag · A2', color: '#ff9600' },
  4: { title: 'HSK 4', subtitle: 'Selbstständig · B1', color: '#ce82ff' },
};

// ---------- Pinyin-Helfer ----------
const TONE_MARKS = {
  a: 'āáǎàa', e: 'ēéěèe', i: 'īíǐìi', o: 'ōóǒòo', u: 'ūúǔùu', ü: 'ǖǘǚǜü',
};
const MARK_TO = {};
for (const [base, marks] of Object.entries(TONE_MARKS)) {
  [...marks].forEach((m, i) => { if (i < 4) MARK_TO[m] = [base, i + 1]; });
}
function syllTone(s) {
  for (const ch of s) if (MARK_TO[ch]) return MARK_TO[ch][1];
  return 5;
}
function syllBase(s) {
  return [...s.toLowerCase()].map((c) => (MARK_TO[c] ? MARK_TO[c][0] : c)).join('').replace(/ü/g, 'v');
}
function setTone(s, tone) {
  // setzt Ton einer Silbe (mit oder ohne Tonzeichen)
  const plain = [...s].map((c) => (MARK_TO[c] ? MARK_TO[c][0] : c)).join('');
  if (tone === 5) return plain;
  const lower = plain.toLowerCase();
  let idx = -1;
  if (lower.includes('a')) idx = lower.indexOf('a');
  else if (lower.includes('e')) idx = lower.indexOf('e');
  else if (lower.includes('ou')) idx = lower.indexOf('o');
  else {
    for (let i = lower.length - 1; i >= 0; i--) if ('iouü'.includes(lower[i])) { idx = i; break; }
  }
  if (idx < 0) return plain;
  const ch = plain[idx];
  const base = ch.toLowerCase();
  let marked = TONE_MARKS[base][tone - 1];
  if (ch !== base) marked = marked.toUpperCase();
  return plain.slice(0, idx) + marked + plain.slice(idx + 1);
}
const isHan = (c) => /\p{Script=Han}/u.test(c);
const PUNCT = /^[。，、？！：；“”‘’（）《》…—.,?!:;"'()~·-]+$/u;

// ---------- Vokabular laden ----------
const hsk = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor/hsk2-words.json'), 'utf8'));
const hskMap = new Map(hsk.map((e) => [e.s, e]));

function choosePinyin(word) {
  const e = hskMap.get(word);
  const pp = pinyin(word, { toneSandhi: false, type: 'array' });
  if (!e) return { p: pp.join(' '), src: 'pp' };
  const bad = (f) => /^(surname|variant|old variant|used in|abbr\.|see )/i.test(f.m[0] || '');
  const forms = e.f.some((f) => !bad(f)) ? e.f.filter((f) => !bad(f)) : e.f;
  let best = null, bestScore = -1;
  for (const f of forms) {
    const sy = f.p.split(/\s+/);
    if (sy.length !== pp.length) continue;
    let score = 0, ok = true;
    for (let i = 0; i < sy.length; i++) {
      if (syllBase(sy[i]) !== syllBase(pp[i])) { ok = false; break; }
      const t1 = syllTone(sy[i]), t2 = syllTone(pp[i]);
      if (t1 === t2) score += 2;
      else if (t1 === 5 || t2 === 5) score += 1;
      else { ok = false; break; }
    }
    if (ok && f.p === f.p.toLowerCase()) score += 0.5;
    if (ok && score > bestScore) { best = f; bestScore = score; }
  }
  if (best) return { p: best.p, src: 'ds', en: best.m };
  const good = e.f.find((f) => !bad(f)) || e.f[0];
  return { p: pp.join(' '), src: 'pp', en: good.m, alt: e.f.map((f) => f.p).join(' / ') };
}

function joinPinyin(syls) {
  // Silben zu Wort zusammenfügen, mit Apostroph vor a/e/o
  let out = '';
  syls.forEach((s, i) => {
    if (i > 0 && /^[aeoāáǎàēéěèōóǒò]/i.test(s)) out += "'";
    out += s;
  });
  return out;
}

// ---------- Content parsen ----------
const units = [];
const words = new Map(); // id -> word
const glossary = new Map(); // nur-Glossar (X)
const warnings = [];
const errors = [];

const files = fs.readdirSync(path.join(ROOT, 'content')).filter((f) => /^hsk\d\.txt$/.test(f)).sort();
for (const file of files) {
  const level = Number(file.match(/\d/)[0]);
  const lines = fs.readFileSync(path.join(ROOT, 'content', file), 'utf8').split('\n');
  let unit = null, grammar = null, dialogue = null;
  lines.forEach((raw, ln) => {
    const line = raw.replace(/\s+$/, '');
    const where = `${file}:${ln + 1}`;
    if (!line.trim() || line.startsWith('//')) return;
    if (line.startsWith('@unit ')) {
      const [id, title, subtitle, icon] = line.slice(6).split('|').map((s) => s.trim());
      unit = { id, level, title, subtitle, icon, words: [], sentences: [], grammar: [], dialogues: [] };
      units.push(unit);
      grammar = dialogue = null;
      return;
    }
    if (!unit) { errors.push(`${where}: Zeile außerhalb einer Einheit`); return; }
    const tag = line.slice(0, 2);
    const rest = line.slice(2).trim();
    if (tag === 'W ' || tag === 'X ') {
      grammar = dialogue = null;
      const m = rest.match(/^(\S+)\s*(?:\[([^\]]+)\])?\s*\|\s*(.+)$/);
      if (!m) { errors.push(`${where}: Wort-Syntax`); return; }
      const [, h, pOverride, gloss] = m;
      if (tag === 'X ') {
        if (!glossary.has(h)) glossary.set(h, { h, p: pOverride || pinyin(h, { type: 'array', toneSandhi: false }).join(' '), g: gloss, unit: unit.id });
        return;
      }
      if (words.has(h)) { errors.push(`${where}: Wort doppelt: ${h}`); return; }
      const inHsk = hskMap.get(h);
      if (!inHsk && !pOverride) warnings.push(`${where}: Zusatzwort ohne Pinyin-Angabe: ${h}`);
      let p, en, src;
      if (pOverride) { p = pOverride.trim(); src = 'manual'; en = inHsk ? (choosePinyin(h).en || []) : []; }
      else ({ p, en, src } = { ...choosePinyin(h) });
      if (src === 'pp' && inHsk) warnings.push(`${where}: Pinyin geraten (${h}: ${p}; Datensatz: ${choosePinyin(h).alt})`);
      const syls = p.split(/\s+/).filter(Boolean);
      words.set(h, {
        id: h, h, t: inHsk ? inHsk.f[0].t : h, s: syls, p: joinPinyin(syls), g: gloss.trim(),
        en: (en || []).slice(0, 3), lvl: inHsk ? inHsk.l : 0, unit: unit.id,
      });
      unit.words.push(h);
      return;
    }
    if (tag === 'S ') {
      grammar = dialogue = null;
      const s = parseSentence(rest, where);
      if (s) unit.sentences.push(s);
      return;
    }
    if (tag === 'G ') {
      dialogue = null;
      grammar = { title: rest, blocks: [] };
      unit.grammar.push(grammar);
      return;
    }
    if (line.startsWith('>')) {
      if (!grammar) { errors.push(`${where}: '>' ohne Grammatik`); return; }
      const body = line.slice(1).trim();
      if (body.startsWith('~')) {
        const s = parseSentence(body.slice(1).trim(), where);
        if (s) grammar.blocks.push({ ex: s });
      } else if (body.startsWith('|')) {
        grammar.blocks.push({ row: body.split('|').slice(1, -1).map((c) => c.trim()) });
      } else grammar.blocks.push({ p: body });
      return;
    }
    if (tag === 'D ') {
      grammar = null;
      const [title, ...speakers] = rest.split('|').map((s) => s.trim());
      const names = {};
      for (const sp of speakers) { const [k, v] = sp.split('='); names[k.trim()] = v.trim(); }
      dialogue = { title, names, lines: [] };
      unit.dialogues.push(dialogue);
      return;
    }
    const dm = line.match(/^([A-Z]):\s*(.+)$/);
    if (dm && dialogue) {
      const s = parseSentence(dm[2], where);
      if (s) dialogue.lines.push({ who: dm[1], ...s });
      return;
    }
    errors.push(`${where}: unbekannte Zeile: ${line}`);
  });
}

function splitChunk(chunk) {
  // trennt Satzzeichen von Wörtern
  const out = [];
  let cur = '';
  for (const c of chunk) {
    const p = PUNCT.test(c);
    if (p) { if (cur) out.push(cur); cur = ''; out.push(c); } else cur += c;
  }
  if (cur) out.push(cur);
  return out;
}

function parseSentence(text, where) {
  const i = text.indexOf(' = ');
  if (i < 0) { errors.push(`${where}: Satz ohne Übersetzung: ${text}`); return null; }
  const zh = text.slice(0, i).trim();
  const de = text.slice(i + 3).trim();
  const over = {};
  const tokens = [];
  for (const c of zh.split(/\s+/)) {
    const m = c.match(/^(.+?)\{([^}]+)\}(.*)$/);
    if (!m) { tokens.push(...splitChunk(c)); continue; }
    tokens.push(...splitChunk(m[1]));
    over[tokens.length - 1] = m[2];
    tokens.push(...splitChunk(m[3]));
  }
  return { tokens, de, where, over };
}

// ---------- Geschichten ----------
const stories = [];
{
  const file = path.join(ROOT, 'content', 'stories.txt');
  const lines = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n') : [];
  let st = null;
  lines.forEach((raw, ln) => {
    const line = raw.trim();
    const where = `stories.txt:${ln + 1}`;
    if (!line || line.startsWith('//')) return;
    if (line.startsWith('@story ')) {
      const [id, level, title, icon, after] = line.slice(7).split('|').map((x) => x.trim());
      st = { id, level: Number(level), title, icon, after, sentences: [], questions: [] };
      stories.push(st);
      return;
    }
    if (!st) { errors.push(`${where}: außerhalb einer Geschichte`); return; }
    const tag = line.slice(0, 2);
    const rest = line.slice(2).trim();
    if (tag === 'S ') { const x = parseSentence(rest, where); if (x) st.sentences.push(x); }
    else if (tag === 'Q ') {
      const [q, ...opts] = rest.split('|').map((x) => x.trim());
      if (opts.length < 3) errors.push(`${where}: Frage braucht 3 Antworten`);
      st.questions.push({ q, answer: opts[0], options: opts });
    } else if (tag === 'X ') {
      const m = rest.match(/^(\S+)\s*(?:\[([^\]]+)\])?\s*\|\s*(.+)$/);
      if (!m) { errors.push(`${where}: Glossar-Syntax`); return; }
      if (!glossary.has(m[1]) && !words.has(m[1])) glossary.set(m[1], { h: m[1], p: m[2] || pinyin(m[1], { type: 'array', toneSandhi: false }).join(' '), g: m[3], unit: st.after });
    } else errors.push(`${where}: unbekannte Zeile`);
  });
}

// ---------- Rollen-Missionen ----------
const missions = [];
{
  const lines = fs.readFileSync(path.join(ROOT, 'content', 'missions.txt'), 'utf8').split('\n');
  let mi = null;
  let scene = '';
  lines.forEach((raw, ln) => {
    const line = raw.trim();
    const where = `missions.txt:${ln + 1}`;
    if (!line || line.startsWith('//')) return;
    if (line.startsWith('@mission ')) {
      const [id, unit, title, icon, who] = line.slice(9).split('|').map((x) => x.trim());
      if (!units.some((u) => u.id === unit)) errors.push(`${where}: unbekannte Einheit ${unit}`);
      if (missions.some((m) => m.id === id || m.unit === unit)) errors.push(`${where}: Mission oder Einheit doppelt`);
      mi = { id, unit, title, icon, who, intro: '', goals: [], turns: [] };
      missions.push(mi);
      return;
    }
    if (!mi) { errors.push(`${where}: außerhalb einer Mission`); return; }
    const tag = line.slice(0, 2);
    const rest = line.slice(2).trim();
    const turn = mi.turns[mi.turns.length - 1];
    if (tag === 'I ') mi.intro = rest;
    else if (tag === 'Z ') mi.goals.push(rest);
    else if (tag === '* ') scene = rest;
    else if (tag === 'N ') {
      const say = parseSentence(rest, where);
      if (say) mi.turns.push({ say, ...(scene ? { scene } : {}), options: [] });
      scene = '';
    } else if ((tag === '+ ' || tag === '- ') && turn) {
      const [text, hint] = rest.split(' | ');
      const s = parseSentence(text, where);
      if (tag === '- ' && !hint) errors.push(`${where}: Hinweis fehlt`);
      if (s) turn.options.push({ s, ok: tag === '+ ', ...(hint ? { hint: hint.trim() } : {}) });
    } else errors.push(`${where}: unbekannte Zeile`);
  });
  for (const m of missions) {
    m.turns.forEach((t, i) => {
      const last = i === m.turns.length - 1;
      if (last ? t.options.length : t.options.length !== 3 || t.options.filter((o) => o.ok).length !== 1)
        errors.push(`Mission ${m.id}, Schritt ${i + 1}: erwartet ${last ? 'keine Antworten' : 'drei Antworten, davon eine richtige'}`);
    });
  }
}

// ---------- Sätze anreichern (Pinyin, Vokabelprüfung) ----------
const allWordIds = new Set(words.keys());
const unitIndex = new Map(units.map((u, i) => [u.id, i]));

function tokenPinyin(tokens, over = {}) {
  const text = tokens.join('');
  const ctx = pinyin(text, { type: 'array', toneSandhi: false });
  // ctx: 1 Eintrag pro Zeichen (Han) bzw. Nicht-Han-Zeichen
  let k = 0;
  const res = tokens.map((t, ti) => {
    const n = [...t].length;
    const ctxSyl = ctx.slice(k, k + n);
    k += n;
    if (PUNCT.test(t)) return null;
    if (over[ti] !== undefined) return over[ti].split(/\s+/);
    if (words.has(t)) return words.get(t).s.slice();
    if (glossary.has(t)) { const gp = glossary.get(t).p; return /^[A-ZĀÁǍÀĒÉĚÈŌÓǑÒ]/.test(gp) ? [gp] : gp.split(/\s+/); }
    return ctxSyl.slice();
  });
  // Ton-Sandhi für 不 und 一
  const flat = [];
  res.forEach((syls, ti) => syls && syls.forEach((s, si) => flat.push({ ti, si, ch: [...tokens[ti]][si] })));
  for (let f = 0; f < flat.length; f++) {
    const cur = flat[f], nxt = flat[f + 1];
    const syl = res[cur.ti][cur.si];
    if (!nxt) continue;
    // Über eine Sprechpause hinweg gibt es keinen Tonwechsel („不，谢谢“ bleibt bù)
    if (tokens.slice(cur.ti + 1, nxt.ti).some((t) => PUNCT.test(t))) continue;
    const nextTone = syllTone(res[nxt.ti][nxt.si]);
    if (cur.ch === '不' && syllBase(syl) === 'bu') {
      res[cur.ti][cur.si] = nextTone === 4 ? 'bú' : 'bù';
    } else if (cur.ch === '一' && syllBase(syl) === 'yi') {
      const tok = tokens[cur.ti];
      const prevCh = f > 0 ? flat[f - 1].ch : '';
      const numberish = /[零一二三四五六七八九十百千万第]/.test(prevCh) || /[零一二三四五六七八九十百千万月号日]/.test(nxt.ch);
      if (tok === '第一' || tok === '一月' || numberish || /^(一切|统一|唯一)$/.test(tok)) continue;
      res[cur.ti][cur.si] = nextTone === 4 || nextTone === 5 ? 'yí' : 'yì';
    }
  }
  return res.map((s) => (s ? joinPinyin(s) : ''));
}

function enrich(s, unitId) {
  const ui = unitIndex.get(unitId);
  s.pinyin = tokenPinyin(s.tokens, s.over);
  delete s.over;
  s.words = [];
  for (const t of s.tokens) {
    if (PUNCT.test(t)) continue;
    if (words.has(t)) {
      s.words.push(t);
      const wi = unitIndex.get(words.get(t).unit);
      const pre = glossary.get(t);
      if (wi > ui && !(pre && unitIndex.get(pre.unit) <= ui)) warnings.push(`${s.where}: "${t}" erst in Einheit ${words.get(t).unit} (Satz in ${unitId})`);
    } else if (glossary.has(t)) {
      // ok
    } else errors.push(`${s.where}: unbekanntes Token "${t}" in: ${s.tokens.join(' ')}`);
  }
  delete s.where;
  return s;
}

for (const u of units) {
  u.sentences.forEach((s) => enrich(s, u.id));
  u.grammar.forEach((g) => g.blocks.forEach((b) => b.ex && enrich(b.ex, u.id)));
  u.dialogues.forEach((d) => d.lines.forEach((l) => enrich(l, u.id)));
}
for (const st of stories) {
  if (!unitIndex.has(st.after)) errors.push(`Geschichte ${st.id}: unbekannte Einheit ${st.after}`);
  // empfohlene Einheit = späteste Einheit eines verwendeten Wortes
  let maxI = unitIndex.get(st.after) ?? 0;
  for (const x of st.sentences) for (const t of x.tokens) if (words.has(t)) {
    const g = glossary.get(t);
    const wi = Math.min(unitIndex.get(words.get(t).unit), g && unitIndex.has(g.unit) ? unitIndex.get(g.unit) : 999);
    maxI = Math.max(maxI, wi);
  }
  st.after = units[maxI].id;
  st.sentences.forEach((x) => enrich(x, st.after));
}

for (const m of missions) for (const t of m.turns) {
  enrich(t.say, m.unit);
  t.options.forEach((o) => enrich(o.s, m.unit));
}

// Abdeckung prüfen
const assigned = new Set(words.keys());
const missing = hsk.filter((e) => !assigned.has(e.s));
if (missing.length) {
  const byLvl = {};
  for (const m of missing) (byLvl[m.l] ||= []).push(m.s);
  for (const [l, arr] of Object.entries(byLvl)) warnings.push(`HSK${l} nicht zugeordnet (${arr.length}): ${arr.join(' ')}`);
}

// ---------- Lektionen bilden ----------
function chunk(arr, target) {
  const n = Math.max(1, Math.round(arr.length / target));
  const out = [];
  let start = 0;
  for (let i = 0; i < n; i++) {
    const size = Math.floor(arr.length / n) + (i < arr.length % n ? 1 : 0);
    out.push(arr.slice(start, start + size));
    start += size;
  }
  return out;
}

for (const u of units) {
  const groups = chunk(u.words, u.level <= 2 ? 5 : 6);
  const lessonOf = new Map();
  groups.forEach((g, i) => g.forEach((w) => lessonOf.set(w, i)));
  u.lessons = groups.map((g, i) => ({ id: `${u.id}-l${i + 1}`, words: g, sentences: [] }));
  u.sentences.forEach((s, si) => {
    let li = 0;
    for (const w of s.words) if (lessonOf.has(w)) li = Math.max(li, lessonOf.get(w));
    u.lessons[li].sentences.push(si);
  });
}

// Wortbeispiele: die ersten drei Sätze, die den Begriff enthalten.
// Nur als Verweis gespeichert ([Einheit, 0, Satz] · [Einheit, 1, Dialog, Zeile] · [Einheit, 2, Grammatik, Block]),
// die Sätze selbst stehen schon in course.json. Spart rund 350 kB im App-Paket.
const examples = {};
units.forEach((u, ui) => {
  const all = [
    ...u.sentences.map((s, i) => [s, [ui, 0, i]]),
    ...u.dialogues.flatMap((d, di) => d.lines.map((l, li) => [l, [ui, 1, di, li]])),
    ...u.grammar.flatMap((g, gi) => g.blocks.map((b, bi) => (b.ex ? [b.ex, [ui, 2, gi, bi]] : null)).filter(Boolean)),
  ];
  for (const [s, ref] of all) for (const w of new Set(s.words)) {
    (examples[w] ||= []);
    if (examples[w].length < 3) examples[w].push(ref);
  }
});

// ---------- Silbentabelle (für Pinyin-Kurs) ----------
const syllables = {};
const addSyl = (syl, ch, prio) => {
  const base = syllBase(syl), tone = syllTone(syl);
  if (tone === 5 || !base.match(/^[a-z]+$/)) return;
  syllables[base] ||= {};
  const cur = syllables[base][tone];
  if (!cur || cur[1] > prio) syllables[base][tone] = [ch, prio];
};
for (const w of words.values()) {
  if ([...w.h].length === 1) addSyl(w.s[0], w.h, w.lvl || 5);
}
for (const w of words.values()) {
  [...w.h].forEach((ch, i) => w.s[i] && addSyl(w.s[i], ch, 6 + (w.lvl || 5)));
}
for (let cp = 0x4e00; cp <= 0x9fa5; cp++) {
  const ch = String.fromCodePoint(cp);
  const p = pinyin(ch, { toneSandhi: false });
  if (p && p !== ch) addSyl(p, ch, 20);
}
// gebräuchliche Beispielzeichen für wichtige Silben
const SYL_OVERRIDE = { ma: { 1: '妈', 2: '麻', 3: '马', 4: '骂' }, ba: { 4: '爸' }, shi: { 2: '十', 4: '是' }, yi: { 1: '一' }, wu: { 3: '五' } };
for (const [b, t] of Object.entries(SYL_OVERRIDE)) for (const [tone, ch] of Object.entries(t)) { syllables[b] ||= {}; syllables[b][tone] = [ch, 0]; }
const sylOut = {};
for (const [b, t] of Object.entries(syllables)) {
  sylOut[b] = {};
  for (const [tone, [ch]] of Object.entries(t)) sylOut[b][tone] = ch;
}

// ---------- Ausgabe ----------
if (warnings.length) console.warn(`\n${warnings.length} Warnungen:\n` + warnings.slice(0, 400).join('\n'));
if (errors.length) {
  console.error(`\n${errors.length} Fehler:\n` + errors.join('\n'));
  process.exit(1);
}
if (strict && warnings.length) process.exit(1);

fs.mkdirSync(OUT, { recursive: true });
const levels = [1, 2, 3, 4].map((l) => ({ level: l, ...LEVEL_TITLES[l], units: units.filter((u) => u.level === l).map((u) => u.id) }));
const wordsOut = {};
const extra = JSON.parse(fs.readFileSync(path.join(ROOT, 'vendor/extra.json'), 'utf8'));
const MEASURES = new Set(['个','位','只','条','次','张','场','种','份','家','本','把','门','块','台','座','件','套','双','杯','段','篇','辆','棵','朵','层','口','页','遍','趟','顿','群','封','支','瓶','碗','节','首','名','间','头']);
let clCount = 0;
for (const w of words.values()) {
  const { s, ...rest } = w;
  const cl = (extra.classifiers[w.id] || []).filter((c) => MEASURES.has(c) && (words.has(c) || glossary.has(c)));
  wordsOut[w.id] = { ...rest, s, ...(cl.length ? { cl } : {}) };
  if (cl.length) clCount++;
}
const glossOut = Object.fromEntries([...glossary.values()].map((g) => [g.h, { h: g.h, p: g.p, g: g.g }]));
fs.writeFileSync(path.join(OUT, 'course.json'), JSON.stringify({ levels, units, stories, missions }));
fs.writeFileSync(path.join(OUT, 'words.json'), JSON.stringify({ words: wordsOut, glossary: glossOut, examples }));
fs.writeFileSync(path.join(ROOT, 'scripts/.pinyin-review.txt'), [...words.values()].map((w) => `${w.lvl}\t${w.h}\t${w.p}\t${pinyin(w.h, { toneSandhi: false })}\t${w.g}`).join('\n'));
fs.writeFileSync(path.join(OUT, 'syllables.json'), JSON.stringify(sylOut));

// Strichfolge-Daten bündeln (ein Paket pro HSK-Stufe)
fs.rmSync(STROKES_OUT, { recursive: true, force: true });
fs.mkdirSync(STROKES_OUT, { recursive: true });
const srcDir = path.dirname(require.resolve('hanzi-writer-data/package.json'));
const charLevel = new Map();
for (const u of units) {
  for (const id of u.words) for (const c of id) if (isHan(c) && !charLevel.has(c)) charLevel.set(c, u.level);
}
for (const g of glossary.values()) for (const c of g.h) if (isHan(c) && !charLevel.has(c)) charLevel.set(c, 4);
const bundles = { 1: {}, 2: {}, 3: {}, 4: {} };
const strokeMap = {};
let copied = 0; const missingStroke = [];
for (const [c, lvl] of charLevel) {
  const src = path.join(srcDir, `${c}.json`);
  if (!fs.existsSync(src)) { missingStroke.push(c); continue; }
  const d = JSON.parse(fs.readFileSync(src, 'utf8'));
  bundles[lvl][c] = { strokes: d.strokes, medians: d.medians };
  strokeMap[c] = lvl;
  copied++;
}
for (const [lvl, b] of Object.entries(bundles)) fs.writeFileSync(path.join(STROKES_OUT, `strokes-${lvl}.json`), JSON.stringify(b));
fs.writeFileSync(path.join(OUT, 'strokemap.json'), JSON.stringify(strokeMap));
const charDe = new Map();
for (const line of fs.readFileSync(path.join(ROOT, 'content/chars-de.txt'), 'utf8').split('\n')) {
  const m = line.match(/^(\S)\s*=\s*(.+)$/);
  if (m) charDe.set(m[1], m[2].trim());
}
const charGloss = (c) => (words.has(c) ? words.get(c).g : glossary.get(c)?.g || charDe.get(c) || '');
const noGloss = [];
const charInfo = {};
for (const [c, lvl] of Object.entries(strokeMap)) {
  const b = bundles[lvl][c];
  // Aussprachen: zuerst aus den Lernwörtern, dann alle Lesarten laut pinyin-pro
  const fromWords = [];
  for (const w of words.values()) [...w.h].forEach((ch, i) => { if (ch === c && w.s[i]) { const sy = w.s[i].toLowerCase(); if (syllTone(sy) !== 5 && !fromWords.includes(sy)) fromWords.push(sy); } });
  const all = pinyin(c, { multiple: true, type: 'array', toneSandhi: false });
  const main = ({ 了: 'le', 着: 'zhe', 只: 'zhǐ' })[c] || pinyin(c, { toneSandhi: false });
  const p = [...new Set([main, ...fromWords, ...all])].slice(0, 4);
  const g = charGloss(c);
  if (!g && [...words.values()].some((w) => w.h.length > 1 && w.h.includes(c))) noGloss.push(c);
  charInfo[c] = { l: lvl, n: b.strokes.length, p, g, ...(extra.chars[c]?.r && extra.chars[c].r !== c ? { r: extra.chars[c].r } : {}), ...(extra.chars[c]?.f ? { f: extra.chars[c].f } : {}) };
}

// ---------- Zeichen-Bausteine und Merkhilfen ----------
// Zerlegungen: vendor/cjk-decomp.txt (cjk-decomp, MIT, siehe vendor/LICENSE-cjk-decomp)
// Namen, Gruppen und Merkhilfen: content/bausteine.txt, content/teile-de.txt, content/merkhilfen.txt
const readLines = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#') || l.startsWith('## '));
const decomp = new Map();
for (const l of readLines('vendor/cjk-decomp.txt')) {
  const m = l.match(/^([^:]+):([^(]+)\((.*)\)$/);
  if (m) decomp.set(m[1], { t: m[2], p: m[3] ? m[3].split(',') : [] });
}
const isStroke = (c) => /^[\u31c0-\u31ef]$/u.test(c);
const bausteinGroups = [];
const teilName = new Map(); // Teil -> deutscher Name
const bausteinOf = new Map(); // Form -> Grundform
for (const l of readLines('content/bausteine.txt')) {
  if (l.startsWith('## ')) { bausteinGroups.push([]); continue; }
  const [formsS, name, text, exS] = l.split('|').map((x) => x.trim());
  const forms = formsS.split(/\s+/);
  forms.forEach((f) => { teilName.set(f, name); bausteinOf.set(f, forms[0]); });
  bausteinGroups[bausteinGroups.length - 1].push({ forms, name, text, ex: [...(exS || '').replace(/\s/g, '')] });
}
for (const l of readLines('content/teile-de.txt')) {
  const m = l.match(/^(\S+)\s*=\s*(.+)$/);
  if (m && !teilName.has(m[1])) teilName.set(m[1], m[2].trim());
}
const shortDe = (g) => g.split(/[;；]/)[0].split(',').slice(0, 2).join(',').replace(/\(.*?\)/g, '').trim();
const nameOf = (c) => teilName.get(c) || (charInfo[c]?.g ? shortDe(charInfo[c].g) : '');
// Alle Teile eines Zeichens (rekursiv), um Beispiele zu prüfen
const containsPart = (c, x, d = 0) => d < 6 && (decomp.get(c)?.p || []).some((p) => p === x || containsPart(p, x, d + 1));
// Erste Zerlegungsebene; Teile ohne Namen, die nur Hilfsteile sind (Nummern), eine Ebene tiefer auflösen
function autoParts(c) {
  if (bausteinOf.has(c)) return null; // Bausteine selbst nicht weiter zerlegen
  const d = decomp.get(c);
  if (!d || d.p.length < 2) return null;
  const parts = d.p.flatMap((x) => (!nameOf(x) && (/^\d/.test(x) || !isHan(x)) && decomp.get(x)?.p.length ? decomp.get(x).p : [x]));
  if (parts.some((x) => isStroke(x) || /^\d/.test(x) || !isHan(x) && !teilName.has(x))) return null;
  if (!parts.some((x) => nameOf(x))) return null;
  if (parts.some((x) => !nameOf(x) && !(charInfo[x] || /^[\u4e00-\u9fff]$/u.test(x)))) return null;
  return parts;
}
const merk = new Map();
for (const l of readLines('content/merkhilfen.txt')) {
  const m = l.match(/^(\S)\s*(?:=\s*([^|]+))?\|\s*(.+)$/);
  if (!m) { console.warn(`merkhilfen.txt: Zeile nicht verstanden: ${l}`); continue; }
  merk.set(m[1], { parts: m[2] ? m[2].split('+').map((x) => x.trim()).filter(Boolean) : null, story: m[3].trim() });
}
const plainSyl = (s) => syllBase(s || '').replace(/[^a-z]/g, '');
const teile = {};
const unnamed = new Map();
let withParts = 0;
for (const c of Object.keys(charInfo)) {
  const mh = merk.get(c);
  const parts = mh?.parts ? (mh.parts[0] === '–' ? null : mh.parts) : autoParts(c);
  if (mh) charInfo[c].m = mh.story; // auch für Bildzeichen ohne Zerlegung
  if (!parts) continue;
  withParts++;
  charInfo[c].z = parts;
  const own = charInfo[c].p.map(plainSyl);
  for (const x of parts) {
    if (!teile[x]) {
      const p = charInfo[x]?.p?.[0] || (isHan(x) ? pinyin(x, { toneSandhi: false }) : '');
      teile[x] = { g: nameOf(x), ...(p && /[a-zü]/i.test(p) ? { p } : {}), ...(bausteinOf.has(x) ? { b: bausteinOf.get(x) } : {}) };
      if (!teile[x].g) unnamed.set(x, 0);
    }
    if (!teile[x].g) unnamed.set(x, unnamed.get(x) + 1);
  }
  // Klang-Hinweis: Teil, der genauso klingt wie das Zeichen
  const k = parts.find((x) => teile[x].p && own.includes(plainSyl(teile[x].p)) && x !== c);
  if (k) charInfo[c].k = k;
}
for (const [c, mh] of merk) if (!charInfo[c]) console.warn(`merkhilfen.txt: ${c} kommt im Kurs nicht vor`);
for (const g of bausteinGroups)
  for (const b of g) {
    const bad = b.ex.filter((x) => !charInfo[x] || !b.forms.some((f) => containsPart(x, f) || charInfo[x].z?.includes(f)));
    if (bad.length) console.warn(`bausteine.txt: ${b.forms[0]}: Beispiele ohne diesen Baustein oder nicht im Kurs: ${bad.join('')}`);
    b.ex = b.ex.filter((x) => !bad.includes(x));
    for (const f of b.forms) if (!teile[f]) teile[f] = { g: b.name, b: b.forms[0], ...(isHan(f) ? { p: pinyin(f, { toneSandhi: false }) } : {}) };
  }
fs.writeFileSync(path.join(OUT, 'bausteine.json'), JSON.stringify({ groups: bausteinGroups, teile }));
const topUnnamed = [...unnamed].sort((a, b) => b[1] - a[1]);
if (process.argv.includes('--teile')) console.log(`Teile ohne Namen: ${topUnnamed.map(([k, v]) => k + v).join(' ')}`);
console.log(`Zeichen mit Bausteinen: ${withParts}/${Object.keys(charInfo).length}, Merkhilfen: ${merk.size}, Teile ohne Namen: ${topUnnamed.length}`);
fs.writeFileSync(path.join(OUT, 'chars.json'), JSON.stringify(charInfo));
if (noGloss.length) console.warn(`Zeichen ohne deutsche Bedeutung (${noGloss.length}): ${noGloss.join('')}`);
fs.copyFileSync(path.join(srcDir, 'ARPHICPL.TXT'), path.join(STROKES_OUT, 'LICENSE-ARPHICPL.txt'));

const sentCount = units.reduce((a, u) => a + u.sentences.length + u.dialogues.reduce((b, d) => b + d.lines.length, 0), 0);
console.log(`\n✔ ${stories.length} Geschichten, ${missions.length} Missionen, ${clCount} Wörter mit Zählwort, ${units.length} Einheiten, ${words.size} Wörter, ${sentCount} Sätze, ${units.reduce((a, u) => a + u.lessons.length, 0)} Lektionen, ${copied} Strichfolgen${missingStroke.length ? ` (fehlend: ${missingStroke.join('')})` : ''}`);
