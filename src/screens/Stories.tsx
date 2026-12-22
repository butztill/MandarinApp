import { Tile } from '../components/Tokens';
import { STORY_GLYPHS } from '../lib/unitGlyphs';
import { useEffect, useRef, useState } from 'react';
import { getStory, getUnit, sentenceText } from '../data';
import { useSettings } from '../lib/store';
import { navigate, back } from '../lib/router';
import { Header, AudioButton, ChineseText, Icon } from '../components/common';
import { speakSequence, stopSpeaking } from '../lib/tts';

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
        <Tile c={STORY_GLYPHS[st.id]} />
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
