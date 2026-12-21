import { useMemo, useRef, useState } from 'react';
import { CHARS, LEVELS, WORDS, wordsWithChar, shortGloss } from '../data';
import { useAppState } from '../lib/store';
import { navigate, back } from '../lib/router';
import { Header, Icon, Pinyin, AudioButton } from '../components/common';
import { StrokeWriter, type StrokeWriterHandle } from '../components/StrokeWriter';
import { CharPartsRow } from '../components/CharParts';

const CHAR_LIST = Object.keys(CHARS).sort((a, b) => CHARS[a].l - CHARS[b].l || (CHARS[a].f || 99999) - (CHARS[b].f || 99999));

/** Aussprachen eines Zeichens (häufigste zuerst) */
function readings(c: string): string[] {
  return CHARS[c]?.p || [];
}

export function CharacterList({ level, query }: { level: number; query: string }) {
  const srs = useAppState((s) => s.srs);
  const list = useMemo(() => {
    let l = CHAR_LIST;
    if (level) l = l.filter((c) => CHARS[c].l === level);
    if (query.trim()) l = l.filter((c) => query.includes(c) || readings(c).some((r) => r.normalize('NFD').replace(/[̀-ͯ]/g, '').startsWith(query.trim().toLowerCase())));
    return l;
  }, [level, query]);
  const known = (c: string) => wordsWithChar(c).some((w) => srs[w.id]);
  return (
    <>
      <div className="small muted">
        {list.length} Zeichen · <span className="char-known-dot" /> = kommt in einem gelernten Wort vor
      </div>
      <div className="char-grid">
        {list.map((c) => (
          <button key={c} className={`char-cell ${known(c) ? 'known' : ''}`} onClick={() => navigate(`/char/${encodeURIComponent(c)}`)}>
            <span className="hz" lang="zh-CN">{c}</span>
            <Pinyin p={readings(c)[0] || ''} className="char-cell-py" />
          </button>
        ))}
      </div>
    </>
  );
}

export function CharScreen({ c }: { c: string }) {
  const info = CHARS[c];
  const writer = useRef<StrokeWriterHandle>(null);
  const [quiz, setQuiz] = useState(false);
  const [msg, setMsg] = useState('');
  const srs = useAppState((s) => s.srs);
  if (!info) return <div className="screen">Zeichen nicht gefunden.</div>;
  const ws = wordsWithChar(c);
  const rd = readings(c);
  const size = Math.min(260, window.innerWidth - 80);
  const idx = CHAR_LIST.indexOf(c);
  return (
    <div className="screen">
      <Header
        title="Schriftzeichen"
        onBack={() => back('/dict')}
        right={
          <div className="row">
            <button className="icon-btn" disabled={idx <= 0} onClick={() => navigate(`/char/${encodeURIComponent(CHAR_LIST[idx - 1])}`, true)} aria-label="Vorheriges">
              <Icon name="back" />
            </button>
            <button className="icon-btn" disabled={idx >= CHAR_LIST.length - 1} onClick={() => navigate(`/char/${encodeURIComponent(CHAR_LIST[idx + 1])}`, true)} aria-label="Nächstes">
              <Icon name="chev" />
            </button>
          </div>
        }
      />
      <div className="card char-hero">
        <div className="center">
          <StrokeWriter ref={writer} key={c + (quiz ? 'q' : 'a')} char={c} size={size} mode={quiz ? 'quiz' : 'animate'} onQuizComplete={(m) => setMsg(m === 0 ? 'Perfekt! 🎉' : `Fertig – ${m} Fehlstriche`)} />
        </div>
        <div className="row center gap">
          <button className="btn btn-sm" onClick={() => { setQuiz(false); setMsg(''); setTimeout(() => writer.current?.animate(), 50); }}>
            <Icon name="play" size={14} /> Animation
          </button>
          <button className="btn btn-sm btn-primary" onClick={() => { setQuiz(true); setMsg(''); }}>
            <Icon name="pen" size={14} /> Selbst schreiben
          </button>
          <AudioButton text={c} />
        </div>
        {msg && <p className="center">{msg}</p>}
        {info.g && <div className="char-meaning">Bedeutung: <strong>{info.g}</strong></div>}
        {(info.z || info.m) && (
          <div className="parts">
            <div className="tiny muted">Bausteine & Merkhilfe</div>
            <CharPartsRow c={c} link />
          </div>
        )}
        <div className="char-facts">
          <div>
            <div className="tiny muted">Aussprache</div>
            <div>{rd.map((r, i) => <Pinyin key={i} p={r} className="char-reading" />)}</div>
          </div>
          <div>
            <div className="tiny muted">Striche</div>
            <strong>{info.n}</strong>
          </div>
          {info.r && (
            <div>
              <div className="tiny muted">Radikal</div>
              <button className="hz char-rad" onClick={() => CHARS[info.r!] && navigate(`/char/${encodeURIComponent(info.r!)}`)}>
                {info.r}
              </button>
            </div>
          )}
          <div>
            <div className="tiny muted">Stufe</div>
            <strong>HSK {info.l}</strong>
          </div>
        </div>
      </div>
      <h3 className="section-title">Wörter mit {c} ({ws.length})</h3>
      <div className="word-grid">
        {ws.map((w) => (
          <div key={w.id} className="word-row" onClick={() => navigate(`/word/${encodeURIComponent(w.id)}`)}>
            <span className="hz word-row-hz" lang="zh-CN">
              {[...w.h].map((ch, i) => (
                <span key={i} className={ch === c ? 'accent' : ''}>
                  {ch}
                </span>
              ))}
            </span>
            <span className="word-row-mid">
              <Pinyin p={w.p} />
              <span className="small muted ellipsis">{shortGloss(WORDS[w.id].g)}</span>
            </span>
            <span className={`dot ${srs[w.id] ? 'm2' : ''}`} />
            <AudioButton text={w.h} size="sm" />
          </div>
        ))}
      </div>
      <p className="tiny muted">Insgesamt {CHAR_LIST.length} Zeichen in {LEVELS.length} Stufen.</p>
    </div>
  );
}
