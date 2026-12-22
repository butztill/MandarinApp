import { Tile } from '../components/Tokens';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { WORDS, getUnit, shortGloss } from '../data';
import { addXp, getState, markLesson, markTried } from '../lib/store';
import { needsPinyin } from '../lib/srs';
import { evaluateAchievements, type Achievement } from '../lib/achievements';
import { navigate } from '../lib/router';
import { playSound, vibrate } from '../lib/sound';
import { BLITZ_MS, BOSS_HP, COMBO_FROM, PENALTY_MS, blitzQuestions, blitzStars, bossOf, hitDamage } from '../lib/blitz';
import { Header, Icon, Pinyin, ProgressBar } from '../components/common';
import { StationDone } from '../components/StationDone';
import { Later } from './Mission';

const TICK = 100;

export function BlitzScreen({ unitId, flow }: { unitId: string; flow: boolean }) {
  const [round, setRound] = useState(0);
  const exit = `/unit/${unitId}`;
  if (!getUnit(unitId))
    return (
      <div className="screen">
        <Header title="Blitzrunde" onBack={() => navigate('/', true)} />
        <p className="muted">Diese Blitzrunde gibt es nicht.</p>
      </div>
    );
  if (round > 0) return <BlitzPlay key={round} unitId={unitId} flow={flow} exit={exit} onRestart={() => setRound((r) => r + 1)} />;
  const boss = bossOf(unitId);
  return (
    <div className="screen">
      <Header title="Blitzrunde" onBack={() => navigate(flow ? '/' : exit, true)} />
      <div className="card station-intro">
        <Tile c={boss.icon} size="l" />
        <h1>{boss.name}</h1>
        <p>
          Besiege ihn in {BLITZ_MS / 1000} Sekunden mit Wörtern aus den letzten Einheiten und ein paar älteren. Ohne Ton.
        </p>
      </div>
      <div className="card">
        <ul className="goal-list">
          <li>Jede richtige Antwort ist ein Treffer.</li>
          <li>Ab {COMBO_FROM} richtigen in Folge zählt jeder Treffer doppelt.</li>
          <li>Eine falsche Antwort kostet {PENALTY_MS / 1000} Sekunden.</li>
          <li>Dein Wiederholplan ändert sich dadurch nicht.</li>
        </ul>
      </div>
      <button className="btn btn-primary btn-block" onClick={() => setRound(1)}>
        <Icon name="bolt" size={18} /> Kampf starten
      </button>
      <Later id={`${unitId}-blitz`} flow={flow} exit={exit} />
    </div>
  );
}

interface End {
  won: boolean;
  stars: number;
  xp: number;
  secs: number;
  achievements: Achievement[];
}

