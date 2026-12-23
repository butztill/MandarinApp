import { back, navigate } from '../lib/router';
import { Header, Pinyin } from '../components/common';
import { lookup } from '../data';
import { ORDER_RULES, type OrderRule } from '../lib/wordOrder';

/** Beispielsatz in Blöcken: gleiche Rollen nebeneinander gehören zusammen */
function OrderBlocks({ words }: { words: [string, string][] }) {
  const blocks: { role: string; words: string[] }[] = [];
  for (const [w, role] of words) {
    const last = blocks[blocks.length - 1];
    if (last?.role === role) last.words.push(w);
    else blocks.push({ role, words: [w] });
  }
  return (
    <div className="order-blocks">
      {blocks.map((b, i) => (
        <span key={i} className="order-block">
          <span className="tiny muted">{b.role}</span>
          <span className="hz" lang="zh-CN">{b.words.join('')}</span>
          <Pinyin p={b.words.map((w) => lookup(w)?.p || '').join(' ')} className="tiny" />
        </span>
      ))}
    </div>
  );
}

function RuleCard({ rule }: { rule: OrderRule }) {
  return (
    <div className="card rule-card">
      <h3>{rule.title}</h3>
      <OrderBlocks words={rule.example} />
      <p className="small order-de">{rule.de}</p>
      <p>{rule.text}</p>
    </div>
  );
}

export function WordOrderScreen() {
  return (
    <div className="screen">
      <Header title="Satzbau-Regeln" onBack={() => back('/practice')} />
      <div className="card">
        <p>Fast jeder Satz folgt dieser Reihenfolge. Was du nicht brauchst, lässt du weg:</p>
        <OrderBlocks words={[['我', 'Wer'], ['今天', 'Wann'], ['在', 'Wo'], ['家', 'Wo'], ['吃', 'Tun'], ['米饭', 'Was']]} />
        <p className="small order-de">Ich esse heute zu Hause Reis.</p>
        <p className="small muted">Beim Satzbauen erinnert dich die App an die passende Regel, bis du sie ein paar Mal richtig angewendet hast.</p>
        <button className="btn btn-primary btn-block" onClick={() => navigate('/learn/practice/order/learned')}>
          Sätze bauen
        </button>
      </div>
      {ORDER_RULES.map((r) => (
        <RuleCard key={r.id} rule={r} />
      ))}
    </div>
  );
}
