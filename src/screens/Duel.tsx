import { Coin } from '../components/Tokens';
import { useEffect, useMemo, useRef, useState } from 'react';
import { LEVELS, WORDS, shortGloss } from '../data';
import { useAppState, useSettings, updateSettings, addXp } from '../lib/store';
import { navigate } from '../lib/router';
import { Header, Icon, Pinyin, ProgressBar } from '../components/common';
import { playSound } from '../lib/sound';
import { isNativeApp } from '../lib/native';
import { Share } from '@capacitor/share';
import {
  DUEL_SIZE,
  answerOf,
  cleanName,
  decodeDuel,
  duelId,
  duelQuestions,
  encodeDuel,
  pickDuelWords,
  saveDuel,
  shareText,
  winner,
  type DuelCode,
  type DuelResult,
  type DuelRecord,
} from '../lib/duel';

type View = { kind: 'home' } | { kind: 'play'; words: string[]; rival?: DuelResult } | { kind: 'result'; words: string[] };

const NO_DUELS: Record<string, DuelRecord> = {};

export function DuelScreen({ code }: { code?: string }) {
  const [view, setView] = useState<View>({ kind: 'home' });
  const duels = useAppState((s) => s.duels) || NO_DUELS;

  // Code aus einem Link (#/duel/HW1...) direkt annehmen
  useEffect(() => {
    if (code) accept(code);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  function accept(text: string): string | null {
    const c = decodeDuel(text);
    if (!c) return 'Das ist kein gültiger Duell-Code. Er beginnt mit „HW1.“';
    const rec = duels[duelId(c.words)];
    const them = { name: c.name, score: c.score, secs: c.secs };
    saveDuel(c.words, { them });
    if (rec?.me) setView({ kind: 'result', words: c.words });
    else setView({ kind: 'play', words: c.words, rival: them });
    return null;
  }

  if (view.kind === 'play')
    return (
      <DuelPlay
        words={view.words}
        rival={view.rival}
        onDone={() => setView({ kind: 'result', words: view.words })}
        onExit={() => setView({ kind: 'home' })}
      />
    );
  if (view.kind === 'result') return <DuelResultView words={view.words} onBack={() => setView({ kind: 'home' })} />;
  return <DuelHome onStart={(words) => setView({ kind: 'play', words })} onAccept={accept} onOpen={(words) => setView({ kind: 'result', words })} />;
}

function DuelHome({ onStart, onAccept, onOpen }: { onStart: (w: string[]) => void; onAccept: (t: string) => string | null; onOpen: (w: string[]) => void }) {
  const settings = useSettings();
  const duels = useAppState((s) => s.duels) || NO_DUELS;
  const srs = useAppState((s) => s.srs);
  const mine = Object.keys(srs).filter((id) => WORDS[id]).length;
  const [source, setSource] = useState<'mine' | number>(mine >= 20 ? 'mine' : 1);
  const [paste, setPaste] = useState('');
  const [err, setErr] = useState('');
  const list = Object.values(duels).sort((a, b) => b.at - a.at);

  return (
    <div className="screen">
      <Header title="Freund-Duell" onBack={() => navigate('/practice')} />
      <p className="muted">
        Spiel 10 Wörter so schnell und richtig wie möglich und schick deinem Freund den Code. Er spielt genau dieselben Fragen, auch am PC. Lautlos, ohne
        Anmeldung und ohne Server.
      </p>
      <label className="small muted" htmlFor="duel-name">Dein Name im Duell</label>
      <div className="search">
        <input id="duel-name" value={settings.duelName} onChange={(e) => updateSettings({ duelName: e.target.value.slice(0, 12) })} placeholder="z. B. Butz" />
      </div>

      <h3 className="section-title">Neues Duell</h3>
      <div className="seg seg-wide">
        <button className={source === 'mine' ? 'on' : ''} disabled={mine < DUEL_SIZE} onClick={() => setSource('mine')}>
          Meine ({mine})
        </button>
        {LEVELS.map((l) => (
          <button key={l.level} className={source === l.level ? 'on' : ''} onClick={() => setSource(l.level)}>
            {l.title}
          </button>
        ))}
      </div>
      <button className="btn btn-primary btn-block" onClick={() => onStart(pickDuelWords(source))}>
        <Icon name="bolt" size={18} /> Duell starten
      </button>

      <h3 className="section-title">Code von einem Freund</h3>
      <textarea className="lens-input duel-paste" rows={2} value={paste} onChange={(e) => { setPaste(e.target.value); setErr(''); }} placeholder="Nachricht oder Code einfügen (HW1.…)" />
      {err && <p className="small bad-text">{err}</p>}
      <div className="row gap wrap">
        <button className="btn btn-primary" disabled={!paste.trim()} onClick={() => setErr(onAccept(paste) || '')}>
          Annehmen
        </button>
        {'clipboard' in navigator && (
          <button
            className="btn"
            onClick={async () => {
              try {
                const t = await navigator.clipboard.readText();
                setPaste(t);
                setErr(onAccept(t) || '');
              } catch {
                setErr('Zwischenablage nicht erlaubt. Füge den Code bitte oben ein.');
              }
            }}
          >
            Aus Zwischenablage
          </button>
        )}
      </div>

      {list.length > 0 && (
        <>
          <h3 className="section-title">Bisherige Duelle</h3>
          <div className="list">
            {list.map((d) => {
              const w = d.me && d.them ? winner(d.me, d.them) : null;
              return (
                <button key={duelId(d.words)} className="list-item card" onClick={() => onOpen(d.words)}>
                  <Coin c={w === 'me' ? '胜' : w === 'them' ? '负' : w === 'tie' ? '平' : '等'} off={w !== 'me'} />
                  <span className="list-text">
                    <span className="list-title">
                      {d.them ? `gegen ${d.them.name}` : 'Noch keine Antwort'}
                    </span>
                    <span className="small muted">
                      {d.me ? `Du: ${d.me.score}/${DUEL_SIZE}` : 'Noch nicht gespielt'}
                      {d.them ? ` · ${d.them.name}: ${d.them.score}/${DUEL_SIZE}` : ''} · {new Date(d.at).toLocaleDateString('de-DE')}
                    </span>
                  </span>
                  <Icon name="chev" size={18} />
                </button>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}

function DuelPlay({ words, rival, onDone, onExit }: { words: string[]; rival?: DuelResult; onDone: () => void; onExit: () => void }) {
  const settings = useSettings();
  const qs = useMemo(() => duelQuestions(words), [words]);
  const [i, setI] = useState(0);
  const [sel, setSel] = useState<string | null>(null);
  const [score, setScore] = useState(0);
  const [now, setNow] = useState(Date.now());
  const start = useRef(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(t);
  }, []);
  const q = qs[i];
  const w = WORDS[q.word];
  const right = answerOf(q);

  const choose = (o: string) => {
    if (sel) return;
    setSel(o);
    const ok = o === right;
    const nextScore = score + (ok ? 1 : 0);
    playSound(ok ? 'correct' : 'wrong');
    setScore(nextScore);
    setTimeout(
      () => {
        if (i + 1 < qs.length) {
          setI(i + 1);
          setSel(null);
          return;
        }
        const secs = Math.round((Date.now() - start.current) / 1000);
        saveDuel(words, { me: { name: cleanName(settings.duelName), score: nextScore, secs } });
        addXp(nextScore * 2, secs, qs.length, nextScore);
        onDone();
      },
      ok ? 450 : 1100,
    );
  };

  return (
    <div className="screen">
      <Header
        title={rival ? `Duell gegen ${rival.name}` : 'Duell'}
        onBack={onExit}
        right={<span className="duel-clock">{Math.round((now - start.current) / 1000)} s</span>}
      />
      <ProgressBar value={i / qs.length} />
      {rival && (
        <p className="small muted center-text">
          {rival.name} hat {rival.score} von {DUEL_SIZE} in {rival.secs} s geschafft.
        </p>
      )}
      <div className="card duel-q">
        <div className="small muted">{q.dir === 'zh' ? 'Was bedeutet das?' : 'Welches Wort ist das?'}</div>
        {q.dir === 'zh' ? <div className="hz duel-hz">{w.h}</div> : <div className="duel-de">{shortGloss(w.g)}</div>}
        {sel && q.dir === 'zh' && <Pinyin p={w.p} />}
      </div>
      <div className={`options ${q.dir === 'de' ? 'options-grid' : 'options-text'}`}>
        {q.options.map((o, k) => (
          <button
            key={o}
            className={`option ${sel ? (o === right ? 'correct' : o === sel ? 'wrong' : 'dim') : ''}`}
            onClick={() => choose(o)}
          >
            <span className="opt-num">{k + 1}</span>
            <span className="opt-label">{q.dir === 'de' ? <span className="opt-hz hz">{o}</span> : o}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

function DuelResultView({ words, onBack }: { words: string[]; onBack: () => void }) {
  const rec = useAppState((s) => s.duels?.[duelId(words)]);
  const [msg, setMsg] = useState('');
  if (!rec) return null;
  const me = rec.me;
  const them = rec.them;
  const w = me && them ? winner(me, them) : null;
  const code: DuelCode | null = me ? { ...me, words } : null;

  const share = async () => {
    if (!code) return;
    const text = shareText(code);
    try {
      if (isNativeApp) await Share.share({ text, dialogTitle: 'Duell an Freund schicken' });
      else if (navigator.share) await navigator.share({ text });
      else {
        await navigator.clipboard.writeText(text);
        setMsg('Kopiert. Füge die Nachricht in deinem Messenger ein.');
      }
    } catch {
      try {
        await navigator.clipboard.writeText(text);
        setMsg('Kopiert. Füge die Nachricht in deinem Messenger ein.');
      } catch {
        setMsg('Kopieren ging nicht. Markiere den Code unten von Hand.');
      }
    }
  };

  return (
    <div className="screen">
      <Header title="Duell-Ergebnis" onBack={onBack} />
      <div className="card duel-result">
        <Coin c={w === 'me' ? '胜' : w === 'them' ? '再' : w === 'tie' ? '平' : '等'} size="l" />
        <h2>
          {w === 'me' ? 'Gewonnen!' : w === 'them' ? `${them!.name} war diesmal besser` : w === 'tie' ? 'Unentschieden!' : 'Jetzt deinen Freund herausfordern'}
        </h2>
        <div className="duel-vs">
          <div>
            <div className="small muted">Du</div>
            <div className="duel-score">{me ? `${me.score}/${DUEL_SIZE}` : '–'}</div>
            <div className="small muted">{me ? `${me.secs} s` : 'noch nicht gespielt'}</div>
          </div>
          <div className="duel-vs-sep">gegen</div>
          <div>
            <div className="small muted">{them?.name || 'Freund'}</div>
            <div className="duel-score">{them ? `${them.score}/${DUEL_SIZE}` : '?'}</div>
            <div className="small muted">{them ? `${them.secs} s` : 'wartet auf Antwort'}</div>
          </div>
        </div>
      </div>
      {code && (
        <>
          <button className="btn btn-primary btn-block" onClick={() => void share()}>
            {them ? 'Ergebnis zurückschicken' : 'An Freund schicken'}
          </button>
          {msg && <p className="small muted">{msg}</p>}
          <div className="card small duel-code" onClick={(e) => window.getSelection()?.selectAllChildren(e.currentTarget)}>
            {encodeDuel(code)}
          </div>
        </>
      )}
      <h3 className="section-title">Die Wörter dieser Runde</h3>
      <div className="chips">
        {words.map((id) => (
          <button key={id} className="chip" onClick={() => navigate(`/word/${encodeURIComponent(id)}`)}>
            <span className="hz">{WORDS[id].h}</span> {shortGloss(WORDS[id].g)}
          </button>
        ))}
      </div>
    </div>
  );
}
