import { useMemo, useState } from 'react';
import { LEVELS, UNITS, WORDS, EXAMPLES, sentenceText } from '../data';
import { useAppState } from '../lib/store';
import { dueWords, learnedWords, weakWords, gradeCard, settleWord, type Grade } from '../lib/srs';
import { navigate } from '../lib/router';
import { Icon, Header, AudioButton, Pinyin, ProgressBar, ChineseText } from '../components/common';
import { TopStats } from './Learn';
import { shuffle } from '../lib/exercises';
import { addXp, getState } from '../lib/store';
import { evaluateAchievements } from '../lib/achievements';
import { playSound } from '../lib/sound';

const MODES = [
  { id: 'listen', icon: 'ear', title: 'Hörtraining', desc: 'Wörter und Sätze verstehen' },
  { id: 'sentences', icon: 'puzzle', title: 'Satzbau', desc: 'Sätze übersetzen und bauen' },
  { id: 'tones', icon: 'music', title: 'Töne', desc: 'Töne hören und erkennen' },
  { id: 'write', icon: 'pen', title: 'Schreiben', desc: 'Schriftzeichen Strich für Strich' },
  { id: 'pinyin', icon: 'keyboard', title: 'Pinyin tippen', desc: 'Aussprache aufschreiben' },
  { id: 'speak', icon: 'mic', title: 'Sprechen', desc: 'Nachsprechen und vergleichen' },
  { id: 'measure', icon: 'cards', title: 'Zählwörter', desc: '一本书, 一只猫 …' },
];

