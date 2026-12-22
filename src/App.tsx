import { useEffect, useMemo, useState } from 'react';
import { useRoute, navigate } from './lib/router';
import { MissionScreen } from './screens/Mission';
import { BlitzScreen } from './screens/Blitz';
import { LevelExamScreen } from './screens/LevelExam';
import { useSettings, checkStreak } from './lib/store';
import { Icon, WordPopover } from './components/common';
import { LearnScreen, UnitScreen } from './screens/Learn';
import { PracticeScreen, FlashcardsScreen } from './screens/Practice';
import { DictionaryScreen, WordScreen } from './screens/Dictionary';
import { ReadHub, ReaderScreen, GrammarScreen } from './screens/Reading';
import { PinyinScreen } from './screens/PinyinCourse';
import { StrokeRulesScreen } from './screens/StrokeRules';
import { BausteineScreen } from './screens/Bausteine';
import { StoryScreen } from './screens/Stories';
import { CharScreen } from './screens/Characters';
import { ProfileScreen, SettingsScreen } from './screens/Profile';
import { Session } from './screens/Session';
import { SkyScreen } from './screens/Sky';
import {
  lessonSession,
  unitTestSession,
  grammarSession,
  dialogueSession,
  reviewSession,
  practiceSession,
  placementSession,
  storySession,
  basicsSession,
  bausteineSession,
  examSession,
  mistakesSession,
  checkSession,
  shuffle,
  type SessionSpec,
  type PracticeMode,
} from './lib/exercises';
import { dueWords, learnedWords, morningWords, weakWords } from './lib/srs';
import { checkWords } from './lib/experiment';
import { nextItem } from './lib/progress';
import { todayPlan, ROUND_SIZE } from './lib/today';
import { TodayHost } from './screens/Today';
import { ExperimentScreen } from './screens/Experiment';
import { TextLensScreen } from './screens/TextLens';
import { DuelScreen } from './screens/Duel';
import { UNITS, WORD_LIST, WORDS, getLessonInfo } from './data';
import { getState } from './lib/store';

const TABS = [
  { path: '/', match: ['', 'unit', 'sky'], icon: 'home', label: 'Lernen' },
  { path: '/practice', match: ['practice', 'flashcards', 'strokes', 'bausteine', 'experiment', 'duel', 'exam'], icon: 'dumbbell', label: 'Üben' },
  { path: '/read', match: ['read', 'grammar', 'story', 'lens'], icon: 'book', label: 'Lesen' },
  { path: '/dict', match: ['dict', 'word', 'char'], icon: 'search', label: 'Wörter' },
  { path: '/profile', match: ['profile', 'settings'], icon: 'user', label: 'Profil' },
];

function buildSession(allParts: string[]): { spec: SessionSpec | null; exit: string } {
  // „/heute“ am Ende: Teil des Heute-Ablaufs, danach geht es mit dem nächsten Schritt weiter
  const flow = allParts[allParts.length - 1] === 'heute';
  const parts = flow ? allParts.slice(0, -1) : allParts;
  const res = buildSessionInner(parts, flow);
  if (flow && res.spec) return { spec: { ...res.spec, flow: 'today' }, exit: '/' };
  return res;
}

