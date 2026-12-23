import {
  UNITS,
  WORDS,
  WORD_LIST,
  EXAMPLES,
  getUnit,
  getUnitIndex,
  getLessonInfo,
  isPunct,
  lookup,
  shortGloss,
  unitSentences,
  type Sentence,
  type Unit,
} from '../data';
import { getState, listeningEnabled } from './store';
import { SETTLED_IVL } from './srs';
import { armOf, type Arms } from './experiment';
import { GUESS_WORDS } from './guessWords';
import { toneVariants } from './pinyin';
import { orderHits } from './wordOrder';
import { STROKE_MAP, STORIES, BAUSTEIN_GROUPS, CHARS, type Story, type Baustein } from '../data';

export type McMode = 'meaning' | 'hanzi' | 'listen' | 'pinyin';

export type Exercise =
  | { kind: 'intro'; word: string; /** Vergleichstest: ohne Erinnerung ans laute Sagen */ quiet?: boolean }
  | { kind: 'guess'; word: string; options: string[] }
  | { kind: 'mc'; mode: McMode; word: string; options: string[]; answer: string; /** Bedeutung im Satz: das Wort steht markiert in diesem Satz */ sentence?: Sentence }
  | { kind: 'match'; words: string[] }
  | { kind: 'build'; mode: 'zh' | 'de' | 'listen'; sentence: Sentence; bank: string[]; answer: string[] }
  | { kind: 'fill'; sentence: Sentence; gap: number; options: string[] }
  | { kind: 'translate'; sentence: Sentence; options: string[]; answer: string; hideText?: boolean }
  | { kind: 'tone'; word: string }
  | { kind: 'type'; word: string }
  /** Wort aus dem Kopf schreiben: nach der Bedeutung oder als Lücke in einem Satz */
  | { kind: 'recall'; word: string; sentence?: Sentence }
  | { kind: 'write'; word: string; char: string }
  | { kind: 'speak'; sentence: Sentence }
  | { kind: 'question'; q: string; options: string[]; answer: string; story: string; expanded?: boolean }
  | { kind: 'measure'; word: string; options: string[] }
  | { kind: 'tip'; tip: TipId }
  | { kind: 'newwords'; words: string[] }
  | { kind: 'baustein'; b: string; first?: boolean }
  | { kind: 'bquiz'; mode: 'meaning' | 'find'; b: string; char?: string; options: string[] }
  /** Gestufte Hilfe für ein Wort, das man immer wieder vergisst (Stufe = Zahl der Fehler, höchstens 4) */
  | { kind: 'help'; word: string; level: number };

export type TipId = 'bausteine' | 'welcome' | 'intro' | 'pinyin' | 'tone' | 'listen' | 'match' | 'build' | 'fill' | 'write' | 'speak' | 'type' | 'recall' | 'measure';

/** Welche Erklärung braucht eine Übung? */
export function tipFor(ex: Exercise): TipId | null {
  switch (ex.kind) {
    case 'intro':
      return 'intro';
    case 'mc':
      return ex.mode === 'listen' ? 'listen' : ex.mode === 'pinyin' ? 'pinyin' : null;
    case 'tone':
      return 'tone';
    case 'match':
      return 'match';
    case 'build':
      return ex.mode === 'listen' ? 'listen' : 'build';
    case 'fill':
      return 'fill';
    case 'write':
      return 'write';
    case 'speak':
      return 'speak';
    case 'type':
      return 'type';
    case 'recall':
      return 'recall';
    case 'measure':
      return 'measure';
    default:
      return null;
  }
}

/** Vor der ersten Übung eines Typs eine Erklärkarte einfügen */
export function withTips<E extends Exercise>(exercises: E[], seen: Record<string, number>): (E | Exercise)[] {
  const shown = new Set(Object.keys(seen || {}));
  const out: (E | Exercise)[] = [];
  const add = (t: TipId) => {
    if (shown.has(t)) return;
    shown.add(t);
    out.push({ kind: 'tip', tip: t });
  };
  for (const ex of exercises) {
    const t = tipFor(ex);
    if (t === 'tone') add('pinyin'); // Töne setzen Pinyin voraus
    if (t) add(t);
    out.push(ex);
  }
  return out;
}

/** Wörter, die laut Kursreihenfolge zu dieser Sitzung schon beigebracht wurden */
export function courseKnown(spec: { kind: string; id?: string }): Set<string> {
  const id = spec.id || '';
  const li = getLessonInfo(id);
  if (spec.kind === 'lesson' && li) {
    const ui = getUnitIndex(li.unit.id);
    return new Set([...UNITS.slice(0, ui).flatMap((u) => u.words), ...li.unit.lessons.slice(0, li.index + 1).flatMap((l) => l.words)]);
  }
  if (['test', 'grammar', 'dialogue'].includes(spec.kind) && getUnit(id)) return new Set(wordsUpTo(getUnitIndex(id)));
  if (spec.kind === 'story') {
    const st = STORIES.find((x) => x.id === id);
    if (st && getUnit(st.after)) return new Set(wordsUpTo(getUnitIndex(st.after)));
  }
  return new Set();
}

