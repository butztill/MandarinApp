import { useRef, useState } from 'react';
import { back } from '../lib/router';
import { Header, Icon } from '../components/common';
import { StrokeWriter, StrokeOrderStrip, type StrokeWriterHandle } from '../components/StrokeWriter';
import { STROKE_RULES, type StrokeRule } from '../lib/strokeRules';

function RuleCard({ rule, n }: { rule: StrokeRule; n: number }) {
  const writer = useRef<StrokeWriterHandle>(null);
  const [mode, setMode] = useState<'animate' | 'quiz'>('animate');
  const [done, setDone] = useState('');
  return (
    <div className="card rule-card">
      <h3>
        {n}. {rule.title}
      </h3>
      <p>{rule.text}</p>
      <div className="rule-demo">
        <StrokeWriter
          key={mode}
          ref={writer}
          char={rule.example}
          size={140}
          mode={mode}
          guided={mode === 'quiz'}
          onQuizComplete={(m) => setDone(m ? `Geschafft – ${m} Fehlstriche` : 'Perfekt! 🎉')}
        />
        <div className="rule-demo-side">
          <div className="row gap">
            <button className="btn btn-sm" onClick={() => { setDone(''); if (mode === 'animate') writer.current?.animate(); else setMode('animate'); }}>
              <Icon name="play" size={14} /> Abspielen
            </button>
            <button className="btn btn-sm btn-primary" onClick={() => { setDone(''); setMode('quiz'); }}>
              <Icon name="pen" size={14} /> Selbst
            </button>
          </div>
          {done && <p className="small">{done}</p>}
        </div>
      </div>
      <StrokeOrderStrip char={rule.example} size={38} markRule={rule.id} />
      <p className="tiny muted">Rot umrandet: der Strich, an dem man die Regel sieht.</p>
    </div>
  );
}

export function StrokeRulesScreen() {
  return (
    <div className="screen">
      <Header title="Strichfolge-Regeln" onBack={() => back('/practice')} />
      <div className="card">
        <p>
          Chinesische Zeichen werden in einer festen Reihenfolge geschrieben. Du musst sie nicht für jedes Zeichen auswendig lernen: Fast alles folgt diesen
          Grundregeln. Sind sich zwei Regeln uneinig, gewinnt meist die speziellere (weiter unten).
        </p>
        <p className="small muted">
          Außerdem gilt für fast jeden Strich: waagerechte Striche von links nach rechts, senkrechte von oben nach unten. Beim Üben zeigt dir die App unter dem
          Schreibfeld, welche Regel für den aktuellen Strich gilt.
        </p>
      </div>
      {STROKE_RULES.map((r, i) => (
        <RuleCard key={r.id} rule={r} n={i + 1} />
      ))}
    </div>
  );
}
