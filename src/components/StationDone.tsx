import { Coin } from './Tokens';
import type { ReactNode } from 'react';
import { navigate } from '../lib/router';
import { Icon } from './common';
import type { Achievement } from '../lib/achievements';

/** Abschluss einer Extra-Station (Mission, Blitzrunde) */
export function StationDone({
  glyph,
  title,
  text,
  stars,
  stats,
  achievements,
  flow,
  exit,
  onRestart,
  children,
}: {
  /** Zeichen auf der Münze */
  glyph: string;
  title: string;
  text: string;
  /** 0 = nicht geschafft */
  stars: number;
  stats: { cls: 'xp' | 'acc' | 'time'; label: string; value: ReactNode }[];
  achievements: Achievement[];
  flow: boolean;
  exit: string;
  onRestart: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="session-done">
      <Coin c={glyph} size="l" />
      <h1>{title}</h1>
      <p className="muted">{text}</p>
      {stars > 0 && (
        <div className="stars-big" role="img" aria-label={`${stars} von 3 Sternen`}>
          {[1, 2, 3].map((i) => (
            <span key={i} className={i <= stars ? 'on' : ''}>
              <Icon name="star" size={40} />
            </span>
          ))}
        </div>
      )}
      <div className="done-stats">
        {stats.map((s) => (
          <div key={s.label} className={`stat-box ${s.cls}`}>
            <div className="stat-label">{s.label}</div>
            <div className="stat-value">{s.value}</div>
          </div>
        ))}
      </div>
      {children}
      {achievements.length > 0 && (
        <div className="done-ach">
          {achievements.map((a) => (
            <div key={a.id} className="ach-toast">
              <Coin c={a.icon} />
              <div>
                <strong>Erfolg freigeschaltet: {a.title}</strong>
                <div className="small muted">{a.desc}</div>
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="done-actions">
        <button className="btn btn-block" onClick={onRestart}>
          Nochmal spielen
        </button>
        <button className="btn btn-primary btn-block" onClick={() => navigate(flow ? '/learn/today' : exit, true)} autoFocus>
          Weiter
        </button>
      </div>
    </div>
  );
}