function buildSessionInner(parts: string[], flow: boolean): { spec: SessionSpec | null; exit: string } {
  const [, kind, a, b] = parts;
  switch (kind) {
    case 'lesson': {
      const info = getLessonInfo(a);
      return { spec: lessonSession(a), exit: info ? `/unit/${info.unit.id}` : '/' };
    }
    case 'test':
      return { spec: unitTestSession(a), exit: `/unit/${a}` };
    case 'grammar':
      return { spec: grammarSession(a), exit: `/unit/${a}` };
    case 'dialogue':
      return { spec: dialogueSession(a), exit: `/unit/${a}` };
    case 'placement':
      return { spec: placementSession(a), exit: `/unit/${a}` };
    case 'review': {
      if (flow) {
        const words = todayPlan().reviews.slice(0, ROUND_SIZE);
        return { spec: words.length ? reviewSession(words, 'Heute: Wiederholen') : null, exit: '/' };
      }
      // Üben außer der Reihe: zuerst, was der Heute-Plan vorsieht, dann alles andere Fällige
      const planned = todayPlan().reviews;
      const due = [...planned, ...dueWords().filter((w) => !planned.includes(w))].slice(0, 15);
      const words = due.length ? due : shuffle(learnedWords()).slice(0, 12);
      return { spec: words.length ? reviewSession(words) : null, exit: '/practice' };
    }
    case 'check': {
      const words = checkWords().slice(0, 15);
      return { spec: words.length ? checkSession(words) : null, exit: '/experiment' };
    }
    case 'morning': {
      const words = morningWords().slice(0, 15);
      return { spec: words.length ? reviewSession(words, 'Morgen-Auffrischung') : null, exit: '/' };
    }
    case 'story':
      return { spec: storySession(a), exit: `/story/${a}` };
    case 'basics':
      return { spec: basicsSession(), exit: '/unit/h1u1' };
    case 'bausteine':
      return { spec: bausteineSession(a), exit: b === 'ov' ? '/bausteine' : `/unit/${a}` };
    case 'exam':
      return { spec: examSession(Number(a) || 1), exit: `/exam/${Number(a) || 1}` };
    case 'mistakes': {
      const entries = Object.values(getState().mistakes).sort((x, y) => y.n - x.n || y.last - x.last);
      return { spec: entries.length ? mistakesSession(entries) : null, exit: '/practice' };
    }
    case 'favorites': {
      const favs = shuffle(Object.keys(getState().favorites).filter((w) => WORDS[w])).slice(0, 15);
      return { spec: favs.length ? reviewSession(favs, 'Merkliste') : null, exit: '/practice' };
    }
    case 'weak':
      return { spec: reviewSession(weakWords(12), 'Schwache Wörter'), exit: '/practice' };
    case 'practice': {
      const words = b === 'learned' ? learnedWords() : UNITS.filter((u) => u.level === Number(b)).flatMap((u) => u.words);
      return { spec: practiceSession(a as PracticeMode, words), exit: '/practice' };
    }
    case 'tonedrill': {
      const n = Number(a) || 1;
      const learned = new Set(learnedWords());
      let cands = WORD_LIST.filter((w) => w.s.length === n && w.lvl > 0 && w.lvl <= 2);
      const known = cands.filter((w) => learned.has(w.id));
      if (known.length >= 10) cands = known;
      const words = shuffle(cands).slice(0, 12);
      return {
        spec: { title: n === 1 ? 'Töne: einzelne Silben' : 'Töne: Tonpaare', kind: 'practice', exercises: words.map((w) => ({ kind: 'tone' as const, word: w.id })) },
        exit: '/pinyin',
      };
    }
  }
  return { spec: null, exit: '/' };
}

function SessionHost({ parts }: { parts: string[] }) {
  const [round, setRound] = useState(0);
  const key = parts.join('/');
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const { spec, exit } = useMemo(() => buildSession(parts), [key, round]);
  if (!spec || !spec.exercises.length)
    return (
      <div className="screen center-screen">
        <div className="done-emoji">🌤️</div>
        <h2>Gerade nichts zu tun</h2>
        <p className="muted">Hier gibt es im Moment keine Aufgaben. Lerne zuerst neue Wörter in einer Lektion.</p>
        <button className="btn btn-primary" onClick={() => navigate(exit, true)}>
          Zurück
        </button>
      </div>
    );
  return <Session key={`${key}#${round}`} spec={spec} onExit={() => navigate(exit, true)} onRestart={() => setRound((r) => r + 1)} />;
}