const SENTENCE_KINDS = new Set(['build', 'fill', 'translate', 'speak']);

/**
 * Vor Satzübungen mit noch nicht gelernten Wörtern (oder Namen/Glossarwörtern, die man
 * noch nie gesehen hat) eine Karte „Neu in diesem Satz“ einfügen.
 */
export function withNewWords<E extends Exercise>(exercises: E[], isKnown: (t: string) => boolean): (E | Exercise)[] {
  const shown = new Set<string>();
  const out: (E | Exercise)[] = [];
  for (const ex of exercises) {
    if (ex.kind === 'intro') shown.add(ex.word);
    if (SENTENCE_KINDS.has(ex.kind)) {
      const s = (ex as Extract<Exercise, { sentence: Sentence }>).sentence;
      const fresh = [...new Set(s.tokens)].filter((t) => !isPunct(t) && /[\u3400-\u9fff]/.test(t) && lookup(t) && !shown.has(t) && !isKnown(t));
      if (fresh.length) {
        fresh.forEach((t) => shown.add(t));
        out.push({ kind: 'newwords', words: fresh });
      }
    }
    out.push(ex);
  }
  return out;
}

/** Grundlagen-Lektion: Pinyin und Töne */
export function basicsSession(): SessionSpec {
  const toneWords = ['八', '茶', '好', '四', '他', '十', '五', '是'].filter((w) => WORDS[w]);
  const ex: SectionedExercise[] = [
    { kind: 'tip', tip: 'welcome' },
    { kind: 'tip', tip: 'pinyin' },
    { kind: 'tip', tip: 'tone' },
    ...toneWords.map((w) => ({ kind: 'tone' as const, word: w })),
    // nur Wörter, die vorher in den Ton-Übungen schon vorkamen
    ...['好', '八', '是', '他'].filter((w) => WORDS[w]).map((w) => mcExercise(w, 'pinyin', WORDS_HSK1())),
  ];
  return { title: 'Grundlagen: Pinyin & Töne', kind: 'basics', id: 'h1u1', exercises: ex };
}
const WORDS_HSK1 = () => UNITS[0].words;

/** Einheiten, in denen die Bausteine-Lektionen liegen (Gruppe n → n-te Einheit von HSK 1) */
export function bausteinGroupOfUnit(unitId: string): number {
  const i = UNITS.filter((u) => u.level === 1).findIndex((u) => u.id === unitId);
  return i >= 0 && i < BAUSTEIN_GROUPS.length ? i : -1;
}

/** Steckt der Baustein (in einer seiner Formen) im Zeichen? */
function hasBaustein(c: string, b: Baustein) {
  return b.ex.includes(c) || b.forms.some((f) => CHARS[c]?.z?.includes(f));
}

/** Lektion „Zeichen-Bausteine n“: Bausteine kennenlernen, dann Bedeutung und Wiederfinden üben */
export function bausteineSession(unitId: string): SessionSpec | null {
  const g = bausteinGroupOfUnit(unitId);
  if (g < 0) return null;
  const group = BAUSTEIN_GROUPS[g];
  const known = BAUSTEIN_GROUPS.slice(0, g + 1).flat();
  const names = (b: Baustein) => shuffle([b.name, ...sample(known.filter((x) => x !== b).map((x) => x.name), 3)]);
  const find = (b: Baustein): Exercise | null => {
    const char = pick(b.ex.slice(0, 4));
    if (!char) return null;
    const others = known.filter((x) => x !== b && !hasBaustein(char, x));
    if (others.length < 3) return null;
    return { kind: 'bquiz', mode: 'find', b: b.forms[0], char, options: shuffle([b.forms[0], ...sample(others, 3).map((x) => x.forms[0])]) };
  };
  const ex: Exercise[] = [];
  if (g === 0) ex.push({ kind: 'tip', tip: 'bausteine' });
  // in Dreierblöcken: kennenlernen, danach kurz abfragen
  for (let i = 0; i < group.length; i += 3) {
    const block = group.slice(i, i + 3);
    block.forEach((b, k) => ex.push({ kind: 'baustein', b: b.forms[0], first: g === 0 && i === 0 && k === 0 }));
    shuffle(block).forEach((b, k) => {
      const f = k % 2 ? find(b) : null;
      ex.push(f || { kind: 'bquiz', mode: 'meaning', b: b.forms[0], options: names(b) });
    });
  }
  // Abschluss: alle noch einmal im Zeichen wiederfinden
  sample(group, 4).forEach((b) => {
    const f = find(b);
    if (f) ex.push(f);
  });
  return { title: `Zeichen-Bausteine ${g + 1}`, kind: 'bausteine', id: `${unitId}-bausteine`, exercises: ex };
}

/** Übung mit optionalem Prüfungsteil */
export type SectionedExercise = Exercise & { section?: string };

