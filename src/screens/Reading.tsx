import { useEffect, useRef, useState } from 'react';
import { LEVELS, getUnit, sentenceText, type Grammar } from '../data';
import { useAppState, setState, useSettings } from '../lib/store';
import { navigate, back } from '../lib/router';
import { Header, AudioButton, ChineseText, Icon, Rich } from '../components/common';
import { speakSequence, stopSpeaking } from '../lib/tts';
import { unitUnlocked } from '../lib/progress';
import { StoryList } from './Stories';

export function ReadHub() {
  const state = useAppState((s) => s);
  const [tab, setTab] = useState<'stories' | 'read' | 'grammar'>('stories');
  return (
    <div className="screen">
      <header className="home-head">
        <h1 className="screen-title">Lesen & Grammatik</h1>
      </header>
      <button className="list-item card" onClick={() => navigate('/lens')}>
        <span className="list-icon">🔍</span>
        <span className="list-text">
          <span className="list-title">Text-Lupe</span>
          <span className="small muted">Eigenen chinesischen Text einfügen und sehen, was du schon verstehst</span>
        </span>
        <Icon name="chev" size={18} />
      </button>
      <div className="seg seg-wide">
        <button className={tab === 'stories' ? 'on' : ''} onClick={() => setTab('stories')}>
          Geschichten
        </button>
        <button className={tab === 'read' ? 'on' : ''} onClick={() => setTab('read')}>
          Dialoge
        </button>
        <button className={tab === 'grammar' ? 'on' : ''} onClick={() => setTab('grammar')}>
          Grammatik
        </button>
      </div>
      {tab === 'stories' && <StoryList />}
      {tab !== 'stories' && LEVELS.map((l) => (
        <section key={l.level}>
          <h3 className="section-title" style={{ color: l.color }}>
            {l.title} <span className="small muted">{l.subtitle}</span>
          </h3>
          <div className="list">
            {l.units.map((id) => {
              const u = getUnit(id)!;
              const open = unitUnlocked(state, u);
              const read = !!state.readDialogues[u.id];
              const seen = !!state.seenGrammar[u.id];
              if (tab === 'read')
                return (
                  <button key={id} className={`list-item card ${open ? '' : 'dimmed'}`} onClick={() => navigate(`/read/${id}`)}>
                    <span className="list-icon">{u.icon}</span>
                    <span className="list-text">
                      <span className="list-title">{u.dialogues.map((d) => d.title).join(', ') || u.title}</span>
                      <span className="small muted">
                        {u.title} · {u.dialogues.reduce((a, d) => a + d.lines.length, 0)} Zeilen · {u.sentences.length} Sätze
                      </span>
                    </span>
                    {read && <Icon name="check" size={18} />}
                  </button>
                );
              return u.grammar.map((g, gi) => (
                <button key={`${id}-${gi}`} className={`list-item card ${open ? '' : 'dimmed'}`} onClick={() => navigate(`/grammar/${id}/${gi}`)}>
                  <span className="list-icon">🧩</span>
                  <span className="list-text">
                    <span className="list-title">
                      <Rich text={g.title} />
                    </span>
                    <span className="small muted">{u.title}</span>
                  </span>
                  {seen && <Icon name="check" size={18} />}
                </button>
              ));
            })}
          </div>
        </section>
      ))}
    </div>
  );
}