export function PracticeScreen() {
  useAppState((s) => s.srs);
  const favorites = useAppState((s) => s.favorites);
  const mistakes = useAppState((s) => s.mistakes);
  const exams = useAppState((s) => s.exams);
  const favCount = Object.keys(favorites).length;
  const mistakeCount = Object.keys(mistakes).length;
  const [source, setSource] = useState<string>('learned');
  const due = dueWords();
  const learned = learnedWords();
  const weak = weakWords();
  const sourceWords = source === 'learned' ? learned : UNITS.filter((u) => u.level === Number(source)).flatMap((u) => u.words);
  return (
    <div className="screen">
      <header className="home-head">
        <h1 className="screen-title">Üben</h1>
        <TopStats />
      </header>

      <div className="card review-card">
        <div>
          <div className="review-num">{due.length}</div>
          <div className="muted">fällige Wörter</div>
        </div>
        <div className="review-meta small muted">
          {learned.length} Wörter gelernt
          <br />
          Spaced Repetition: Wörter kommen genau dann wieder, wenn du sie fast vergessen hättest.
        </div>
        <div className="review-actions">
          <button className="btn btn-primary" disabled={!due.length} onClick={() => navigate('/learn/review')}>
            <Icon name="refresh" size={18} /> Wiederholen
          </button>
          <button className="btn" disabled={!learned.length} onClick={() => navigate('/flashcards/due')}>
            <Icon name="cards" size={18} /> Karteikarten
          </button>
        </div>
      </div>

      {weak.length >= 4 && (
        <button className="banner card" onClick={() => navigate('/learn/weak')}>
          <Icon name="target" />
          <span>
            <strong>Schwache Wörter</strong> gezielt üben ({weak.length})
          </span>
          <Icon name="chev" />
        </button>
      )}

      <div className="row gap two-col">
        <button className="card mini-card" disabled={!favCount} onClick={() => navigate('/learn/favorites')}>
          <span className="mini-icon">★</span>
          <span>
            <strong>Merkliste</strong>
            <span className="small muted block">{favCount ? `${favCount} ${favCount === 1 ? 'Wort' : 'Wörter'} üben` : 'Wörter mit ★ markieren'}</span>
          </span>
        </button>
        <button className="card mini-card" disabled={!mistakeCount} onClick={() => navigate('/learn/mistakes')}>
          <span className="mini-icon">📕</span>
          <span>
            <strong>Fehlerheft</strong>
            <span className="small muted block">{mistakeCount ? `${mistakeCount} ${mistakeCount === 1 ? 'Satz' : 'Sätze'} wiederholen` : 'Noch keine Fehler'}</span>
          </span>
        </button>
      </div>

      <button className="banner card" onClick={() => navigate('/duel')}>
        <Icon name="bolt" />
        <span>
          <strong>Freund-Duell:</strong> 10 Wörter, wer ist schneller?
        </span>
        <Icon name="chev" />
      </button>

      <h3 className="section-title">HSK-Prüfungssimulation</h3>
      <p className="small muted">Hören, Lesen und Schreiben wie in der echten Prüfung – mit Zeitmessung und Auswertung. Bestanden ab 60 %.</p>
      <div className="exam-grid">
        {LEVELS.map((l) => {
          const e = exams[String(l.level)];
          return (
            <button key={l.level} className="card exam-card" style={{ ['--lc' as string]: l.color }} onClick={() => navigate(`/learn/exam/${l.level}`)}>
              <span className="exam-level">{l.title}</span>
              <span className="small muted">{l.subtitle}</span>
              <span className="small">{e ? `Bestes: ${Math.round(e.best * 100)} % ${e.passed ? '✅' : ''}` : 'Noch nicht versucht'}</span>
            </button>
          );
        })}
      </div>

      <h3 className="section-title">Trainingsmodi</h3>
      <div className="seg seg-wide">
        <button className={source === 'learned' ? 'on' : ''} onClick={() => setSource('learned')}>
          Gelernt ({learned.length})
        </button>
        {LEVELS.map((l) => (
          <button key={l.level} className={source === String(l.level) ? 'on' : ''} onClick={() => setSource(String(l.level))}>
            {l.title}
          </button>
        ))}
      </div>
      {source === 'learned' && learned.length < 4 && <p className="small muted">Schließe zuerst ein paar Lektionen ab – oder wähle eine HSK-Stufe zum freien Üben.</p>}
      <div className="mode-grid">
        {MODES.map((m) => (
          <button
            key={m.id}
            className="mode card"
            disabled={sourceWords.length < 4}
            onClick={() => navigate(`/learn/practice/${m.id}/${source}`)}
          >
            <span className="mode-icon">
              <Icon name={m.icon} size={26} />
            </span>
            <span className="mode-title">{m.title}</span>
            <span className="small muted">{m.desc}</span>
          </button>
        ))}
        <button className="mode card" disabled={sourceWords.length < 4} onClick={() => navigate(`/flashcards/${source}`)}>
          <span className="mode-icon">
            <Icon name="cards" size={26} />
          </span>
          <span className="mode-title">Karteikarten</span>
          <span className="small muted">Klassisch aufdecken & bewerten</span>
        </button>
        <button className="mode card" onClick={() => navigate('/pinyin')}>
          <span className="mode-icon">
            <Icon name="music" size={26} />
          </span>
          <span className="mode-title">Pinyin-Kurs</span>
          <span className="small muted">Töne, Laute, Silbentabelle</span>
        </button>
        <button className="mode card" onClick={() => navigate('/strokes')}>
          <span className="mode-icon">
            <Icon name="pen" size={26} />
          </span>
          <span className="mode-title">Strichfolge-Regeln</span>
          <span className="small muted">In welcher Reihenfolge man schreibt</span>
        </button>
        <button className="mode card" onClick={() => navigate('/bausteine')}>
          <span className="mode-icon">
            <Icon name="cards" size={26} />
          </span>
          <span className="mode-title">Zeichen-Bausteine</span>
          <span className="small muted">40 Grundteile, aus denen Zeichen bestehen</span>
        </button>
        <button className="mode card" onClick={() => navigate('/experiment')}>
          <span className="mode-icon">
            <Icon name="target" size={26} />
          </span>
          <span className="mode-title">Was wirkt bei dir?</span>
          <span className="small muted">Lernmethoden im 30-Tage-Vergleich</span>
        </button>
      </div>
    </div>
  );
}

