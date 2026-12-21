import { useMemo, useState } from 'react';
import { WORDS, shortGloss } from '../data';
import { useAppState, setState, toggleFavorite } from '../lib/store';
import { introduceWords } from '../lib/srs';
import { navigate, back } from '../lib/router';
import { Header, Icon, Pinyin } from '../components/common';
import { SAMPLE_TEXTS, charGlosses, coverageLabel, lensStats, segment, type LensToken } from '../lib/textLens';

const KIND_LABEL: Record<string, string> = {
  known: 'kannst du',
  learning: 'lernst du gerade',
  new: 'Lernwort, noch nicht gelernt',
  extra: 'Name oder Zusatzwort',
  unknown: 'nicht im Wortschatz der App',
};

const MAX_SAVED = 20;
const NO_TEXTS: Record<string, { text: string; at: number }> = {};

export function TextLensScreen() {
  const srs = useAppState((s) => s.srs);
  const saved = useAppState((s) => s.lensTexts) || NO_TEXTS;
  const favorites = useAppState((s) => s.favorites);
  // Aus der Wörterbuch-Suche übergebener Text
  const [draft, setDraft] = useState(() => {
    const t = sessionStorage.getItem('lens-prefill') || '';
    sessionStorage.removeItem('lens-prefill');
    return t;
  });
  const [text, setText] = useState('');
  const [py, setPy] = useState(true);
  const [sel, setSel] = useState<number | null>(null);
  const [added, setAdded] = useState(0);

  const tokens = useMemo(() => (text ? segment(text, srs) : []), [text, srs]);
  const stats = useMemo(() => lensStats(tokens), [tokens]);
  const label = coverageLabel(stats.coverage);

  const open = (t: string) => {
    const clean = t.trim();
    if (!clean) return;
    setText(clean);
    setSel(null);
    setAdded(0);
    setState((s) => {
      const list = { ...(s.lensTexts || {}) };
      const existing = Object.entries(list).find(([, v]) => v.text === clean);
      const id = existing ? existing[0] : Date.now().toString(36);
      list[id] = { text: clean, at: Date.now() };
      const ids = Object.keys(list).sort((a, b) => list[b].at - list[a].at);
      for (const old of ids.slice(MAX_SAVED)) delete list[old];
      return { ...s, lensTexts: list };
    });
  };

  const paste = async () => {
    try {
      const t = await navigator.clipboard.readText();
      if (t) {
        setDraft(t);
        open(t);
      }
    } catch {
      /* Zwischenablage nicht erlaubt: Nutzer fügt selbst ein */
    }
  };

  const learnNew = () => {
    introduceWords(stats.newWords);
    setAdded(stats.newWords.length);
  };

  if (!text)
    return (
      <div className="screen">
        <Header title="Text-Lupe" onBack={() => back('/read')} />
        <p className="muted">
          Füge einen chinesischen Text ein, zum Beispiel eine Nachricht, eine Speisekarte oder ein abgetipptes Schild. Die App zerlegt ihn in Wörter und
          zeigt, was du schon kannst. Alles passiert auf dem Gerät, ohne Internet.
        </p>
        <textarea className="lens-input" value={draft} onChange={(e) => setDraft(e.target.value)} placeholder="Chinesischen Text hier einfügen …" rows={5} lang="zh-CN" />
        <div className="row gap wrap">
          <button className="btn btn-primary" disabled={!draft.trim()} onClick={() => open(draft)}>
            <Icon name="search" size={18} /> Text ansehen
          </button>
          {'clipboard' in navigator && (
            <button className="btn" onClick={paste}>
              Aus Zwischenablage
            </button>
          )}
        </div>
        <h3 className="section-title">Zum Ausprobieren</h3>
        <div className="list">
          {SAMPLE_TEXTS.map((s) => (
            <button key={s.title} className="list-item card" onClick={() => { setDraft(s.text); open(s.text); }}>
              <span className="list-text">
                <span className="list-title">{s.title}</span>
                <span className="small muted hz-line">{s.text.slice(0, 26)}…</span>
              </span>
              <Icon name="chev" size={18} />
            </button>
          ))}
        </div>
        {Object.keys(saved).length > 0 && (
          <>
            <h3 className="section-title">Deine Texte</h3>
            <div className="list">
              {Object.entries(saved)
                .sort((a, b) => b[1].at - a[1].at)
                .map(([id, t]) => {
                  const cov = lensStats(segment(t.text, srs)).coverage;
                  return (
                    <div key={id} className="list-item card">
                      <button className="list-text lens-open" onClick={() => { setDraft(t.text); open(t.text); }}>
                        <span className="list-title hz-line">{t.text.slice(0, 22)}{t.text.length > 22 ? '…' : ''}</span>
                        <span className="small muted">{Math.round(cov * 100)} % bekannt · {new Date(t.at).toLocaleDateString('de-DE')}</span>
                      </button>
                      <button
                        className="icon-btn"
                        aria-label="Text löschen"
                        onClick={() =>
                          setState((s) => {
                            const list = { ...(s.lensTexts || {}) };
                            delete list[id];
                            return { ...s, lensTexts: list };
                          })
                        }
                      >
                        <Icon name="close" size={18} />
                      </button>
                    </div>
                  );
                })}
            </div>
          </>
        )}
      </div>
    );

  const st = sel !== null ? tokens[sel] : null;
  return (
    <div className="screen">
      <Header
        title="Text-Lupe"
        onBack={() => setText('')}
        right={
          <button className="btn btn-sm" onClick={() => setPy(!py)}>
            {py ? 'Pinyin aus' : 'Pinyin an'}
          </button>
        }
      />
      <div className={`card lens-cov ${label.cls}`}>
        <div className="lens-cov-num">{Math.round(stats.coverage * 100)} %</div>
        <div>
          <div className="list-title">{label.text}</div>
          <div className="small muted">
            {stats.known} von {stats.total} Wörtern kannst du{stats.learning ? `, ${stats.learning} lernst du gerade` : ''}.
          </div>
        </div>
      </div>
      <div className="lens-legend small">
        <span className="lk known">kann ich</span>
        <span className="lk learning">am Lernen</span>
        <span className="lk new">neu</span>
        <span className="lk unknown">außerhalb HSK 4</span>
      </div>
      <div className="card lens-text" lang="zh-CN">
        {groupTokens(tokens).map((g) => (
          <span key={g[0]} className="lens-group">
            {g.map((i) => {
              const t = tokens[i];
              return t.kind === 'other' ? (
                <span key={i} className="lens-other">{t.text}</span>
              ) : (
                <button key={i} className={`lens-tok lk ${t.kind} ${sel === i ? 'sel' : ''}`} onClick={() => setSel(sel === i ? null : i)}>
                  {py && <span className="lens-py">{t.pinyin ? <Pinyin p={t.pinyin} /> : ' '}</span>}
                  <span className="lens-hz">{t.text}</span>
                </button>
              );
            })}
          </span>
        ))}
      </div>
      {st && <TokenCard t={st} fav={!!(st.word && favorites[st.word])} />}
      {stats.newWords.length > 0 && (
        <div className="card">
          <div className="list-title">{stats.newWords.length} neue Lernwörter in diesem Text</div>
          <div className="chips lens-chips">
            {stats.newWords.map((id) => (
              <span key={id} className="chip">
                <span className="hz">{WORDS[id].h}</span> {shortGloss(WORDS[id].g)}
              </span>
            ))}
          </div>
          {added ? (
            <p className="small muted">✓ {added} Wörter kommen ab morgen in deine Wiederholungen.</p>
          ) : (
            <button className="btn btn-primary btn-block" onClick={learnNew}>
              Alle in meine Wiederholungen
            </button>
          )}
        </div>
      )}
      <p className="small muted">
        Tipp: Tippe ein Wort an. Ab etwa 98 % bekannten Wörtern liest man einen Text ohne Hilfe, ab 95 % mit etwas Nachschlagen (Hu & Nation 2000).
      </p>
    </div>
  );
}

