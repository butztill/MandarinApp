import { Tile } from '../components/Tokens';
import { useMemo, useRef, useState } from 'react';
import { LEVELS, WORD_LIST, WORDS, EXAMPLES, getUnit, levelOf, sentenceText, type Word } from '../data';
import { useAppState, useSettings, setState, toggleFavorite } from '../lib/store';
import { CharacterList } from './Characters';
import { CharBreakdown } from '../components/CharBreakdown';
import { CharParts } from '../components/CharParts';
import { CHARS } from '../data';
import { navigate, back } from '../lib/router';
import { Header, AudioButton, Pinyin, ChineseText, Icon, Mastery } from '../components/common';
import { StrokeWriter, hasStrokes, type StrokeWriterHandle } from '../components/StrokeWriter';
import { WordRow } from './Learn';
import { stripTones, normalizePinyin, numericToMarks } from '../lib/pinyin';
import { mastery, newCard } from '../lib/srs';

function norm(s: string) {
  return s.toLowerCase().normalize('NFC');
}

export function DictionaryScreen() {
  const state = useAppState((s) => s);
  const [q, setQ] = useState('');
  const [lvl, setLvl] = useState(0);
  const [filter, setFilter] = useState<'all' | 'learned' | 'new' | 'fav'>('all');
  const [mode, setMode] = useState<'words' | 'chars'>('words');
  const [limit, setLimit] = useState(80);

  const results = useMemo(() => {
    const query = norm(q.trim());
    const qp = stripTones(normalizePinyin(numericToMarks(query)));
    let list: Word[] = WORD_LIST;
    if (lvl) list = list.filter((w) => (w.lvl || levelOf(getUnit(w.unit)!.level).level) === lvl);
    if (filter === 'learned') list = list.filter((w) => state.srs[w.id]);
    if (filter === 'new') list = list.filter((w) => !state.srs[w.id]);
    if (filter === 'fav') list = list.filter((w) => state.favorites[w.id]);
    if (!query) return list;
    const scored: { w: Word; s: number }[] = [];
    for (const w of list) {
      let s = 0;
      if (w.h === query || w.t === query) s = 100;
      else if (w.h.includes(query)) s = 60;
      else {
        const py = stripTones(normalizePinyin(w.p));
        if (py === qp) s = 90;
        else if (py.startsWith(qp)) s = 50;
        const g = norm(w.g);
        if (new RegExp(`(^|[^a-zäöüß])${query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`).test(g)) s = Math.max(s, 70);
        else if (g.includes(query)) s = Math.max(s, 30);
        else if (w.en.some((e) => norm(e).includes(query))) s = Math.max(s, 10);
      }
      if (s) scored.push({ w, s });
    }
    return scored.sort((a, b) => b.s - a.s).map((x) => x.w);
  }, [q, lvl, filter, state.srs, state.favorites]);

  return (
    <div className="screen">
      <header className="home-head">
        <h1 className="screen-title">Wörterbuch</h1>
        <span className="muted small">
          {WORD_LIST.length} Wörter · {Object.keys(CHARS).length} Zeichen
        </span>
      </header>
      <div className="seg seg-wide">
        <button className={mode === 'words' ? 'on' : ''} onClick={() => setMode('words')}>
          Wörter
        </button>
        <button className={mode === 'chars' ? 'on' : ''} onClick={() => setMode('chars')}>
          Schriftzeichen
        </button>
      </div>
      <div className="search">
        <Icon name="search" size={18} />
        <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(80); }} placeholder="Suche: 你好, nihao, Hallo …" autoCapitalize="off" autoCorrect="off" spellCheck={false} />
        {q && (
          <button className="icon-btn" onClick={() => setQ('')} aria-label="Leeren">
            <Icon name="close" size={18} />
          </button>
        )}
      </div>
      {(q.match(/\p{Script=Han}/gu)?.length || 0) >= 6 && (
        <button
          className="banner card lens-hint"
          onClick={() => {
            sessionStorage.setItem('lens-prefill', q);
            navigate('/lens');
          }}
        >
          <Tile c="查" size="s" />
          <span>
            <strong>Ganzer Text?</strong> Mit der Text-Lupe siehst du jedes Wort darin und was du schon kannst.
          </span>
          <Icon name="chev" />
        </button>
      )}
      <div className="seg seg-wide">
        <button className={lvl === 0 ? 'on' : ''} onClick={() => setLvl(0)}>
          Alle
        </button>
        {LEVELS.map((l) => (
          <button key={l.level} className={lvl === l.level ? 'on' : ''} onClick={() => setLvl(l.level)}>
            {l.title}
          </button>
        ))}
      </div>
      {mode === 'chars' && <CharacterList level={lvl} query={q} />}
      {mode === 'words' && (<>
      <div className="seg seg-wide">
        {(['all', 'learned', 'new', 'fav'] as const).map((f) => (
          <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {{ all: 'Alle', learned: 'Gelernt', new: 'Neu', fav: 'Merkliste' }[f]}
          </button>
        ))}
      </div>
      <div className="small muted">{results.length} Treffer</div>
      <div className="word-grid">
        {results.slice(0, limit).map((w) => (
          <WordRow key={w.id} id={w.id} state={state} />
        ))}
      </div>
      {results.length > limit && (
        <button className="btn btn-block" onClick={() => setLimit(limit + 120)}>
          Mehr anzeigen
        </button>
      )}
      </>)}
    </div>
  );
}

