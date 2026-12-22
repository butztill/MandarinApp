import { Tile } from '../components/Tokens';
import { STORY_GLYPHS } from '../lib/unitGlyphs';
import { useMemo, useState } from 'react';
import { STORIES } from '../data';
import { useAppState } from '../lib/store';
import { navigate } from '../lib/router';
import { ChineseText, Icon } from '../components/common';
import { freshness, readableSentences, sentencePool, storyCoverage } from '../lib/readable';
import { shuffle } from '../lib/exercises';

const PAGE = 8;

export function ReadableList() {
  const srs = useAppState((s) => s.srs);
  const read = useAppState((s) => s.readStories);
  const [py, setPy] = useState(false);
  const [round, setRound] = useState(0);
  const [open, setOpen] = useState<Record<number, boolean>>({});
  const all = sentencePool().length;
  const readable = useMemo(() => readableSentences(srs), [srs]);
  const picks = useMemo(() => {
    // Erste Runde: frisch gelernte Wörter zuerst; danach zufällig
    const list = round === 0 ? [...readable].sort((a, b) => freshness(b, srs) - freshness(a, srs)).slice(0, PAGE * 3) : readable;
    return shuffle(list).slice(0, PAGE);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [readable, round]);
  const stories = useMemo(
    () => STORIES.map((s) => ({ s, cov: storyCoverage(s.id, srs) })).sort((a, b) => b.cov - a.cov),
    [srs],
  );

  return (
    <>
      <div className="card lens-cov cov-good">
        <div className="lens-cov-num">{readable.length}</div>
        <div>
          <div className="list-title">Sätze kannst du komplett lesen</div>
          <div className="small muted">
            von {all} Sätzen in der App. Jedes gelernte Wort schaltet neue frei.
          </div>
        </div>
      </div>
      <button className="list-item card" onClick={() => navigate('/lens')}>
        <Tile c="查" size="s" />
        <span className="list-text">
          <span className="list-title">Text-Lupe</span>
          <span className="small muted">Eigenen chinesischen Text einfügen und sehen, was du schon verstehst</span>
        </span>
        <Icon name="chev" size={18} />
      </button>
      {readable.length > 0 ? (
        <section>
          <div className="row between">
            <h3 className="section-title">Lies still mit</h3>
            <span className="row gap">
              <button className="btn btn-sm" onClick={() => setPy(!py)}>
                {py ? 'Pinyin aus' : 'Pinyin an'}
              </button>
              <button className="btn btn-sm" onClick={() => { setRound(round + 1); setOpen({}); }}>
                <Icon name="refresh" size={16} /> Andere
              </button>
            </span>
          </div>
          <p className="small muted">Erst selbst verstehen, dann zum Prüfen antippen. Alles ohne Ton.</p>
          <div className="list">
            {picks.map((s, i) => (
              <div key={`${round}-${i}`} className="card readable-line" onClick={() => setOpen({ ...open, [i]: !open[i] })}>
                <ChineseText tokens={s.tokens} pinyin={s.pinyin} showPinyin={py} size="md" />
                <div className={`small ${open[i] ? '' : 'readable-hidden'}`}>{open[i] ? s.de : 'Übersetzung zeigen'}</div>
              </div>
            ))}
          </div>
        </section>
      ) : (
        <p className="muted">Sobald du die ersten Wörter wiederholt hast, erscheinen hier Sätze, die du ganz lesen kannst.</p>
      )}
      <h3 className="section-title">Geschichten</h3>
      <p className="small muted">Mit Vorlesefunktion und Verständnisfragen. Oben steht, was du am besten lesen kannst.</p>
      <div className="list">
        {stories.map(({ s, cov }) => (
          <button key={s.id} className="list-item card" onClick={() => navigate(`/story/${s.id}`)}>
            <Tile c={STORY_GLYPHS[s.id]} size="s" />
            <span className="list-text">
              <span className="list-title">{s.title}</span>
              <span className="small muted">HSK {s.level} · {cov >= 0.98 ? 'liest sich flüssig' : cov >= 0.9 ? 'fast alles bekannt' : cov >= 0.75 ? 'einige neue Wörter' : 'noch viele neue Wörter'}</span>
            </span>
            {read[s.id] && <Icon name="check" size={18} />}
            <span className={`cov-badge ${cov >= 0.98 ? 'good' : cov >= 0.9 ? 'ok' : ''}`}>{Math.round(cov * 100)} %</span>
          </button>
        ))}
      </div>
    </>
  );
}