export interface SessionSpec {
  title: string;
  kind: 'lesson' | 'test' | 'grammar' | 'dialogue' | 'review' | 'practice' | 'placement' | 'story' | 'exam' | 'mistakes' | 'basics' | 'bausteine' | 'check';
  id?: string;
  exercises: SectionedExercise[];
  /** Zeit in Sekunden anzeigen (Prüfung) */
  timed?: boolean;
  /** Wörter, die nach der Sitzung ins SRS aufgenommen werden */
  introduce?: string[];
  /** Vergleichstest: Gruppe je neuem Wort */
  arms?: Record<string, Arms>;
  passMark?: number;
  /** Teil des „Heute“-Ablaufs: Am Ende geht es mit dem nächsten Schritt weiter */
  flow?: 'today';
}

// ---------- Hilfen ----------
export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
const pick = <T,>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)];
const sample = <T,>(arr: T[], n: number): T[] => shuffle(arr).slice(0, n);

const contentTokens = (s: Sentence) => s.tokens.filter((t) => !isPunct(t));
const glossKey = (id: string) => shortGloss(WORDS[id].g).toLowerCase();

/** Wörter bis einschließlich Einheit (für Distraktoren) */
function wordsUpTo(unitIdx: number): string[] {
  return UNITS.slice(0, unitIdx + 1).flatMap((u) => u.words);
}

function distractorWords(target: string, pool: string[], n: number, opts: { sameLength?: boolean } = {}): string[] {
  const t = WORDS[target];
  const tg = glossKey(target);
  let candidates = pool.filter((id) => id !== target && WORDS[id] && glossKey(id) !== tg && WORDS[id].p !== t.p);
  if (opts.sameLength) {
    const same = candidates.filter((id) => [...id].length === [...target].length);
    if (same.length >= n) candidates = same;
  }
  if (candidates.length < n) {
    const extra = WORD_LIST.map((w) => w.id).filter((id) => id !== target && !candidates.includes(id) && glossKey(id) !== tg);
    candidates = candidates.concat(sample(extra, n * 3));
  }
  return sample([...new Set(candidates)], n);
}

const settings = () => getState().settings;

// ---------- Einzelne Übungen ----------
export function mcExercise(word: string, mode: McMode, pool: string[]): Exercise {
  const w = WORDS[word];
  if (mode === 'pinyin') {
    const variants = toneVariants(w.s, 3);
    const options = shuffle([w.p, ...variants]);
    return { kind: 'mc', mode, word, options, answer: w.p };
  }
  const ds = distractorWords(word, pool, 3, { sameLength: mode !== 'meaning' });
  return { kind: 'mc', mode, word, options: shuffle([word, ...ds]), answer: word };
}

/** „Erst raten“: Bedeutung eines noch unbekannten Wortes aus seinen Teilen erschließen */
function guessExercise(word: string, pool: string[]): Exercise | null {
  if (!GUESS_WORDS.has(word) || getState().srs[word]) return null;
  return { kind: 'guess', word, options: shuffle([word, ...distractorWords(word, pool, 2)]) };
}

