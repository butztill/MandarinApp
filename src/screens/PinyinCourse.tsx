import { useMemo, useState } from 'react';
import { SYLLABLES } from '../data';
import { Header, Icon } from '../components/common';
import { navigate, back } from '../lib/router';
import { speak } from '../lib/tts';
import { applyTone, TONE_NAMES } from '../lib/pinyin';
import { ToneGlyph } from './Session';

const INITIALS: [string, string][] = [
  ['b', 'wie deutsches „p“, aber ohne Hauch'],
  ['p', 'wie „p“ mit kräftigem Hauch'],
  ['m', 'wie „m“'],
  ['f', 'wie „f“'],
  ['d', 'wie „t“ ohne Hauch'],
  ['t', 'wie „t“ mit Hauch'],
  ['n', 'wie „n“'],
  ['l', 'wie „l“'],
  ['g', 'wie „k“ ohne Hauch'],
  ['k', 'wie „k“ mit Hauch'],
  ['h', 'wie „ch“ in „Bach“'],
  ['j', 'wie „dj“, Zunge flach'],
  ['q', 'wie „tch“ mit Hauch'],
  ['x', 'zwischen „ch“ (ich) und „s“'],
  ['zh', 'wie „dsch“, Zunge zurück'],
  ['ch', 'wie „tsch“ mit Hauch'],
  ['sh', 'wie „sch“, Zunge zurück'],
  ['r', 'wie englisches „r“ in „run“'],
  ['z', 'wie „ds“'],
  ['c', 'wie „ts“ mit Hauch (wie „z“ in „Zeit“)'],
  ['s', 'wie stimmloses „s“ in „Haus“'],
  ['y', 'wie „j“ in „ja“'],
  ['w', 'wie englisches „w“'],
];

const FINALS: [string, string][] = [
  ['a', 'wie „a“ in „Vater“'],
  ['o', 'wie „o“, leicht zu „uo“'],
  ['e', 'dumpfes „ö/ä“ hinten im Hals'],
  ['i', 'wie „i“; nach z/c/s/zh/ch/sh/r ein gesummtes Nicht-i'],
  ['u', 'wie „u“'],
  ['ü', 'wie deutsches „ü“ (nach j/q/x/y als „u“ geschrieben)'],
  ['ai', 'wie „ei“ in „mein“'],
  ['ei', 'wie „ej“ in „hey“'],
  ['ao', 'wie „au“ in „Haus“'],
  ['ou', 'wie „ou“ in „Show“'],
  ['an', 'wie „an“'],
  ['en', 'wie „en“ mit dumpfem e'],
  ['ang', 'wie „ang“ in „lang“'],
  ['eng', 'wie „eng“ mit dumpfem e'],
  ['ong', 'wie „ung“ in „Zunge“'],
  ['er', 'wie amerikanisches „er“'],
  ['ia', '„ja“'],
  ['ie', '„je“ wie in „Jäger“'],
  ['iao', '„jau“'],
  ['iu', '„jou“ (eigentlich iou)'],
  ['ian', '„jän“ – Achtung: wie „jen“!'],
  ['in', '„in“'],
  ['iang', '„jang“'],
  ['ing', '„ing“'],
  ['iong', '„jung“'],
  ['ua', '„wa“'],
  ['uo', '„wo“'],
  ['uai', '„wai“'],
  ['ui', '„wei“ (eigentlich uei)'],
  ['uan', '„wan“'],
  ['un', '„wen“ (eigentlich uen)'],
  ['uang', '„wang“'],
  ['üe', '„üä“'],
  ['üan', '„üän“'],
  ['ün', '„ün“'],
];

const TABLE_INITIALS = ['', 'b', 'p', 'm', 'f', 'd', 't', 'n', 'l', 'g', 'k', 'h', 'j', 'q', 'x', 'zh', 'ch', 'sh', 'r', 'z', 'c', 's'];
const TABLE_FINALS = ['a', 'o', 'e', 'i', 'er', 'ai', 'ei', 'ao', 'ou', 'an', 'en', 'ang', 'eng', 'ong', 'ia', 'ie', 'iao', 'iu', 'ian', 'in', 'iang', 'ing', 'iong', 'u', 'ua', 'uo', 'uai', 'ui', 'uan', 'un', 'uang', 'ü', 'üe', 'üan', 'ün'];

const ZERO: Record<string, string> = {
  i: 'yi', in: 'yin', ing: 'ying', ia: 'ya', ie: 'ye', iao: 'yao', iu: 'you', ian: 'yan', iang: 'yang', iong: 'yong',
  u: 'wu', ua: 'wa', uo: 'wo', uai: 'wai', ui: 'wei', uan: 'wan', un: 'wen', uang: 'wang',
  ü: 'yu', üe: 'yue', üan: 'yuan', ün: 'yun',
};

function spell(ini: string, fin: string) {
  if (!ini) return ZERO[fin] || fin;
  if (['j', 'q', 'x'].includes(ini) && fin.startsWith('ü')) return ini + fin.replace('ü', 'u');
  return ini + fin;
}
const keyOf = (spelled: string) => spelled.replace(/ü/g, 'v');

