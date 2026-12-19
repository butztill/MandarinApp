import { CHARS, type Word } from '../data';
import { Pinyin } from './common';
import { navigate } from '../lib/router';
import { speak } from '../lib/tts';

/** Zeigt, aus welchen Zeichen ein Wort besteht und was sie einzeln bedeuten */
export function CharBreakdown({ word, link = false }: { word: Word; link?: boolean }) {
  const chars = [...word.h];
  if (chars.length < 2) return null;
  return (
    <div className="breakdown">
      <div className="tiny muted">Die Zeichen einzeln:</div>
      {chars.map((c, i) => {
        const g = CHARS[c]?.g || '';
        const short = g.split(/;\s*/).slice(0, 2).join('; ');
        return (
          <button
            key={i}
            className="bd-row"
            onClick={() => (link && CHARS[c] ? navigate(`/char/${encodeURIComponent(c)}`) : void speak(c))}
          >
            <span className="hz bd-hz" lang="zh-CN">{c}</span>
            <Pinyin p={word.s[i] || CHARS[c]?.p?.[0] || ''} className="bd-py" />
            <span className="bd-g">{short || '–'}</span>
          </button>
        );
      })}
    </div>
  );
}
