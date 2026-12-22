import { MISSIONS, UNITS } from '../data';
import { getState, setState, type AppState } from './store';
import { levelComplete, unitComplete } from './progress';

export interface Achievement {
  id: string;
  icon: string;
  title: string;
  desc: string;
  check: (s: AppState) => boolean;
}

const learnedCount = (s: AppState) => Object.keys(s.srs).length;
const masteredCount = (s: AppState) => Object.values(s.srs).filter((c) => c.ivl >= 21).length;
const lessonsDone = (s: AppState) => Object.values(s.lessons).filter((l) => l.done && l.count > 0).length;

export const ACHIEVEMENTS: Achievement[] = [
  { id: 'first', icon: '🌱', title: 'Erster Schritt', desc: 'Schließe deine erste Lektion ab.', check: (s) => lessonsDone(s) >= 1 },
  { id: 'l10', icon: '📗', title: 'Fleißig', desc: 'Schließe 10 Lektionen ab.', check: (s) => lessonsDone(s) >= 10 },
  { id: 'l50', icon: '📚', title: 'Bücherwurm', desc: 'Schließe 50 Lektionen ab.', check: (s) => lessonsDone(s) >= 50 },
  { id: 'l150', icon: '🏯', title: 'Meisterschüler', desc: 'Schließe 150 Lektionen ab.', check: (s) => lessonsDone(s) >= 150 },
  { id: 'w50', icon: '🔤', title: '50 Wörter', desc: 'Lerne 50 Wörter.', check: (s) => learnedCount(s) >= 50 },
  { id: 'w150', icon: '🀄', title: '150 Wörter', desc: 'Lerne 150 Wörter – so viele hat HSK 1.', check: (s) => learnedCount(s) >= 150 },
  { id: 'w300', icon: '🧧', title: '300 Wörter', desc: 'Lerne 300 Wörter.', check: (s) => learnedCount(s) >= 300 },
  { id: 'w600', icon: '🐉', title: '600 Wörter', desc: 'Lerne 600 Wörter.', check: (s) => learnedCount(s) >= 600 },
  { id: 'w1200', icon: '👑', title: 'Wortschatz-Kaiser', desc: 'Lerne 1200 Wörter.', check: (s) => learnedCount(s) >= 1200 },
  { id: 'm100', icon: '💎', title: 'Fest verankert', desc: 'Beherrsche 100 Wörter sicher (Intervall ≥ 3 Wochen).', check: (s) => masteredCount(s) >= 100 },
  { id: 's3', icon: '🔥', title: 'Am Ball', desc: '3 Tage in Folge lernen.', check: (s) => s.streak.best >= 3 },
  { id: 's7', icon: '🔥', title: 'Eine Woche', desc: '7 Tage in Folge lernen.', check: (s) => s.streak.best >= 7 },
  { id: 's30', icon: '🌋', title: 'Ein Monat', desc: '30 Tage in Folge lernen.', check: (s) => s.streak.best >= 30 },
  { id: 's100', icon: '☄️', title: 'Unaufhaltsam', desc: '100 Tage in Folge lernen.', check: (s) => s.streak.best >= 100 },
  { id: 'xp1000', icon: '⭐', title: '1000 XP', desc: 'Sammle 1000 Erfahrungspunkte.', check: (s) => s.xp >= 1000 },
  { id: 'xp10000', icon: '🌟', title: '10 000 XP', desc: 'Sammle 10 000 Erfahrungspunkte.', check: (s) => s.xp >= 10000 },
  { id: 'unit1', icon: '🎓', title: 'Erste Einheit', desc: 'Bestehe deinen ersten Einheitentest.', check: (s) => UNITS.some((u) => unitComplete(s, u)) },
  { id: 'hsk1', icon: '🥉', title: 'HSK 1 geschafft', desc: 'Schließe alle Einheiten von HSK 1 ab.', check: (s) => levelComplete(s, 1) },
  { id: 'hsk2', icon: '🥈', title: 'HSK 2 geschafft', desc: 'Schließe alle Einheiten von HSK 2 ab.', check: (s) => levelComplete(s, 2) },
  { id: 'hsk3', icon: '🥇', title: 'HSK 3 geschafft (A2)', desc: 'Schließe alle Einheiten von HSK 3 ab.', check: (s) => levelComplete(s, 3) },
  { id: 'hsk4', icon: '🏆', title: 'HSK 4 geschafft (B1)', desc: 'Schließe alle Einheiten von HSK 4 ab.', check: (s) => levelComplete(s, 4) },
  { id: 'perfect', icon: '💯', title: 'Fehlerfrei', desc: 'Schließe eine Lektion ohne Fehler ab.', check: (s) => Object.entries(s.lessons).some(([id, l]) => !id.endsWith('-blitz') && l.best >= 3 && l.count > 0) },
  { id: 'reader', icon: '📜', title: 'Leseratte', desc: 'Lies 10 Dialoge.', check: (s) => Object.keys(s.readDialogues).length >= 10 },
  { id: 'story1', icon: '📖', title: 'Erste Geschichte', desc: 'Lies eine Geschichte und beantworte die Fragen.', check: (s) => Object.keys(s.readStories || {}).length >= 1 },
  { id: 'story12', icon: '📚', title: 'Geschichtenerzähler', desc: 'Lies 12 Geschichten.', check: (s) => Object.keys(s.readStories || {}).length >= 12 },
  { id: 'exam1', icon: '📝', title: 'Prüfungsreif', desc: 'Bestehe eine HSK-Prüfungssimulation.', check: (s) => Object.values(s.exams || {}).some((e) => e.passed) },
  { id: 'exam4', icon: '🎖️', title: 'HSK 4 Simulation', desc: 'Bestehe die HSK-4-Prüfungssimulation.', check: (s) => !!s.exams?.['4']?.passed },
  { id: 'mission1', icon: '🎭', title: 'Bühnenreif', desc: 'Schließe deine erste Rollen-Mission ab.', check: (s) => MISSIONS.some((m) => s.lessons[`${m.unit}-mission`]?.done) },
  { id: 'missions', icon: '🎬', title: 'Hauptrolle', desc: 'Schließe alle Rollen-Missionen ab.', check: (s) => MISSIONS.every((m) => s.lessons[`${m.unit}-mission`]?.done) },
  { id: 'blitz1', icon: '⚡', title: 'Blitzsieg', desc: 'Besiege einen Endgegner in der Blitzrunde.', check: (s) => Object.entries(s.lessons).some(([id, l]) => id.endsWith('-blitz') && l.done) },
  { id: 'fav10', icon: '⭐', title: 'Sammler', desc: 'Setze 10 Wörter auf deine Merkliste.', check: (s) => Object.keys(s.favorites || {}).length >= 10 },
  { id: 'answers1000', icon: '🎯', title: '1000 Antworten', desc: 'Beantworte 1000 Aufgaben.', check: (s) => s.stats.answers >= 1000 },
];

/** Neue Erfolge vergeben; gibt die neu erreichten zurück */
export function evaluateAchievements(): Achievement[] {
  const s = getState();
  const fresh = ACHIEVEMENTS.filter((a) => !s.achievements[a.id] && a.check(s));
  if (fresh.length) {
    const now = Date.now();
    setState((st) => ({ ...st, achievements: { ...st.achievements, ...Object.fromEntries(fresh.map((a) => [a.id, now])) } }));
  }
  return fresh;
}