// ---------- Karteikarten (selbst bewerten) ----------
export function FlashcardsScreen({ source }: { source: string }) {
  const srs = useAppState((s) => s.srs);
  const cards = useMemo(() => {
    let ids: string[];
    if (source === 'due') {
      ids = dueWords();
      if (!ids.length) ids = shuffle(learnedWords()).slice(0, 20);
    } else if (source === 'learned') ids = shuffle(learnedWords());
    else if (source === 'fav') ids = shuffle(Object.keys(getState().favorites).filter((w) => WORDS[w]));
    else ids = shuffle(UNITS.filter((u) => u.level === Number(source)).flatMap((u) => u.words));
    return ids.slice(0, 20);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [source]);
  // Nicht gewusste Karten kommen wieder, bis sie einmal sitzen
  const [again, setAgain] = useState<string[]>([]);
  const deck = [...cards, ...again];
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [dir, setDir] = useState<'zh' | 'de'>('zh');
  const [count, setCount] = useState({ good: 0, again: 0 });
  const [finished, setFinished] = useState(false);
  const start = useMemo(() => Date.now(), []);

  if (!deck.length)
    return (
      <div className="screen">
        <Header title="Karteikarten" onBack={() => navigate('/practice')} />
        <p>Keine Karten vorhanden. Lerne zuerst ein paar Wörter!</p>
      </div>
    );

  if (finished) {
    return (
      <div className="session-done">
        <div className="done-emoji">🃏</div>
        <h1>Stapel durch!</h1>
        <p className="muted">
          {count.good} sofort gewusst{count.again > 0 && ` · ${count.again} erst nach Wiederholung`}
        </p>
        <button className="btn btn-primary btn-block" onClick={() => navigate('/practice', true)}>
          Weiter
        </button>
      </div>
    );
  }

  const w = WORDS[deck[i]];
  const ex = EXAMPLES[w.id]?.[0];
  const rate = (g: Grade) => {
    const first = i < cards.length;
    if (first && srs[w.id]) gradeCard(w.id, g);
    if (!first && g > 0) settleWord(w.id);
    if (g === 0) setAgain([...again, w.id]);
    playSound(g === 0 ? 'wrong' : 'correct');
    // gezählt wird nur der erste Versuch
    const c = first ? { good: count.good + (g > 0 ? 1 : 0), again: count.again + (g === 0 ? 1 : 0) } : count;
    setCount(c);
    setFlipped(false);
    if (g > 0 && i + 1 >= deck.length) {
      addXp(Math.max(3, c.good), Math.round((Date.now() - start) / 1000), cards.length, c.good);
      evaluateAchievements();
      playSound('complete');
      setFinished(true);
    } else setI(i + 1);
  };

  return (
    <div className="session">
      <div className="session-top">
        <button className="icon-btn" onClick={() => navigate('/practice')} aria-label="Beenden">
          <Icon name="close" />
        </button>
        <ProgressBar value={i / deck.length} />
        <button className="btn btn-sm" onClick={() => setDir(dir === 'zh' ? 'de' : 'zh')} title="Richtung wechseln">
          {dir === 'zh' ? '中→DE' : 'DE→中'}
        </button>
      </div>
      <div className="session-body">
        <div className={`flashcard card ${flipped ? 'flipped' : ''}`} onClick={() => setFlipped(true)}>
          {dir === 'zh' || flipped ? (
            <div className="fc-front">
              <span className="hz fc-hz" lang="zh-CN">{w.h}</span>
              {flipped && <Pinyin p={w.p} className="fc-py" />}
              <AudioButton text={w.h} size="lg" autoplay={flipped || dir === 'zh'} />
            </div>
          ) : (
            <div className="fc-front">
              <div className="fc-de">{w.g}</div>
            </div>
          )}
          {flipped ? (
            <div className="fc-back">
              <div className="fc-de">{w.g}</div>
              {ex && (
                <div className="fc-ex">
                  <ChineseText tokens={ex.tokens} pinyin={ex.pinyin} size="sm" highlight={[w.id]} />
                  <AudioButton text={sentenceText(ex)} size="sm" />
                  <div className="small muted">{ex.de}</div>
                </div>
              )}
            </div>
          ) : (
            <div className="fc-hint muted">Tippen zum Aufdecken</div>
          )}
        </div>
      </div>
      <div className="session-foot">
        {flipped ? (
          <div className="grade-row">
            <button className="btn grade g0" onClick={() => rate(0)}>
              Nochmal
            </button>
            <button className="btn grade g1" onClick={() => rate(1)}>
              Schwer
            </button>
            <button className="btn grade g2" onClick={() => rate(2)}>
              Gut
            </button>
            <button className="btn grade g3" onClick={() => rate(3)}>
              Leicht
            </button>
          </div>
        ) : (
          <button className="btn btn-primary btn-block" onClick={() => setFlipped(true)}>
            Aufdecken
          </button>
        )}
      </div>
    </div>
  );
}
