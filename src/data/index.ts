import courseJson from './generated/course.json';
import wordsJson from './generated/words.json';
import syllablesJson from './generated/syllables.json';
import strokeMapJson from './generated/strokemap.json';
import charsJson from './generated/chars.json';
import bausteineJson from './generated/bausteine.json';

export interface Sentence {
  tokens: string[];
  pinyin: string[];
  de: string;
  words: string[];
}
export interface DialogueLine extends Sentence {
  who: string;
}
export interface Dialogue {
  title: string;
  names: Record<string, string>;
  lines: DialogueLine[];
}
export type GrammarBlock = { p: string } | { ex: Sentence } | { row: string[] };
export interface Grammar {
  title: string;
  blocks: GrammarBlock[];
}
export interface Lesson {
  id: string;
  words: string[];
  sentences: number[];
}
export interface Unit {
  id: string;
  level: number;
  title: string;
  subtitle: string;
  icon: string;
  words: string[];
  sentences: Sentence[];
  grammar: Grammar[];
  dialogues: Dialogue[];
  lessons: Lesson[];
}
export interface Level {
  level: number;
  title: string;
  subtitle: string;
  color: string;
  units: string[];
}
export interface Word {
  id: string;
  h: string;
  t: string;
  p: string;
  s: string[];
  g: string;
  en: string[];
  lvl: number;
  unit: string;
  /** Zählwörter */
  cl?: string[];
}
export interface StoryQuestion {
  q: string;
  answer: string;
  options: string[];
}
export interface Story {
  id: string;
  level: number;
  title: string;
  icon: string;
  after: string;
  sentences: Sentence[];
  questions: StoryQuestion[];
}
export interface MissionTurn {
  /** Satz des Gegenübers */
  say: Sentence;
  /** Regieanweisung davor */
  scene?: string;
  /** drei Antworten, genau eine passt; leer = Schluss */
  options: { s: Sentence; ok: boolean; hint?: string }[];
}
/** Rollen-Mission: ein Gespräch, in dem man selbst antwortet */
export interface Mission {
  id: string;
  unit: string;
  title: string;
  icon: string;
  who: string;
  intro: string;
  goals: string[];
  turns: MissionTurn[];
}
export interface CharInfo {
  /** HSK-Stufe des ersten Vorkommens */
  l: number;
  /** Strichzahl */
  n: number;
  /** Aussprachen (häufigste zuerst) */
  p: string[];
  /** deutsche Bedeutung des Einzelzeichens */
  g: string;
  /** Radikal */
  r?: string;
  /** Häufigkeitsrang */
  f?: number;
  /** Bausteine (Teile), aus denen das Zeichen besteht */
  z?: string[];
  /** Merkhilfe (kleine Geschichte) */
  m?: string;
  /** Teil, der den Klang gibt */
  k?: string;
}
export interface Teil {
  /** deutscher Name ('' = unbekannt) */
  g: string;
  /** Aussprache */
  p?: string;
  /** Grundform, wenn der Teil ein Lektion-Baustein ist */
  b?: string;
}
export interface Baustein {
  /** Grundform zuerst, dann Varianten */
  forms: string[];
  name: string;
  text: string;
  /** Beispielzeichen */
  ex: string[];
}
export interface GlossEntry {
  h: string;
  p: string;
  g: string;
}
export interface Example {
  tokens: string[];
  pinyin: string[];
  de: string;
}

const course = courseJson as unknown as { levels: Level[]; units: Unit[]; stories: Story[]; missions: Mission[] };
const wdata = wordsJson as unknown as {
  words: Record<string, Word>;
  glossary: Record<string, GlossEntry>;
  /** Verweise auf Sätze in course.json, siehe scripts/build-data.mjs */
  examples: Record<string, number[][]>;
};

export const LEVELS: Level[] = course.levels;
export const UNITS: Unit[] = course.units;
export const STORIES: Story[] = course.stories;
export const MISSIONS: Mission[] = course.missions;
export const CHARS: Record<string, CharInfo> = charsJson as Record<string, CharInfo>;
const bdata = bausteineJson as unknown as { groups: Baustein[][]; teile: Record<string, Teil> };
/** Zeichen-Bausteine in Lektionsgruppen */
export const BAUSTEIN_GROUPS: Baustein[][] = bdata.groups;
export const TEILE: Record<string, Teil> = bdata.teile;
export const getStory = (id: string) => STORIES.find((s) => s.id === id);
export const WORDS: Record<string, Word> = wdata.words;
export const WORD_LIST: Word[] = UNITS.flatMap((u) => u.words.map((w) => WORDS[w]));
export const GLOSSARY: Record<string, GlossEntry> = wdata.glossary;
/** Beispielsätze je Wort (dieselben Objekte wie in den Einheiten, nichts doppelt im Speicher) */
export const EXAMPLES: Record<string, Example[]> = Object.fromEntries(
  Object.entries(wdata.examples).map(([w, refs]) => [
    w,
    refs.map(([ui, kind, a, b]) => {
      const u = UNITS[ui];
      if (kind === 0) return u.sentences[a];
      if (kind === 1) return u.dialogues[a].lines[b];
      return (u.grammar[a].blocks[b] as { ex: Sentence }).ex;
    }),
  ]),
);
export const SYLLABLES: Record<string, Record<string, string>> = syllablesJson as Record<string, Record<string, string>>;
export const STROKE_MAP: Record<string, number> = strokeMapJson as Record<string, number>;

const unitById = new Map(UNITS.map((u) => [u.id, u]));
const unitIndex = new Map(UNITS.map((u, i) => [u.id, i]));
const lessonIndex = new Map<string, { unit: Unit; index: number }>();
UNITS.forEach((u) => u.lessons.forEach((l, i) => lessonIndex.set(l.id, { unit: u, index: i })));

const missionByUnit = new Map(MISSIONS.map((m) => [m.unit, m]));
export const missionOf = (unitId: string) => missionByUnit.get(unitId);
export const getUnit = (id: string) => unitById.get(id);
export const getUnitIndex = (id: string) => unitIndex.get(id) ?? -1;
export const getLessonInfo = (id: string) => lessonIndex.get(id);
export const levelOf = (lvl: number) => LEVELS.find((l) => l.level === lvl)!;

/** Alle Sätze einer Einheit (Beispielsätze + Dialogzeilen + Grammatikbeispiele) */
export function unitSentences(u: Unit): Sentence[] {
  return [
    ...u.sentences,
    ...u.dialogues.flatMap((d) => d.lines),
    ...u.grammar.flatMap((g) => g.blocks.flatMap((b) => ('ex' in b ? [b.ex] : []))),
  ];
}

/** Bedeutung eines beliebigen Tokens (Lernwort oder Glossar) */
export function lookup(token: string): { h: string; p: string; g: string; word?: Word } | null {
  const w = WORDS[token];
  if (w) return { h: w.h, p: w.p, g: w.g, word: w };
  const g = GLOSSARY[token];
  if (g) return { h: g.h, p: g.p, g: g.g };
  return null;
}

export const isPunct = (t: string) => /^[。，、？！：；“”‘’（）《》…—.,?!:;"'()~·\-]+$/u.test(t);

/** Satz als zusammenhängender Text (ohne Leerzeichen) */
export const sentenceText = (s: { tokens: string[] }) => s.tokens.join('');

/** Kurze Bedeutung (erster Teil der Glosse) */
export const shortGloss = (g: string) => g.split(/[;；]/)[0].trim();

/** Wörter, die ein Zeichen enthalten */
export function wordsWithChar(c: string): Word[] {
  return WORD_LIST.filter((w) => w.h.includes(c));
}