export default function App() {
  const parts = useRoute();
  const settings = useSettings();
  const [offlineReady, setOfflineReady] = useState(false);

  useEffect(() => {
    checkStreak();
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'system') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  useEffect(() => {
    const h = () => {
      setOfflineReady(true);
      setTimeout(() => setOfflineReady(false), 4000);
    };
    window.addEventListener('hanzi-offline-ready', h);
    return () => window.removeEventListener('hanzi-offline-ready', h);
  }, []);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [parts.join('/')]);

  // Lücken zwischen Wörtern: auf HSK 1 deutlich, danach kleiner, weil echte Texte keine haben
  useEffect(() => {
    const level = nextItem(getState())?.unit.level ?? 4;
    const gap = settings.wordGaps ? ['0.45em', '0.3em', '0.2em', '0.1em'][level - 1] ?? '0.1em' : '0';
    document.documentElement.style.setProperty('--word-gap', gap);
  }, [settings.wordGaps, parts.join('/')]);

  const [p0, p1, p2] = parts;
  if (p0 === 'learn' && p1 === 'today') return <TodayHost />;
  if (p0 === 'learn' && p1 === 'mission') return (<><MissionScreen key={p2} unitId={p2} flow={parts[3] === 'heute'} /><WordPopover /></>);
  if (p0 === 'learn' && p1 === 'blitz') return <BlitzScreen key={p2} unitId={p2} flow={parts[3] === 'heute'} />;
  if (p0 === 'learn') return (<><SessionHost parts={parts} /><WordPopover /></>);
  if (p0 === 'flashcards') return <FlashcardsScreen source={p1 || 'due'} />;

  let screen;
  switch (p0) {
    case undefined:
      screen = <LearnScreen />;
      break;
    case 'unit':
      screen = <UnitScreen id={p1} />;
      break;
    case 'practice':
      screen = <PracticeScreen />;
      break;
    case 'dict':
      screen = <DictionaryScreen />;
      break;
    case 'word':
      screen = <WordScreen id={p1} />;
      break;
    case 'read':
      screen = p1 ? <ReaderScreen unitId={p1} /> : <ReadHub />;
      break;
    case 'grammar':
      screen = <GrammarScreen unitId={p1} index={p2 !== undefined ? Number(p2) : undefined} />;
      break;
    case 'pinyin':
      screen = <PinyinScreen />;
      break;
    case 'strokes':
      screen = <StrokeRulesScreen />;
      break;
    case 'bausteine':
      screen = <BausteineScreen focus={p1} />;
      break;
    case 'experiment':
      screen = <ExperimentScreen />;
      break;
    case 'exam':
      screen = <LevelExamScreen level={Number(p1) || 1} flow={p2 === 'heute'} />;
      break;
    case 'duel':
      screen = <DuelScreen code={p1} />;
      break;
    case 'lens':
      screen = <TextLensScreen />;
      break;
    case 'story':
      screen = <StoryScreen id={p1} />;
      break;
    case 'char':
      screen = <CharScreen c={p1} />;
      break;
    case 'sky':
      screen = <SkyScreen />;
      break;
    case 'profile':
      screen = <ProfileScreen />;
      break;
    case 'settings':
      screen = <SettingsScreen />;
      break;
    default:
      screen = <LearnScreen />;
  }
  const active = TABS.find((t) => t.match.includes(p0 ?? '')) || (p0 === 'pinyin' ? TABS[0] : TABS[0]);
  return (
    <div className="app">
      <main className="main">{screen}</main>
      <nav className="tabbar">
        {TABS.map((t) => (
          <button key={t.path} className={`tab ${t === active ? 'on' : ''}`} onClick={() => navigate(t.path)}>
            <Icon name={t.icon} size={24} />
            <span>{t.label}</span>
          </button>
        ))}
      </nav>
      <WordPopover />
      {offlineReady && (
        <div className="toast" onClick={() => setOfflineReady(false)}>
          ✓ Die App ist jetzt offline verfügbar.
        </div>
      )}
    </div>
  );
}