/** Satzzeichen an das vorherige Wort binden, damit sie nicht allein am Zeilenanfang stehen */
function groupTokens(tokens: LensToken[]): number[][] {
  const groups: number[][] = [];
  tokens.forEach((t, i) => {
    if (t.kind === 'other' && groups.length && !/\n/.test(t.text)) groups[groups.length - 1].push(i);
    else groups.push([i]);
  });
  return groups;
}

function TokenCard({ t, fav }: { t: LensToken; fav: boolean }) {
  const srs = useAppState((s) => s.srs);
  const inSrs = !!(t.word && srs[t.word]);
  const parts = t.kind === 'unknown' || (t.kind === 'extra' && [...t.text].length > 1) ? charGlosses(t.text) : [];
  return (
    <div className="card lens-detail">
      <div className="row between">
        <span className="hz lens-detail-hz">{t.text}</span>
        <span className="small muted">{KIND_LABEL[t.kind]}</span>
      </div>
      {t.pinyin && <Pinyin p={t.pinyin} />}
      {t.gloss && <div>{t.gloss}</div>}
      {parts.length > 0 && (
        <div className="small muted">
          {parts.map((p) => `${p.c} ${p.p}${p.g ? ` „${p.g}“` : ''}`).join(' · ')}
        </div>
      )}
      {t.word && (
        <div className="row gap wrap">
          {!inSrs && (
            <button className="btn btn-sm btn-primary" onClick={() => introduceWords([t.word!])}>
              Lernen
            </button>
          )}
          <button className={`btn btn-sm ${fav ? 'btn-primary' : ''}`} onClick={() => toggleFavorite(t.word!)}>
            <Icon name="star" size={16} /> {fav ? 'Gemerkt' : 'Merken'}
          </button>
          <button className="btn btn-sm" onClick={() => navigate(`/word/${encodeURIComponent(t.word!)}`)}>
            Details
          </button>
        </div>
      )}
    </div>
  );
}
