import { Coin } from '../components/Tokens';
import { UNIT_GLYPHS } from '../lib/unitGlyphs';
import { useEffect, useMemo, useRef, useState } from 'react';
import { missionOf, sentenceText, type Mission } from '../data';
import { addXp, getState, markLesson, markTipSeen } from '../lib/store';
import { evaluateAchievements, type Achievement } from '../lib/achievements';
import { navigate } from '../lib/router';
import { shuffle } from '../lib/exercises';
import { playSound, vibrate } from '../lib/sound';
import { speak, stopSpeaking } from '../lib/tts';
import { AudioButton, ChineseText, Header, ProgressBar } from '../components/common';
import { StationDone } from '../components/StationDone';

export const missionStars = (mistakes: number) => (mistakes === 0 ? 3 : mistakes <= 2 ? 2 : 1);

export function MissionScreen({ unitId, flow }: { unitId: string; flow: boolean }) {
  const mission = missionOf(unitId);
  const [round, setRound] = useState(0);
  if (!mission)
    return (
      <div className="screen">
        <Header title="Mission" onBack={() => navigate('/', true)} />
        <p className="muted">Diese Mission gibt es nicht.</p>
      </div>
    );
  return round === 0 ? (
    <MissionIntro mission={mission} flow={flow} onStart={() => setRound(1)} />
  ) : (
    <MissionPlay key={round} mission={mission} flow={flow} onRestart={() => setRound((r) => r + 1)} />
  );
}

