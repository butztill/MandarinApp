import { CHARS, TEILE } from '../data';
import { Pinyin } from './common';
import { navigate } from '../lib/router';
import { speak } from '../lib/tts';

/** Hat das Zeichen Bausteine oder eine Merkhilfe? */
export const hasParts = (c: string) => !!(CHARS[c]?.z || CHARS[c]?.m);

function PartChip({ c, link }: { c: string; link: boolean }) {
  const t = TEILE[c];
  const go = () => {
    if (!link) return void (CHARS[c] ? speak(c) : undefined);
    if (t?.b) navigate(`/bausteine/${encodeURIComponent(t.b)}`);
    else if (CHARS[c]) navigate(`/char/${encodeURIComponent(c)}`);
  };
  return (
    <button className={`part-chip ${t?.b ? 'is-baustein' : ''}`} onClick={go} title={t?.b ? 'Baustein' : undefined}>
      <span className="hz part-hz" lang="zh-CN">{c}</span>
      <span className="part-name">{t?.g || (t?.p ? <Pinyin p={t.p} /> : '–')}</span>
    </button>
  );
}

/** Ein Zeichen in Bausteine zerlegt, mit Merkhilfe und Klang-Tipp */
export function CharPartsRow({ c, link = false }: { c: string; link?: boolean }) {
  const info = CHARS[c];
  if (!info || (!info.z && !info.m)) return null;
  const k = info.k && TEILE[info.k];
  return (
    <div className="parts-row">
      <div className="parts-eq">
        <span className="hz parts-main" lang="zh-CN">{c}</span>
        {info.z && (
          <>
            <span className="parts-op">=</span>
            {info.z.map((p, i) => (
              <span key={i} className="parts-item">
                {i > 0 && <span className="parts-op">+</span>}
                <PartChip c={p} link={link} />
              </span>
            ))}
          </>
        )}
      </div>
      {info.m && <p className="parts-story">{info.m}</p>}
      {k && k.p && !info.m?.includes(info.k!) && (
        <p className="tiny muted parts-sound">
          Klang-Tipp: <span className="hz">{info.k}</span> <Pinyin p={k.p} /> klingt ähnlich wie <span className="hz">{c}</span> <Pinyin p={info.p[0]} />.
        </p>
      )}
    </div>
  );
}

/** Bausteine aller (oder nur bestimmter) Zeichen eines Wortes */
export function CharParts({ chars, link = false, title = 'Bausteine & Merkhilfe' }: { chars: string[]; link?: boolean; title?: string }) {
  const list = [...new Set(chars)].filter(hasParts);
  if (!list.length) return null;
  return (
    <div className="parts">
      <div className="tiny muted">{title}</div>
      {list.map((c) => (
        <CharPartsRow key={c} c={c} link={link} />
      ))}
    </div>
  );
}