export function ReaderScreen({ unitId }: { unitId: string }) {
  const unit = getUnit(unitId);
  const settings = useSettings();
  // Nur für diese Ansicht – ändert nicht die Einstellung für Übungen
  const [py, setPy] = useState(settings.showPinyin);
  const [showDe, setShowDe] = useState(false);
  const [playing, setPlaying] = useState(-1);
  const [playingKey, setPlayingKey] = useState('');
  const cancel = useRef(false);
  useEffect(() => {
    setState((s) => ({ ...s, readDialogues: { ...s.readDialogues, [unitId]: s.readDialogues[unitId] || Date.now() } }));
    return () => {
      cancel.current = true;
      stopSpeaking();
    };
  }, [unitId]);
  if (!unit) return null;

  const playAll = async (key: string, texts: string[]) => {
    if (playing >= 0) {
      cancel.current = true;
      stopSpeaking();
      setPlaying(-1);
      return;
    }
    cancel.current = false;
    setPlayingKey(key);
    await speakSequence(texts, setPlaying, () => cancel.current);
    setPlaying(-1);
  };

  return (
    <div className="screen">
      <Header
        title={unit.title}
        onBack={() => back('/read')}
        right={
          <button className="btn btn-sm" onClick={() => setPy(!py)}>
            {py ? 'Pinyin aus' : 'Pinyin an'}
          </button>
        }
      />
      <div className="row gap wrap">
        <button className={`btn btn-sm ${showDe ? 'btn-primary' : ''}`} onClick={() => setShowDe(!showDe)}>
          <Icon name="eye" size={16} /> Übersetzung {showDe ? 'ausblenden' : 'zeigen'}
        </button>
        <button className="btn btn-sm" onClick={() => navigate(`/learn/dialogue/${unit.id}`)}>
          <Icon name="target" size={16} /> Dialog üben
        </button>
      </div>
      <p className="small muted">Tippe auf ein Wort, um seine Bedeutung zu sehen.</p>
      {unit.dialogues.map((d, di) => {
        const key = `d${di}`;
        return (
          <div key={di} className="card dialogue">
            <div className="row between">
              <h3>{d.title}</h3>
              <button className="btn btn-sm" onClick={() => void playAll(key, d.lines.map(sentenceText))}>
                <Icon name={playing >= 0 && playingKey === key ? 'stop' : 'play'} size={14} /> {playing >= 0 && playingKey === key ? 'Stopp' : 'Alles anhören'}
              </button>
            </div>
            {d.lines.map((l, li) => (
              <div key={li} className={`dl-line ${l.who === 'A' ? 'a' : l.who === 'B' ? 'b' : 'c'} ${playing === li && playingKey === key ? 'active' : ''}`}>
                <div className="dl-who">{d.names[l.who] || l.who}</div>
                <div className="dl-bubble">
                  <div className="row">
                    <ChineseText tokens={l.tokens} pinyin={l.pinyin} showPinyin={py} />
                    <AudioButton text={sentenceText(l)} size="sm" />
                  </div>
                  <DeLine text={l.de} force={showDe} />
                </div>
              </div>
            ))}
          </div>
        );
      })}
      <div className="card">
        <div className="row between">
          <h3>Beispielsätze</h3>
          <button className="btn btn-sm" onClick={() => void playAll('s', unit.sentences.map(sentenceText))}>
            <Icon name={playing >= 0 && playingKey === 's' ? 'stop' : 'play'} size={14} /> {playing >= 0 && playingKey === 's' ? 'Stopp' : 'Alles anhören'}
          </button>
        </div>
        {unit.sentences.map((s, i) => (
          <div key={i} className={`example ${playing === i && playingKey === 's' ? 'active' : ''}`}>
            <div className="row">
              <ChineseText tokens={s.tokens} pinyin={s.pinyin} showPinyin={py} />
              <AudioButton text={sentenceText(s)} size="sm" />
            </div>
            <DeLine text={s.de} force={showDe} />
          </div>
        ))}
      </div>
    </div>
  );
}

function DeLine({ text, force }: { text: string; force: boolean }) {
  const [show, setShow] = useState(false);
  useEffect(() => setShow(force), [force]);
  return show ? (
    <div className="small muted de-line" onClick={() => setShow(false)}>
      {text}
    </div>
  ) : (
    <button className="reveal small" onClick={() => setShow(true)}>
      Übersetzung anzeigen
    </button>
  );
}

export function GrammarScreen({ unitId, index }: { unitId: string; index?: number }) {
  const unit = getUnit(unitId);
  useEffect(() => {
    setState((s) => ({ ...s, seenGrammar: { ...s.seenGrammar, [unitId]: s.seenGrammar[unitId] || Date.now() } }));
  }, [unitId]);
  if (!unit) return null;
  const list = index !== undefined ? [unit.grammar[index]].filter(Boolean) : unit.grammar;
  return (
    <div className="screen">
      <Header title={`Grammatik · ${unit.title}`} onBack={() => back('/read')} />
      {list.map((g, i) => (
        <GrammarCard key={i} g={g} />
      ))}
      <button className="btn btn-primary btn-block" onClick={() => navigate(`/learn/grammar/${unit.id}`)}>
        <Icon name="target" size={18} /> Grammatik üben
      </button>
      {index !== undefined && unit.grammar.length > 1 && (
        <button className="btn btn-block" onClick={() => navigate(`/grammar/${unit.id}`)}>
          Alle Grammatikpunkte dieser Einheit
        </button>
      )}
    </div>
  );
}

export function GrammarCard({ g }: { g: Grammar }) {
  const rows: string[][] = [];
  const out: JSX.Element[] = [];
  const flush = (key: number) => {
    if (rows.length) {
      out.push(
        <table key={`t${key}`} className="g-table">
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                {r.map((c, j) => (
                  <td key={j}>
                    <Rich text={c} />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      rows.length = 0;
    }
  };
  g.blocks.forEach((b, i) => {
    if ('row' in b) {
      rows.push(b.row);
      return;
    }
    flush(i);
    if ('p' in b)
      out.push(
        <p key={i}>
          <Rich text={b.p} />
        </p>,
      );
    else
      out.push(
        <div key={i} className="g-example">
          <div className="row">
            <ChineseText tokens={b.ex.tokens} pinyin={b.ex.pinyin} />
            <AudioButton text={sentenceText(b.ex)} size="sm" />
          </div>
          <div className="small muted">{b.ex.de}</div>
        </div>,
      );
  });
  flush(999);
  return (
    <article className="card grammar">
      <h2>
        <Rich text={g.title} />
      </h2>
      {out}
    </article>
  );
}