function BlitzPlay({ unitId, flow, exit, onRestart }: { unitId: string; flow: boolean; exit: string; onRestart: () => void }) {
  const boss = bossOf(unitId);
  const qs = useMemo(() => blitzQuestions(unitId), [unitId]);
  const [i, setI] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [hp, setHp] = useState(BOSS_HP);
  const [combo, setCombo] = useState(0);
  const [left, setLeft] = useState(BLITZ_MS);
  const [end, setEnd] = useState<End | null>(null);
  const score = useRef({ right: 0, total: 0 });
  const missed = useRef<string[]>([]);
  const over = useRef(false);
  const q = qs[i % qs.length];
  const w = WORDS[q.word];

  const finish = useCallback(
    (won: boolean, msLeft: number) => {
      if (over.current) return;
      over.current = true;
      const { right, total } = score.current;
      const secs = Math.round((BLITZ_MS - msLeft) / 1000);
      const stars = won ? blitzStars(msLeft) : 0;
      const xp = right + stars * 5;
      if (won) markLesson(`${unitId}-blitz`, stars);
      else markTried(`${unitId}-blitz`);
      addXp(xp, secs, total, right);
      playSound(won ? 'complete' : 'wrong');
      setEnd({ won, stars, xp, secs, achievements: evaluateAchievements() });
    },
    [unitId],
  );

  // Die Uhr steht, solange die App im Hintergrund ist
  useEffect(() => {
    let last = Date.now();
    const t = setInterval(() => {
      const now = Date.now();
      const dt = document.hidden ? 0 : Math.min(now - last, TICK * 5);
      last = now;
      if (!over.current) setLeft((l) => Math.max(0, l - dt));
    }, TICK);
    return () => clearInterval(t);
  }, []);
  useEffect(() => {
    if (hp <= 0) finish(true, left);
    else if (left <= 0) finish(false, 0);
  }, [hp, left, finish]);

  // Nach der Rückmeldung weiter zur nächsten Frage
  useEffect(() => {
    if (!sel) return;
    const t = setTimeout(
      () => {
        setSel(null);
        setI((n) => n + 1);
      },
      sel === q.answer ? 220 : 900,
    );
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel]);

  const choose = (o: string) => {
    if (sel || over.current) return;
    setSel(o);
    score.current.total++;
    if (o === q.answer) {
      score.current.right++;
      playSound('correct');
      setCombo(combo + 1);
      setHp((h) => Math.max(0, h - hitDamage(combo + 1)));
    } else {
      if (!missed.current.includes(q.word)) missed.current.push(q.word);
      playSound('wrong');
      vibrate(80);
      setCombo(0);
      setLeft((l) => Math.max(0, l - PENALTY_MS));
    }
  };

  // Am PC: Antworten mit den Tasten 1 bis 4
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      const o = q.options[Number(e.key) - 1];
      if (o && !end) choose(o);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  if (end)
    return (
      <StationDone
        glyph={end.won ? '胜' : boss.icon}
        title={end.won ? `${boss.name} besiegt!` : 'Die Zeit ist um'}
        text={end.won ? `Mit ${BLITZ_MS / 1000 - end.secs} Sekunden Vorsprung.` : `Es fehlten noch ${hp} von ${BOSS_HP} Lebenspunkten. Gleich noch einmal?`}
        stars={end.stars}
        stats={[
          { cls: 'xp', label: 'XP', value: `+${end.xp}` },
          { cls: 'acc', label: 'Richtig', value: `${score.current.right}/${score.current.total}` },
          { cls: 'time', label: 'Zeit', value: `${end.secs} s` },
        ]}
        achievements={end.achievements}
        flow={flow}
        exit={exit}
        onRestart={onRestart}
      >
        {missed.current.length > 0 && (
          <div className="done-words card">
            <div className="small muted">Schau dir diese noch einmal an</div>
            <div className="chips">
              {missed.current.map((id) => (
                <button key={id} className="chip" onClick={() => navigate(`/word/${encodeURIComponent(id)}`)}>
                  <span className="hz">{WORDS[id].h}</span> <span className="small muted">{shortGloss(WORDS[id].g)}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </StationDone>
    );

  const zh = q.mode === 'meaning';
  // Wie in den Übungen: Pinyin steht dabei, bis das Wort sitzt (an allen Antworten oder an keiner)
  const py = getState().settings.showPinyin && needsPinyin([q.word]);
  return (
    <div className="screen blitz">
      <Header
        title="Blitzrunde"
        onBack={() => navigate(flow ? '/' : exit, true)}
        right={<span className={`duel-clock ${left <= 10_000 ? 'bad-text' : ''}`}>{Math.ceil(left / 1000)} s</span>}
      />
      <div className="blitz-boss">
        <span key={hp} className={`blitz-face ${hp < BOSS_HP ? 'hit' : ''}`}>
          <Tile c={boss.icon} />
        </span>
        <div className="blitz-bars">
          <div className="small">
            <strong>{boss.name}</strong>
            <span className="muted">
              {' '}
              {hp}/{BOSS_HP}
            </span>
            {combo >= COMBO_FROM && <span className="combo blitz-combo">{combo} · doppelt</span>}
          </div>
          <ProgressBar value={hp / BOSS_HP} color="var(--bad)" />
          <ProgressBar value={left / BLITZ_MS} color="var(--tone4)" />
        </div>
      </div>
      <div className="card duel-q">
        <div className="small muted">{zh ? 'Was bedeutet das?' : 'Welches Wort ist das?'}</div>
        {zh ? <div className="hz duel-hz">{w.h}</div> : <div className="duel-de">{shortGloss(w.g)}</div>}
        {zh && py && <Pinyin p={w.p} />}
      </div>
      <div className={`options ${zh ? 'options-text' : 'options-grid'}`}>
        {q.options.map((o, k) => (
          <button key={`${i}-${o}`} className={`option ${sel ? (o === q.answer ? 'correct' : o === sel ? 'wrong' : 'dim') : ''}`} onClick={() => choose(o)}>
            <span className="opt-num">{k + 1}</span>
            <span className="opt-label">{zh ? shortGloss(WORDS[o].g) : <><span className="opt-hz hz">{WORDS[o].h}</span>{py && <span className="opt-py">{WORDS[o].p}</span>}</>}</span>
          </button>
        ))}
      </div>
    </div>
  );
}