function MissionIntro({ mission, flow, onStart }: { mission: Mission; flow: boolean; onStart: () => void }) {
  const exit = flow ? '/' : `/unit/${mission.unit}`;
  return (
    <div className="screen">
      <Header title="Rollen-Mission" onBack={() => navigate(exit, true)} />
      <div className="card station-intro">
        <Coin c={UNIT_GLYPHS[mission.unit]} size="l" />
        <h1>{mission.title}</h1>
        <p>{mission.intro}</p>
      </div>
      <div className="card">
        <h3>Deine Ziele</h3>
        <ul className="goal-list">
          {mission.goals.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </div>
      <button className="btn btn-primary btn-block" onClick={onStart}>
        Los geht’s
      </button>
      <Later id={`${mission.unit}-mission`} flow={flow} exit={exit} />
    </div>
  );
}

/** Station überspringen: Sie bleibt im Pfad offen, wird aber nicht mehr als Nächstes vorgeschlagen */
export function Later({ id, flow, exit }: { id: string; flow: boolean; exit: string }) {
  return (
    <button
      className="link-btn"
      onClick={() => {
        markTipSeen(id);
        navigate(flow ? '/learn/today' : exit, true);
      }}
    >
      Später spielen
    </button>
  );
}

function MissionPlay({ mission, flow, onRestart }: { mission: Mission; flow: boolean; onRestart: () => void }) {
  const [step, setStep] = useState(0);
  const [wrong, setWrong] = useState<number[]>([]);
  const [answered, setAnswered] = useState(false);
  const [showDe, setShowDe] = useState<Record<number, boolean>>({});
  const [done, setDone] = useState<{ stars: number; xp: number; achievements: Achievement[] } | null>(null);
  const mistakes = useRef(0);
  const start = useRef(Date.now());
  const end = useRef<HTMLDivElement>(null);
  // Reihenfolge der Antworten einmal pro Runde mischen
  const orders = useMemo(() => mission.turns.map((t) => shuffle(t.options.map((_, i) => i))), [mission]);
  const turn = mission.turns[step];
  const last = !turn.options.length;

  useEffect(() => {
    if (getState().settings.autoplay) void speak(sentenceText(turn.say));
  }, [turn]);
  useEffect(() => () => stopSpeaking(), []);
  useEffect(() => {
    end.current?.scrollIntoView({ block: 'end' });
  }, [step, answered, wrong]);
  useEffect(() => {
    if (!answered) return;
    const t = setTimeout(() => {
      setStep((s) => s + 1);
      setWrong([]);
      setAnswered(false);
    }, 900);
    return () => clearTimeout(t);
  }, [answered]);

  const choose = (i: number) => {
    if (answered || wrong.includes(i)) return;
    if (turn.options[i].ok) {
      playSound('correct');
      setAnswered(true);
    } else {
      playSound('wrong');
      vibrate(80);
      mistakes.current++;
      setWrong((w) => [...w, i]);
    }
  };

  const finish = () => {
    const steps = mission.turns.length - 1;
    const stars = missionStars(mistakes.current);
    const xp = 5 + stars * 5;
    markLesson(`${mission.unit}-mission`, stars);
    addXp(xp, Math.round((Date.now() - start.current) / 1000), steps + mistakes.current, steps);
    playSound('complete');
    setDone({ stars, xp, achievements: evaluateAchievements() });
  };

  if (done)
    return (
      <StationDone
        glyph={UNIT_GLYPHS[mission.unit]}
        title="Mission geschafft!"
        text={mission.title}
        stars={done.stars}
        stats={[
          { cls: 'xp', label: 'XP', value: `+${done.xp}` },
          { cls: 'acc', label: 'Ziele', value: `${mission.goals.length}/${mission.goals.length}` },
          { cls: 'time', label: 'Fehlgriffe', value: mistakes.current },
        ]}
        achievements={done.achievements}
        flow={flow}
        exit={`/unit/${mission.unit}`}
        onRestart={onRestart}
      />
    );

  return (
    <div className="screen mission">
      <Header title={mission.title} onBack={() => navigate(flow ? '/' : `/unit/${mission.unit}`, true)} />
      <ProgressBar value={step / (mission.turns.length - 1)} />
      <details className="mission-brief small">
        <summary>Deine Rolle und Ziele</summary>
        <p>{mission.intro}</p>
        <ul className="goal-list">
          {mission.goals.map((g) => (
            <li key={g}>{g}</li>
          ))}
        </ul>
      </details>
      <div className="dialogue">
        {mission.turns.slice(0, step + 1).map((t, k) => {
          const mine = k < step || answered ? t.options.find((o) => o.ok) : undefined;
          return (
            <div key={k} className="dialogue">
              {t.scene && <div className="mission-scene small muted">{t.scene}</div>}
              <div className="dl-line a">
                <div className="dl-who">{mission.who}</div>
                <div className="dl-bubble">
                  <ChineseText tokens={t.say.tokens} pinyin={t.say.pinyin} />
                  {showDe[k] && <div className="small muted">{t.say.de}</div>}
                  <div className="mission-tools">
                    <AudioButton text={sentenceText(t.say)} size="sm" />
                    <button className="link-btn small" onClick={() => setShowDe((s) => ({ ...s, [k]: !s[k] }))}>
                      {showDe[k] ? 'Deutsch ausblenden' : 'Auf Deutsch'}
                    </button>
                  </div>
                </div>
              </div>
              {mine && (
                <div className="dl-line b">
                  <div className="dl-who">Du</div>
                  <div className="dl-bubble">
                    <ChineseText tokens={mine.s.tokens} pinyin={mine.s.pinyin} />
                    <div className="small muted">{mine.s.de}</div>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      {last ? (
        <button className="btn btn-primary btn-block" onClick={finish} autoFocus>
          Mission abschließen
        </button>
      ) : (
        !answered && (
          <div className="mission-answers">
            <div className="small muted">Was antwortest du?</div>
            <div className="options options-text">
              {orders[step].map((i, n) => {
                const o = turn.options[i];
                const bad = wrong.includes(i);
                return (
                  <button key={`${step}-${i}`} className={`option ${bad ? 'wrong' : ''}`} disabled={bad} onClick={() => choose(i)}>
                    <span className="opt-num">{n + 1}</span>
                    <span className="opt-label">
                      <ChineseText tokens={o.s.tokens} pinyin={o.s.pinyin} interactive={false} />
                      {bad && (
                        <span className="small" role="status">
                          „{o.s.de}“ {o.hint}
                        </span>
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        )
      )}
      <div ref={end} className="mission-end" />
    </div>
  );
}
