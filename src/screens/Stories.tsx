import { useEffect, useRef, useState } from 'react';
import { LEVELS, STORIES, getStory, getUnit, sentenceText } from '../data';
import { useAppState, useSettings, type AppState } from '../lib/store';
import { navigate, back } from '../lib/router';
import { Header, AudioButton, ChineseText, Icon } from '../components/common';
import { speakSequence, stopSpeaking } from '../lib/tts';
import { unitComplete } from '../lib/progress';

function storyReady(s: AppState, after: string) {
  const u = getUnit(after);
  return !u || unitComplete(s, u) || s.settings.unlockAll;
}

export function StoryList() {
  const state = useAppState((s) => s);
  return (
    <>
      <p className="small muted">Kurze Geschichten mit Vorlesefunktion und Verständnisfragen. Tippe auf ein Wort für seine Bedeutung.</p>
      {LEVELS.map((l) => (
        <section key={l.level}>
          <h3 className="section-title" style={{ color: l.color }}>
            {l.title} <span className="small muted">{l.subtitle}</span>
          </h3>
          <div className="list">
            {STORIES.filter((s) => s.level === l.level).map((st) => {
              const read = !!state.readStories[st.id];
              const ready = storyReady(state, st.after);
              const u = getUnit(st.after);
              return (
                <button key={st.id} className={`list-item card ${ready || read ? '' : 'dimmed'}`} onClick={() => navigate(`/story/${st.id}`)}>
                  <span className="list-icon">{st.icon}</span>
                  <span className="list-text">
                    <span className="list-title">{st.title}</span>
                    <span className="small muted">
                      {st.sentences.length} Sätze · {st.questions.length} Fragen
                      {!ready && u ? ` · empfohlen nach „${u.title}“` : ''}
                    </span>
                  </span>
                  {read && <Icon name="check" size={18} />}
                </button>
              );
            })}
          </div>
        </section>
      ))}
    </>
  );
}

export function StoryScreen({ id }: { id: string }) {
  const st = getStory(id);
  const settings = useSettings();
  // Nur für diese Ansicht – ändert nicht die Einstellung für Übungen
  const [py, setPy] = useState(settings.showPinyin);
  const [showDe, setShowDe] = useState(false);
  const [playing, setPlaying] = useState(-1);
  const cancel = useRef(false);
  useEffect(
    () => () => {
      cancel.current = true;
      stopSpeaking();
    },
    [],
  );
  if (!st) return <div className="screen">Geschichte nicht gefunden.</div>;
  const unit = getUnit(st.after);
  const toggleAll = async () => {
    if (playing >= 0) {
      cancel.current = true;
      stopSpeaking();
      setPlaying(-1);
      return;
    }
    cancel.current = false;
    await speakSequence(st.sentences.map(sentenceText), setPlaying, () => cancel.current);
    setPlaying(-1);
  };
  return (
    <div className="screen">
      <Header
        title={st.title}
        onBack={() => back('/read')}
        right={
          <button className="btn btn-sm" onClick={() => setPy(!py)}>
            {py ? 'Pinyin aus' : 'Pinyin an'}
          </button>
        }
      />
      <div className="story-hero card">
        <span className="story-icon">{st.icon}</span>
        <div>
          <h1>{st.title}</h1>
          <div className="small muted">
            HSK {st.level}
            {unit ? ` · passt nach Einheit „${unit.title}“` : ''}
          </div>
        </div>
      </div>
      <div className="row gap wrap">
        <button className="btn btn-sm" onClick={() => void toggleAll()}>
          <Icon name={playing >= 0 ? 'stop' : 'play'} size={14} /> {playing >= 0 ? 'Stopp' : 'Vorlesen'}
        </button>
        <button className={`btn btn-sm ${showDe ? 'btn-primary' : ''}`} onClick={() => setShowDe(!showDe)}>
          <Icon name="eye" size={16} /> Übersetzung
        </button>
      </div>
      <article className="card story-read">
        {st.sentences.map((s, i) => (
          <div key={i} className={`story-line ${playing === i ? 'active' : ''}`}>
            <div className="row">
              <ChineseText tokens={s.tokens} pinyin={s.pinyin} size="md" showPinyin={py} />
              <AudioButton text={sentenceText(s)} size="sm" />
            </div>
            {showDe && <div className="small muted">{s.de}</div>}
          </div>
        ))}
      </article>
      <button className="btn btn-primary btn-block" onClick={() => navigate(`/learn/story/${st.id}`)}>
        <Icon name="target" size={18} /> Verständnisfragen beantworten
      </button>
    </div>
  );
}