export function WordScreen({ id }: { id: string }) {
  const w = WORDS[id];
  const card = useAppState((s) => s.srs[id]);
  const fav = useAppState((s) => !!s.favorites[id]);
  const settings = useSettings();
  const [ci, setCi] = useState(0);
  const [quiz, setQuiz] = useState(false);
  const [quizMsg, setQuizMsg] = useState('');
  const writer = useRef<StrokeWriterHandle>(null);
  if (!w) return <div className="screen">Wort nicht gefunden.</div>;
  const unit = getUnit(w.unit)!;
  const chars = [...w.h].filter(hasStrokes);
  const examples = EXAMPLES[w.id] || [];
  const m = mastery(card);
  const size = Math.min(240, window.innerWidth - 80);
  return (
    <div className="screen">
      <Header
        title="Wort"
        onBack={() => back('/dict')}
        right={
          <button className={`icon-btn fav-btn ${fav ? 'on' : ''}`} onClick={() => toggleFavorite(id)} aria-label="Merkliste" title={fav ? 'Von Merkliste entfernen' : 'Auf die Merkliste'}>
            <Icon name="star" />
          </button>
        }
      />
      <div className="word-hero card">
        <div className="word-hero-hz hz" lang="zh-CN">
          {w.h}
        </div>
        <Pinyin p={w.p} className="word-hero-py" />
        <div className="row center gap">
          <AudioButton text={w.h} size="lg" autoplay={settings.autoplay} />
          <AudioButton text={w.h} slow />
        </div>
        <div className="word-hero-gloss">{w.g}</div>
        {w.en.length > 0 && <div className="small muted">EN: {w.en.join('; ')}</div>}
        <CharBreakdown word={w} link />
        <CharParts chars={[...w.h]} link />
        <div className="tags">
          {w.lvl > 0 ? <span className="tag">HSK {w.lvl}</span> : <span className="tag">Zusatzwort</span>}
          <button className="tag tag-link" onClick={() => navigate(`/unit/${unit.id}`)}>
            {unit.title}
          </button>
          {w.t !== w.h && <span className="tag">trad. {w.t}</span>}
          {w.cl && <span className="tag">Zählwort: <span className="hz">{w.cl.join('、')}</span></span>}
          {/* Bei mehreren Zeichen führt schon die Liste „Die Zeichen einzeln“ dorthin */}
          {[...w.h].length === 1 && [...w.h].filter((c) => CHARS[c]).map((c) => (
            <button key={c} className="tag tag-link" onClick={() => navigate(`/char/${encodeURIComponent(c)}`)}>
              Zeichen <span className="hz">{c}</span>
            </button>
          ))}
        </div>
        <div className="row center gap small">
          <Mastery level={m} />
          <span className="muted">{['Noch nicht gelernt', 'Gerade gelernt', 'Am Lernen', 'Gefestigt', 'Gemeistert'][m]}</span>
          {card && <span className="muted">· nächste Wiederholung {new Date(card.due).toLocaleDateString('de-DE')}</span>}
        </div>
        {!card ? (
          <button className="btn btn-sm" onClick={() => setState((s) => ({ ...s, srs: { ...s.srs, [id]: newCard() } }))}>
            + Zur Wiederholung hinzufügen
          </button>
        ) : (
          <button className="link-btn small" onClick={() => setState((s) => { const srs = { ...s.srs }; delete srs[id]; return { ...s, srs }; })}>
            Aus Wiederholung entfernen
          </button>
        )}
      </div>

      {chars.length > 0 && (
        <div className="card stroke-card">
          <div className="row between">
            <h3>Strichfolge</h3>
            {chars.length > 1 && (
              <div className="seg">
                {chars.map((c, i) => (
                  <button key={i} className={i === ci ? 'on' : ''} onClick={() => { setCi(i); setQuiz(false); setQuizMsg(''); }}>
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>
          <div className="center">
            <StrokeWriter
              ref={writer}
              key={chars[ci] + (quiz ? 'q' : 'a')}
              char={chars[ci]}
              size={size}
              mode={quiz ? 'quiz' : 'animate'}
              onQuizComplete={(mist) => setQuizMsg(mist === 0 ? 'Perfekt!' : `Fertig – ${mist} Fehlstriche`)}
            />
          </div>
          <div className="row center gap">
            <button className="btn btn-sm" onClick={() => { setQuiz(false); setQuizMsg(''); setTimeout(() => writer.current?.animate(), 50); }}>
              <Icon name="play" size={14} /> Animation
            </button>
            <button className="btn btn-sm btn-primary" onClick={() => { setQuiz(true); setQuizMsg(''); }}>
              <Icon name="pen" size={14} /> Selbst schreiben
            </button>
          </div>
          {quizMsg && <p className="center">{quizMsg}</p>}
        </div>
      )}

      {examples.length > 0 && (
        <div className="card">
          <h3>Beispiele</h3>
          {examples.map((e, i) => (
            <div key={i} className="example">
              <div className="row">
                <ChineseText tokens={e.tokens} pinyin={e.pinyin} highlight={[w.id]} />
                <AudioButton text={sentenceText(e)} size="sm" />
              </div>
              <div className="small muted">{e.de}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