function charFor(spelled: string, tone: number): string | null {
  const t = SYLLABLES[keyOf(spelled)];
  if (!t) return null;
  return t[String(tone)] || t['1'] || t['2'] || t['3'] || t['4'] || null;
}

function playSyl(spelled: string, tone: number) {
  const c = charFor(spelled, tone);
  if (c) void speak(c);
}

export function PinyinScreen() {
  const [tone, setTone] = useState(1);
  const [tab, setTab] = useState<'tones' | 'sounds' | 'table' | 'rules'>('tones');
  const ma = SYLLABLES['ma'] || {};
  const rows = useMemo(
    () =>
      TABLE_FINALS.map((f) => ({
        f,
        cells: TABLE_INITIALS.map((i) => {
          const sp = spell(i, f);
          return SYLLABLES[keyOf(sp)] ? sp : null;
        }),
      })).filter((r) => r.cells.some(Boolean)),
    [],
  );
  return (
    <div className="screen">
      <Header title="Pinyin & Aussprache" onBack={() => back('/')} />
      <div className="seg seg-wide">
        {(
          [
            ['tones', 'Töne'],
            ['sounds', 'Laute'],
            ['table', 'Silbentabelle'],
            ['rules', 'Regeln'],
          ] as const
        ).map(([id, label]) => (
          <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'tones' && (
        <>
          <div className="card">
            <h2>Die vier Töne</h2>
            <p>
              Chinesisch ist eine <strong>Tonsprache</strong>: Dieselbe Silbe bedeutet mit anderem Tonverlauf etwas ganz anderes. Hör dir die Silbe „ma“ in allen vier Tönen an:
            </p>
            <div className="tone-cards">
              {[1, 2, 3, 4].map((t) => (
                <button key={t} className={`tone-card t${t}`} onClick={() => ma[t] && void speak(ma[t])}>
                  <ToneGlyph t={t} />
                  <span className="tone-card-py">{applyTone('ma', t)}</span>
                  <span className="hz">{ma[t]}</span>
                  <span className="tiny">{TONE_NAMES[t].split('–')[1]}</span>
                </button>
              ))}
            </div>
            <p className="small muted">
              妈 mā = Mama · 麻 má = Hanf · 马 mǎ = Pferd · 骂 mà = schimpfen. In dieser App sind die Töne farbig markiert:
              <span className="t1"> 1. Ton</span>, <span className="t2">2. Ton</span>, <span className="t3">3. Ton</span>, <span className="t4">4. Ton</span>, <span className="t5">neutral</span>.
            </p>
          </div>
          <div className="card">
            <h3>Wie klingen die Töne?</h3>
            <ul className="plain">
              <li><strong className="t1">1. Ton (ā)</strong> – hoch und gerade, wie ein langes Singen: „Aaaa“.</li>
              <li><strong className="t2">2. Ton (á)</strong> – steigend, wie bei einer erstaunten Frage: „Hä?“</li>
              <li><strong className="t3">3. Ton (ǎ)</strong> – tief, fällt und steigt wieder. Im Satz meist nur tief.</li>
              <li><strong className="t4">4. Ton (à)</strong> – kurz und kräftig fallend, wie ein Befehl: „Halt!“</li>
              <li>
                <strong className="t5">Neutraler Ton (a)</strong> – kurz und leicht, ohne Betonung (z. B. 吗 ma, 的 de).{' '}
                <button className="link-btn t5" onClick={() => void speak('妈妈')}>
                  ▶ Anhören: 妈妈 māma (das zweite „ma“ ist neutral)
                </button>
              </li>
            </ul>
          </div>
          <div className="card">
            <h3>Töne trainieren</h3>
            <p className="small muted">Höre Wörter und bestimme den Ton jeder Silbe.</p>
            <div className="row gap wrap">
              <button className="btn btn-primary" onClick={() => navigate('/learn/tonedrill/1')}>
                <Icon name="music" size={18} /> Einzelne Silben
              </button>
              <button className="btn" onClick={() => navigate('/learn/tonedrill/2')}>
                <Icon name="music" size={18} /> Tonpaare
              </button>
            </div>
          </div>
        </>
      )}

      {tab === 'sounds' && (
        <>
          <ToneSelector tone={tone} setTone={setTone} />
          <div className="card">
            <h2>Anlaute (Initialen)</h2>
            <p className="small muted">Tippe zum Anhören. „Hauch“ bedeutet: ein kleiner Luftstoß nach dem Laut – halte die Hand vor den Mund!</p>
            <div className="sound-grid">
              {INITIALS.map(([i, hint]) => {
                const ex = ['y', 'w'].includes(i) ? (i === 'y' ? 'ya' : 'wa') : ['zh', 'ch', 'sh', 'r', 'z', 'c', 's'].includes(i) ? i + 'i' : ['j', 'q', 'x'].includes(i) ? i + 'i' : ['g', 'k', 'h'].includes(i) ? i + 'e' : ['f'].includes(i) ? 'fo' : i + 'a';
                return (
                  <button key={i} className="sound-cell" onClick={() => playSyl(ex, tone)}>
                    <span className="sound-big">{i}</span>
                    <span className="tiny muted">{applyTone(ex, tone)}</span>
                    <span className="tiny">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
          <div className="card">
            <h2>Auslaute (Finalen)</h2>
            <div className="sound-grid">
              {FINALS.map(([f, hint]) => {
                const sp = spell(f.startsWith('ü') ? 'l' : '', f);
                const ex = SYLLABLES[keyOf(sp)] ? sp : spell('', f);
                return (
                  <button key={f} className="sound-cell" onClick={() => playSyl(ex, tone)}>
                    <span className="sound-big">{f}</span>
                    <span className="tiny muted">{applyTone(ex.replace('v', 'ü'), tone)}</span>
                    <span className="tiny">{hint}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}

      {tab === 'table' && (
        <>
          <ToneSelector tone={tone} setTone={setTone} />
          <p className="small muted">Alle Silben des Hochchinesischen. Tippe eine Silbe zum Anhören (im gewählten Ton).</p>
          <div className="syl-table-wrap">
            <table className="syl-table">
              <thead>
                <tr>
                  <th />
                  {TABLE_INITIALS.map((i) => (
                    <th key={i || '0'}>{i || '–'}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.f}>
                    <th>{r.f}</th>
                    {r.cells.map((c, j) => (
                      <td key={j}>
                        {c && (
                          <button onClick={() => playSyl(c, tone)} className={charFor(c, tone) === (SYLLABLES[keyOf(c)] || {})[String(tone)] ? '' : 'other-tone'}>
                            {applyTone(c, tone)}
                          </button>
                        )}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {tab === 'rules' && (
        <>
          <div className="card">
            <h3>Tonänderung beim 3. Ton</h3>
            <p>
              Folgen zwei 3. Töne aufeinander, wird der erste zum <strong>2. Ton</strong>: 你好 nǐ hǎo spricht man „ní hǎo“.
            </p>
            <button className="btn btn-sm" onClick={() => void speak('你好')}>
              <Icon name="speaker" size={16} /> 你好
            </button>
          </div>
          <div className="card">
            <h3>Tonänderung bei 不 bù</h3>
            <p>
              Vor einem 4. Ton wird 不 zu <strong>bú</strong>: 不是 bú shì, 不去 bú qù. Sonst bleibt es bù: 不好 bù hǎo.
            </p>
            <div className="row gap">
              <button className="btn btn-sm" onClick={() => void speak('不是')}>不是</button>
              <button className="btn btn-sm" onClick={() => void speak('不好')}>不好</button>
            </div>
          </div>
          <div className="card">
            <h3>Tonänderung bei 一 yī</h3>
            <p>
              Allein, beim Zählen und als Ordnungszahl: <strong>yī</strong> (一, 第一). Vor einem 4. Ton: <strong>yí</strong> (一个 yí gè). Vor 1., 2. und 3. Ton: <strong>yì</strong> (一起 yì qǐ).
            </p>
            <p className="small muted">In den Beispielsätzen dieser App sind diese Änderungen bereits eingetragen.</p>
          </div>
          <div className="card">
            <h3>Schreibregeln</h3>
            <ul className="plain">
              <li>Das Tonzeichen steht auf <strong>a</strong> oder <strong>e</strong>; bei <strong>ou</strong> auf dem o; sonst auf dem letzten Vokal (liù, guì).</li>
              <li>Nach j, q, x und y wird ü als <strong>u</strong> geschrieben: 去 qù, 鱼 yú.</li>
              <li>Silben ohne Anlaut beginnen mit y oder w: i → yi, u → wu, ü → yu.</li>
              <li>iou, uei, uen werden verkürzt zu iu, ui, un.</li>
              <li>Ein Apostroph trennt Silben, die mit a, o, e beginnen: 女儿 nǚ'ér.</li>
            </ul>
          </div>
          <div className="card">
            <h3>Typische Stolperfallen</h3>
            <ul className="plain">
              <li><strong>ian</strong> spricht man wie „jän/jen“: 天 tiān ≈ „tjen“.</li>
              <li><strong>e</strong> ist kein deutsches e, sondern ein dumpfer Laut: 喝 hē.</li>
              <li><strong>zi, ci, si</strong> und <strong>zhi, chi, shi, ri</strong> haben kein echtes „i“ – der Laut wird nur gesummt.</li>
              <li><strong>b/p, d/t, g/k</strong> unterscheiden sich durch den Hauch, nicht durch Stimmhaftigkeit.</li>
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

function ToneSelector({ tone, setTone }: { tone: number; setTone: (t: number) => void }) {
  return (
    <div className="tone-select">
      <span className="small muted">Ton:</span>
      {[1, 2, 3, 4].map((t) => (
        <button key={t} className={`tone-btn ${tone === t ? 'on' : ''}`} style={{ ['--tc' as string]: `var(--tone${t})` }} onClick={() => setTone(t)}>
          <ToneGlyph t={t} />
        </button>
      ))}
    </div>
  );
}