function germanWords(de: string): string[] {
  return de
    .replace(/[„“"()–—]/g, ' ')
    .split(/\s+/)
    .map((w) => w.replace(/[.,!?;:…]+$/g, ''))
    .filter(Boolean);
}

function canBuild(s: Sentence, mode: 'zh' | 'de' | 'listen') {
  const n = contentTokens(s).length;
  if (n < 2 || n > 12) return false;
  if (mode === 'de') {
    const g = germanWords(s.de);
    return g.length >= 2 && g.length <= 11;
  }
  return true;
}

export function buildExercise(s: Sentence, mode: 'zh' | 'de' | 'listen', others: Sentence[]): Exercise {
  if (mode === 'de') {
    const answer = germanWords(s.de);
    const lower = new Set(answer.map((a) => a.toLowerCase()));
    const pool = [...new Set(others.flatMap((o) => germanWords(o.de)))].filter((w) => !lower.has(w.toLowerCase()) && w.length > 1);
    const bank = shuffle([...answer, ...sample(pool, Math.min(3, Math.max(2, Math.round(answer.length / 3))))]);
    return { kind: 'build', mode, sentence: s, bank, answer };
  }
  const answer = contentTokens(s);
  const ansSet = new Set(answer);
  const pool = [...new Set(others.flatMap(contentTokens))].filter((t) => !ansSet.has(t));
  const bank = shuffle([...answer, ...sample(pool, Math.min(3, Math.max(2, Math.round(answer.length / 3))))]);
  return { kind: 'build', mode, sentence: s, bank, answer };
}

export function fillExercise(s: Sentence, prefer: string[], pool: string[]): Exercise | null {
  const idxs = s.tokens.map((t, i) => ({ t, i })).filter(({ t }) => WORDS[t]);
  if (!idxs.length || contentTokens(s).length < 3) return null;
  const preferred = idxs.filter(({ t }) => prefer.includes(t));
  const { t, i } = pick(preferred.length ? preferred : idxs);
  const ds = distractorWords(t, pool.filter((p) => !s.tokens.includes(p)), 3, { sameLength: true });
  return { kind: 'fill', sentence: s, gap: i, options: shuffle([t, ...ds]) };
}

export function translateExercise(s: Sentence, others: Sentence[]): Exercise | null {
  const wrong = [...new Set(others.map((o) => o.de).filter((d) => d !== s.de))];
  if (wrong.length < 2) return null;
  return { kind: 'translate', sentence: s, options: shuffle([s.de, ...sample(wrong, 2)]), answer: s.de };
}

function writeExercise(word: string): Exercise | null {
  if (!settings().writingExercises) return null;
  const chars = [...word].filter((c) => STROKE_MAP[c]);
  if (!chars.length) return null;
  return { kind: 'write', word, char: pick(chars) };
}

/** Eine abwechslungsreiche Satzübung */
export function sentenceExercise(s: Sentence, others: Sentence[], focus: string[], pool: string[], variant: number): Exercise | null {
  const listen = listeningEnabled();
  const order: Array<() => Exercise | null> = [
    () => (canBuild(s, 'zh') ? buildExercise(s, 'zh', others) : null),
    () => (canBuild(s, 'de') ? buildExercise(s, 'de', others) : null),
    () => fillExercise(s, focus, pool),
    () => (listen && canBuild(s, 'listen') ? buildExercise(s, 'listen', others) : null),
    () => translateExercise(s, others),
  ];
  for (let k = 0; k < order.length; k++) {
    const ex = order[(variant + k) % order.length]();
    if (ex) return ex;
  }
  return null;
}

/** Satz einer Übung, falls sie einen hat */
export function exerciseSentence(ex: Exercise): Sentence | undefined {
  return 'sentence' in ex ? ex.sentence : undefined;
}

export function exerciseWords(ex: Exercise): string[] {
  switch (ex.kind) {
    case 'intro':
    case 'mc':
    case 'tone':
    case 'type':
    case 'recall':
    case 'write':
      return [ex.word];
    case 'match':
      return ex.words;
    case 'build':
    case 'translate':
    case 'speak':
      return ex.sentence.words.filter((w) => WORDS[w]);
    case 'fill':
      return [ex.sentence.tokens[ex.gap]];
    case 'measure':
      return [ex.word];
    case 'question':
    case 'guess':
    case 'tip':
    case 'newwords':
    case 'baustein':
    case 'bquiz':
    case 'help':
      return [];
  }
}

// ---------- Sitzungen ----------
export function lessonSession(lessonId: string): SessionSpec | null {
  const info = getLessonInfo(lessonId);
  if (!info) return null;
  const { unit, index } = info;
  const lesson = unit.lessons[index];
  const ui = getUnitIndex(unit.id);
  const pool = wordsUpTo(ui);
  const s = settings();
  const W = lesson.words;
  const ex: Exercise[] = [];

  // Phase 1: Wörter einführen
  let guesses = 0;
  const arms: Record<string, Arms> = {};
  W.forEach((w, i) => {
    // Raten direkt vor der Auflösung, höchstens zweimal pro Lektion
    const guess = s.guessFirst && guesses < 2 ? guessExercise(w, pool) : null;
    const arm: Arms = {};
    if (s.experiment && !getState().srs[w]) {
      if (guess) arm.guess = armOf(s.expSeed, 'guess', w);
      if (s.sayAloud && Date.now() > (getState().speakPausedUntil || 0)) arm.say = armOf(s.expSeed, 'say', w);
      if (Object.keys(arm).length) arms[w] = arm;
    }
    if (guess) {
      guesses++; // auch ohne Rate-Aufgabe zählen, sonst wären die Gruppen nicht vergleichbar
      if (arm.guess !== 0) ex.push(guess);
    }
    ex.push({ kind: 'intro', word: w, quiet: arm.say === 0 });
    ex.push(mcExercise(w, i % 2 ? 'hanzi' : 'meaning', pool));
    if (i % 2 === 1) ex.push(mcExercise(W[i - 1], listeningEnabled() ? 'listen' : 'meaning', pool));
  });

  // Phase 2: festigen
  const prevInUnit = unit.lessons.slice(0, index).flatMap((l) => l.words);
  const matchWords = [...W, ...sample(prevInUnit.length ? prevInUnit : pool.filter((p) => !W.includes(p)).slice(-30), 5)].slice(0, 5);
  if (matchWords.length >= 3) ex.push({ kind: 'match', words: matchWords });

  const later: Exercise[] = [];
  W.forEach((w, i) => {
    const modes: Exercise[] = [];
    if (listeningEnabled()) modes.push(mcExercise(w, 'listen', pool));
    modes.push(i % 2 ? { kind: 'tone', word: w } : mcExercise(w, 'pinyin', pool));
    modes.push(mcExercise(w, i % 2 ? 'meaning' : 'hanzi', pool));
    later.push(modes[i % modes.length]);
  });
  const mwLesson = measureWords(W);
  if (mwLesson.length) {
    const e = measureExercise(pick(mwLesson));
    if (e) later.push(e);
  }
  const writeCandidates = W.filter((w) => [...w].length <= 2);
  sample(writeCandidates, 2).forEach((w) => {
    const e = writeExercise(w);
    if (e) later.push(e);
  });

  // Phase 3: Sätze
  const allUnitSent = unitSentences(unit);
  const sents = lesson.sentences.map((i) => unit.sentences[i]);
  let extra: Sentence[] = [];
  if (sents.length < 4) {
    // bekannte Sätze aus früheren Lektionen/Einheiten, bevorzugt mit den neuen Wörtern
    const known = new Set([...UNITS.slice(0, ui).flatMap((u) => u.words), ...unit.lessons.slice(0, index + 1).flatMap((l) => l.words)]);
    const cands = UNITS.slice(0, ui + 1)
      .flatMap((u) => unitSentences(u))
      .filter((x) => !sents.includes(x) && x.words.length > 0 && x.words.every((w) => known.has(w)));
    const withNew = cands.filter((x) => x.words.some((w) => W.includes(w)));
    extra = [...sample(withNew, 4 - sents.length), ...sample(cands, 2)].slice(0, 4 - sents.length);
  }
  const chosen = sample([...sents, ...extra], 5);
  chosen.forEach((sen, i) => {
    const e = sentenceExercise(sen, allUnitSent, W, pool, i);
    if (e) later.push(e);
  });
  if (s.speakingExercises && chosen.length) later.push({ kind: 'speak', sentence: pick(chosen) });

  return {
    title: `${unit.title} · Lektion ${index + 1}`,
    kind: 'lesson',
    id: lessonId,
    // zum Schluss zwei der neuen Wörter aus dem Kopf schreiben
    exercises: [...ex, ...shuffle(later), ...sample(W, 2).map((word) => ({ kind: 'recall' as const, word }))],
    introduce: W,
    arms,
  };
}

export function unitTestSession(unitId: string): SessionSpec | null {
  const unit = getUnit(unitId);
  if (!unit) return null;
  const pool = wordsUpTo(getUnitIndex(unitId));
  const words = sample(unit.words, 10);
  const ex: Exercise[] = words.map((w, i) => {
    const modes: McMode[] = listeningEnabled() ? ['meaning', 'hanzi', 'listen', 'pinyin'] : ['meaning', 'hanzi', 'pinyin'];
    return mcExercise(w, modes[i % modes.length], pool);
  });
  ex.push({ kind: 'match', words: sample(unit.words.filter((w) => !words.includes(w)), 5).concat(words).slice(0, 5) });
  const all = unitSentences(unit);
  sample(unit.sentences, 7).forEach((s, i) => {
    const e = sentenceExercise(s, all, unit.words, pool, i);
    if (e) ex.push(e);
  });
  const mwTest = measureWords(unit.words);
  if (mwTest.length) {
    const e = measureExercise(pick(mwTest));
    if (e) ex.push(e);
  }
  const typeWord = pick(unit.words);
  ex.push({ kind: 'type', word: typeWord });
  return { title: `${unit.title} · Einheitentest`, kind: 'test', id: unitId, exercises: shuffle(ex), passMark: 0.8 };
}

export function grammarSession(unitId: string): SessionSpec | null {
  const unit = getUnit(unitId);
  if (!unit) return null;
  const pool = wordsUpTo(getUnitIndex(unitId));
  const examples = unit.grammar.flatMap((g) => g.blocks.flatMap((b) => ('ex' in b ? [b.ex] : [])));
  const all = unitSentences(unit);
  const src = sample([...examples, ...sample(unit.sentences, 4)], 9);
  const ex: Exercise[] = [];
  src.forEach((s, i) => {
    const e = sentenceExercise(s, all, unit.words, pool, i * 2);
    if (e) ex.push(e);
  });
  return { title: `${unit.title} · Grammatik`, kind: 'grammar', id: unitId, exercises: ex };
}

export function dialogueSession(unitId: string): SessionSpec | null {
  const unit = getUnit(unitId);
  if (!unit) return null;
  const pool = wordsUpTo(getUnitIndex(unitId));
  const lines = unit.dialogues.flatMap((d) => d.lines);
  const all = unitSentences(unit);
  const ex: Exercise[] = [];
  lines.forEach((l, i) => {
    const order = [
      () => translateExercise(l, all),
      () => (listeningEnabled() && canBuild(l, 'listen') ? buildExercise(l, 'listen', all) : null),
      () => (canBuild(l, 'zh') ? buildExercise(l, 'zh', all) : null),
      () => fillExercise(l, unit.words, pool),
    ];
    for (let k = 0; k < order.length; k++) {
      const e = order[(i + k) % order.length]();
      if (e) {
        ex.push(e);
        break;
      }
    }
  });
  if (settings().speakingExercises && lines.length) ex.push({ kind: 'speak', sentence: pick(lines) });
  return { title: `${unit.title} · Dialog`, kind: 'dialogue', id: unitId, exercises: ex };
}

/** Sätze, die ein Wort enthalten */
function sentencesWith(word: string): Sentence[] {
  const ex = EXAMPLES[word] || [];
  return ex.map((e) => ({ ...e, words: e.tokens.filter((t) => WORDS[t]) }));
}

/** Nummer des Satzes unter den Beispielsätzen des Wortes (-1 = keiner davon) */
const sentenceIndex = (word: string, s: Sentence) => (EXAMPLES[word] || []).findIndex((e) => e.tokens === s.tokens);

/** Reihum der nächste Satz nach dem zuletzt gezeigten: wechselnde Sätze prägen ein Wort besser ein als immer derselbe */
function nextSentence(word: string, cands: Sentence[]): Sentence {
  const last = getState().srs[word]?.snt ?? -1;
  return cands.find((s) => sentenceIndex(word, s) > last) || cands[0];
}

/** Wort aus dem Kopf schreiben, möglichst als Lücke in einem Satz aus lauter bekannten Wörtern */
export function recallExercise(word: string): Exercise {
  const srs = getState().srs;
  const ss = sentencesWith(word).filter(
    (s) =>
      s.tokens.length <= 14 &&
      contentTokens(s).length >= 3 &&
      s.tokens.filter((t) => t === word).length === 1 &&
      s.tokens.every((t) => isPunct(t) || (WORDS[t] && srs[t])),
  );
  return ss.length ? { kind: 'recall', word, sentence: nextSentence(word, ss) } : { kind: 'recall', word };
}

/** Bedeutung abfragen, möglichst in einem Satz aus lauter bekannten Wörtern */
function readingExercise(word: string, pool: string[]): Exercise {
  const ex = mcExercise(word, 'meaning', pool);
  const srs = getState().srs;
  const ss = sentencesWith(word).filter(
    (s) => s.tokens.length <= 14 && contentTokens(s).length >= 2 && s.tokens.includes(word) && s.tokens.every((t) => isPunct(t) || (WORDS[t] && srs[t])),
  );
  return ss.length && ex.kind === 'mc' ? { ...ex, sentence: nextSentence(word, ss) } : ex;
}

/** Wiederholung nach SRS-Stand */
export function reviewSession(words: string[], title = 'Wiederholung'): SessionSpec {
  const srs = getState().srs;
  const learned = Object.keys(srs).filter((id) => WORDS[id]);
  const pool = learned.length >= 12 ? learned : WORD_LIST.slice(0, 200).map((w) => w.id);
  const ex: Exercise[] = [];
  words.forEach((w, i) => {
    const card = srs[w];
    const lvl = card ? (card.ivl >= SETTLED_IVL ? 2 : card.ivl >= 2 ? 1 : 0) : 0;
    const options: Array<() => Exercise | null> =
      lvl === 0
        ? [() => mcExercise(w, 'meaning', pool), () => mcExercise(w, 'hanzi', pool), () => (listeningEnabled() ? mcExercise(w, 'listen', pool) : null)]
        : lvl === 1
          ? [
              () => (listeningEnabled() ? mcExercise(w, 'listen', pool) : null),
              () => ({ kind: 'tone', word: w }),
              () => recallExercise(w),
              () => mcExercise(w, 'hanzi', pool),
              () => {
                const ss = sentencesWith(w).filter((x) => x.tokens.length <= 14);
                return ss.length ? fillExercise(nextSentence(w, ss), [w], pool) : null;
              },
            ]
          : [
              () => recallExercise(w),
              () => ({ kind: 'type', word: w }),
              () => writeExercise(w),
              () => {
                const ss = sentencesWith(w).filter((x) => canBuild(x, 'zh'));
                return ss.length ? buildExercise(nextSentence(w, ss), 'zh', ss.concat(sentencesWith(pick(learned) || w))) : null;
              },
              () => mcExercise(w, 'pinyin', pool),
            ];
    // Ältere Wörter: jedes zweite Mal nach der Bedeutung fragen, sonst würde das Lesen nie mehr geprüft
    if (lvl === 2 && card.reps % 2 === 0) {
      ex.push(readingExercise(w, pool));
      return;
    }
    for (let k = 0; k < options.length; k++) {
      const e = options[(i + k) % options.length]();
      if (e) {
        ex.push(e);
        break;
      }
    }
  });
  return { title, kind: 'review', exercises: shuffle(ex) };
}

/** 30-Tage-Check: für alle Wörter dieselbe Aufgabe, damit die Gruppen vergleichbar bleiben */
export function checkSession(words: string[]): SessionSpec {
  const learned = Object.keys(getState().srs).filter((id) => WORDS[id]);
  const pool = learned.length >= 12 ? learned : WORD_LIST.slice(0, 200).map((w) => w.id);
  return { title: '30-Tage-Check', kind: 'check', exercises: shuffle(words).map((w) => mcExercise(w, 'meaning', pool)) };
}

export type PracticeMode = 'listen' | 'write' | 'tones' | 'sentences' | 'speak' | 'pinyin' | 'measure' | 'recall' | 'order';

export function practiceSession(mode: PracticeMode, words: string[]): SessionSpec {
  const pool = words.length >= 8 ? words : WORD_LIST.slice(0, 150).map((w) => w.id);
  const ws = sample(words, 12);
  const sentPool: Sentence[] = [];
  const wordSet = new Set(words);
  for (const u of UNITS) {
    for (const s of unitSentences(u)) if (s.words.length && s.words.every((w) => wordSet.has(w))) sentPool.push(s);
  }
  const ex: Exercise[] = [];
  const title = { listen: 'Hörtraining', write: 'Schreibtraining', tones: 'Töne üben', sentences: 'Satzbau', speak: 'Sprechen', pinyin: 'Pinyin tippen', measure: 'Zählwörter', recall: 'Aus dem Kopf schreiben', order: 'Satzbau-Regeln üben' }[mode];
  if (mode === 'listen') {
    ws.slice(0, 7).forEach((w) => ex.push(mcExercise(w, 'listen', pool)));
    sample(sentPool, 5).forEach((s) => ex.push(canBuild(s, 'listen') ? buildExercise(s, 'listen', sentPool) : translateExercise(s, sentPool) || buildExercise(s, 'zh', sentPool)));
  } else if (mode === 'write') {
    ws.slice(0, 10).forEach((w) => {
      const chars = [...w].filter((c) => STROKE_MAP[c]);
      if (chars.length) ex.push({ kind: 'write', word: w, char: pick(chars) });
    });
  } else if (mode === 'tones') {
    ws.forEach((w) => ex.push({ kind: 'tone', word: w }));
  } else if (mode === 'measure') {
    let mw = measureWords(words);
    if (mw.length < 6) mw = measureWords(WORD_LIST.filter((w) => w.lvl <= 2).map((w) => w.id));
    sample(mw, 12).forEach((w) => {
      const e = measureExercise(w);
      if (e) ex.push(e);
    });
  } else if (mode === 'pinyin') {
    ws.forEach((w) => ex.push({ kind: 'type', word: w }));
  } else if (mode === 'recall') {
    ws.forEach((w) => ex.push(recallExercise(w)));
  } else if (mode === 'order') {
    // Nur Sätze mit einer Satzbau-Regel, reihum eine andere
    const easy = UNITS.slice(0, 5).flatMap((u) => u.sentences);
    const usable = (list: Sentence[]) => shuffle(list.filter((s) => contentTokens(s).length >= 3 && canBuild(s, 'zh'))).map((s) => ({ s, rule: orderHits(s)[0]?.rule })).filter((x) => x.rule);
    let left = usable(sentPool);
    if (left.length < 6) left = usable(easy);
    const others = left.map((x) => x.s);
    while (ex.length < 10 && left.length) {
      const round = new Set<string>();
      left = left.filter(({ s, rule }) => {
        if (round.has(rule) || ex.length >= 10) return true;
        round.add(rule);
        ex.push(buildExercise(s, 'zh', others));
        return false;
      });
    }
  } else if (mode === 'speak') {
    sample(sentPool.length ? sentPool : UNITS[0].sentences, 8).forEach((s) => ex.push({ kind: 'speak', sentence: s }));
  } else {
    const src = sample(sentPool.length >= 4 ? sentPool : UNITS.slice(0, 2).flatMap((u) => u.sentences), 10);
    src.forEach((s, i) => {
      const e = sentenceExercise(s, sentPool.length >= 4 ? sentPool : src, [], pool, i);
      if (e) ex.push(e);
    });
  }
  return { title, kind: 'practice', exercises: ex };
}

/** Einstufungstest: Wörter aller Einheiten vor targetUnit */
export function placementSession(targetUnitId: string): SessionSpec | null {
  const ui = getUnitIndex(targetUnitId);
  if (ui <= 0) return null;
  const prevUnits = UNITS.slice(0, ui);
  const words = prevUnits.flatMap((u) => u.words);
  const pool = words;
  const ex: Exercise[] = sample(words, 14).map((w, i) => mcExercise(w, (['meaning', 'hanzi', 'pinyin', 'listen'] as McMode[])[i % (listeningEnabled() ? 4 : 3)], pool));
  const sents = prevUnits.flatMap((u: Unit) => u.sentences);
  sample(sents, 6).forEach((s, i) => {
    const e = sentenceExercise(s, sents, [], pool, i);
    if (e) ex.push(e);
  });
  return { title: `Einstufungstest bis „${UNITS[ui].title}“`, kind: 'placement', id: targetUnitId, exercises: shuffle(ex), passMark: 0.8 };
}

// ---------- Zählwörter ----------
const COMMON_MEASURES = ['个', '本', '只', '条', '张', '件', '位', '辆', '杯', '双', '家', '块', '台', '座', '种', '次', '把', '份', '篇', '棵', '朵', '层', '门', '场', '套', '段', '瓶', '碗', '首', '节'];

export function measureExercise(word: string): Exercise | null {
  const w = WORDS[word];
  if (!w?.cl?.length) return null;
  const correct = w.cl.find((c) => c !== '个') || w.cl[0];
  const ds = sample(COMMON_MEASURES.filter((m) => m !== '个' && !w.cl!.includes(m)), 3);
  return { kind: 'measure', word, options: shuffle([correct, ...ds]) };
}

/** Wörter mit besonderem Zählwort (nicht nur 个) */
export function measureWords(pool: string[]): string[] {
  return pool.filter((id) => WORDS[id]?.cl?.some((c) => c !== '个'));
}

// ---------- Geschichten ----------

export function storySession(storyId: string): SessionSpec | null {
  const st = STORIES.find((x) => x.id === storyId);
  if (!st) return null;
  const ex: SectionedExercise[] = st.questions.map((q) => ({ kind: 'question', q: q.q, options: shuffle(q.options), answer: q.answer, story: st.id }));
  const pool = WORD_LIST.filter((w) => w.lvl <= st.level).map((w) => w.id);
  sample(st.sentences, 4).forEach((s, i) => {
    const e = sentenceExercise(s, st.sentences, s.words, pool, i + 1);
    if (e) ex.push(e);
  });
  return { title: `Geschichte: ${st.title}`, kind: 'story', id: st.id, exercises: ex };
}

// ---------- HSK-Prüfungssimulation ----------
export function examSession(level: number): SessionSpec {
  const units = UNITS.filter((u) => u.level <= level);
  const levelUnits = UNITS.filter((u) => u.level === level);
  const levelWords = levelUnits.flatMap((u) => u.words);
  const pool = units.flatMap((u) => u.words);
  const sents = levelUnits.flatMap((u) => unitSentences(u)).filter((s) => contentTokens(s).length >= 3);
  const ex: SectionedExercise[] = [];
  // Teil 1: Hören
  sample(levelWords, 5).forEach((w) => ex.push({ ...mcExercise(w, 'listen', pool), section: 'Hören' }));
  sample(sents, 5).forEach((s) => {
    const t = translateExercise(s, sents);
    if (t && t.kind === 'translate') ex.push({ ...t, hideText: true, section: 'Hören' });
  });
  // Teil 2: Lesen
  const read: SectionedExercise[] = [];
  sample(sents, 4).forEach((s) => {
    const f = fillExercise(s, levelWords, pool);
    if (f) read.push({ ...f, section: 'Lesen' });
  });
  sample(sents, 3).forEach((s) => {
    const t = translateExercise(s, sents);
    if (t) read.push({ ...t, section: 'Lesen' });
  });
  sample(levelWords, 3).forEach((w) => read.push({ ...mcExercise(w, 'meaning', pool), section: 'Lesen' }));
  const storyQs = STORIES.filter((st: Story) => st.level === level).flatMap((st) => st.questions.map((q) => ({ st, q })));
  sample(storyQs, 2).forEach(({ st, q }) => read.push({ kind: 'question', q: q.q, options: shuffle(q.options), answer: q.answer, story: st.id, expanded: true, section: 'Lesen' }));
  ex.push(...shuffle(read));
  // Teil 3: Schreiben
  const buildable = sents.filter((s) => contentTokens(s).length <= 10);
  sample(buildable, 4).forEach((s) => ex.push({ ...buildExercise(s, 'zh', sents), section: 'Schreiben' }));
  const mwLevel = measureWords(levelWords);
  const mw = mwLevel.length ? mwLevel : measureWords(pool);
  const m = mw.length ? measureExercise(pick(mw)) : null;
  if (m) ex.push({ ...m, section: 'Schreiben' });
  sample(levelWords.filter((w) => [...w].length <= 2), 1).forEach((w) => {
    const e = writeExercise(w);
    if (e) ex.push({ ...e, section: 'Schreiben' });
  });
  return { title: `HSK ${level} · Prüfungssimulation`, kind: 'exam', id: String(level), exercises: ex, passMark: 0.6, timed: true };
}

// ---------- Fehlerheft ----------
export function mistakesSession(entries: Sentence[]): SessionSpec {
  const pool = WORD_LIST.slice(0, 400).map((w) => w.id);
  const ex: Exercise[] = [];
  const all = entries.length >= 4 ? entries : [...entries, ...sample(UNITS[0].sentences, 4)];
  entries.slice(0, 12).forEach((s, i) => {
    const e = sentenceExercise(s, all, s.words, pool, i);
    if (e) ex.push(e);
  });
  return { title: 'Fehlerheft', kind: 'mistakes', exercises: shuffle(ex) };
}
