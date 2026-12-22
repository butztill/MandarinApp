import { useEffect, useRef, useState, type ReactNode } from 'react';
import { speak, onSpeaking, ttsSupported } from '../lib/tts';
import { lookup, isPunct, WORDS } from '../data';
import { splitSyllables, toneOf } from '../lib/pinyin';
import { navigate } from '../lib/router';
import { useSettings, useAppState, toggleFavorite } from '../lib/store';

// ---------- Icons (inline SVG) ----------
export function Icon({ name, size = 22 }: { name: string; size?: number }) {
  const p = { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true };
  switch (name) {
    case 'speaker':
      return (<svg {...p}><path d="M11 5 6 9H2v6h4l5 4z" fill="currentColor" stroke="none" /><path d="M15.5 8.5a5 5 0 0 1 0 7" /><path d="M19 5a10 10 0 0 1 0 14" /></svg>);
    case 'turtle':
      return (<svg {...p}><path d="M4 14c0-4 3.6-7 8-7s8 3 8 7H4z" /><path d="M20 14h1.5a1.5 1.5 0 0 0 0-3H20" /><path d="M7 14v3M17 14v3" /><path d="M9 7.5 12 11l3-3.5" /></svg>);
    case 'expand':
      return (<svg {...p}><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7" /></svg>);
    case 'home':
      return (<svg {...p}><path d="M3 11 12 4l9 7" /><path d="M5 10v10h14V10" /><path d="M10 20v-6h4v6" /></svg>);
    case 'dumbbell':
      return (<svg {...p}><path d="M6 7v10M18 7v10M3 9v6M21 9v6M6 12h12" /></svg>);
    case 'book':
      return (<svg {...p}><path d="M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2z" /><path d="M4 19V5" /><path d="M8 7h7" /></svg>);
    case 'search':
      return (<svg {...p}><circle cx="11" cy="11" r="7" /><path d="m20 20-4-4" /></svg>);
    case 'user':
      return (<svg {...p}><circle cx="12" cy="8" r="4" /><path d="M4 21c1.5-4 4.5-6 8-6s6.5 2 8 6" /></svg>);
    case 'close':
      return (<svg {...p}><path d="M6 6l12 12M18 6 6 18" /></svg>);
    case 'back':
      return (<svg {...p}><path d="M15 5l-7 7 7 7" /></svg>);
    case 'gear':
      return (<svg {...p}><circle cx="12" cy="12" r="3" /><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z" /></svg>);
    case 'check':
      return (<svg {...p}><path d="m5 12 5 5 9-10" /></svg>);
    case 'lock':
      return (<svg {...p}><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>);
    case 'star':
      return (<svg {...p}><path d="m12 3 2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" fill="currentColor" stroke="none" /></svg>);
    case 'mic':
      return (<svg {...p}><rect x="9" y="3" width="6" height="11" rx="3" /><path d="M5 11a7 7 0 0 0 14 0M12 18v3" /></svg>);
    case 'play':
      return (<svg {...p}><path d="M7 4v16l13-8z" fill="currentColor" stroke="none" /></svg>);
    case 'stop':
      return (<svg {...p}><rect x="6" y="6" width="12" height="12" rx="2" fill="currentColor" stroke="none" /></svg>);
    case 'pen':
      return (<svg {...p}><path d="M4 20h4L19 9l-4-4L4 16z" /><path d="m13 7 4 4" /></svg>);
    case 'flame':
      return (<svg {...p}><path d="M12 22c4 0 7-3 7-7 0-5-5-7-5-12-3 2-5 5-5 8-1-1-2-2-2-4-2 2-2 5-2 8 0 4 3 7 7 7z" fill="currentColor" stroke="none" /></svg>);
    case 'bolt':
      return (<svg {...p}><path d="M13 2 4 14h7l-1 8 9-12h-7z" fill="currentColor" stroke="none" /></svg>);
    case 'eye':
      return (<svg {...p}><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" /><circle cx="12" cy="12" r="3" /></svg>);
    case 'chev':
      return (<svg {...p}><path d="m9 5 7 7-7 7" /></svg>);
    case 'refresh':
      return (<svg {...p}><path d="M20 11a8 8 0 1 0-2.3 5.7" /><path d="M20 4v7h-7" /></svg>);
    case 'chat':
      return (<svg {...p}><path d="M4 5h16v11H8l-4 4z" /></svg>);
    case 'music':
      return (<svg {...p}><path d="M9 18V5l11-2v13" /><circle cx="6" cy="18" r="3" /><circle cx="17" cy="16" r="3" /></svg>);
    case 'cards':
      return (<svg {...p}><rect x="3" y="6" width="14" height="14" rx="2" /><path d="M7 3h12a2 2 0 0 1 2 2v12" /></svg>);
    case 'ear':
      return (<svg {...p}><path d="M7 9a5 5 0 0 1 10 0c0 3-3 4-3 7a3 3 0 0 1-6 0" /><path d="M10 9a2 2 0 0 1 4 0" /></svg>);
    case 'keyboard':
      return (<svg {...p}><rect x="2" y="6" width="20" height="12" rx="2" /><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10" /></svg>);
    case 'puzzle':
      return (<svg {...p}><path d="M10 3h4v3a2 2 0 1 0 4 0V3h3v7h-3a2 2 0 1 0 0 4h3v7h-7v-3a2 2 0 1 0-4 0v3H3v-7h3a2 2 0 1 0 0-4H3V3z" /></svg>);
    case 'target':
      return (<svg {...p}><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="5" /><circle cx="12" cy="12" r="1" fill="currentColor" /></svg>);
    case 'mask':
      return (<svg {...p}><path d="M4 5c5 2 11 2 16 0v7c0 5-4 8-8 9-4-1-8-4-8-9z" /><path d="M8 10.5h2M14 10.5h2M8.5 15c2 1.7 5 1.7 7 0" /></svg>);
    case 'cap':
      return (<svg {...p}><path d="M2 9l10-5 10 5-10 5z" /><path d="M6 11.5V16c2 2.5 10 2.5 12 0v-4.5M22 9v6" /></svg>);
    default:
      return null;
  }
}

// ---------- Audio-Knopf ----------
export function AudioButton({ text, size = 'md', slow = false, label, autoplay = false, className = '' }: { text: string; size?: 'sm' | 'md' | 'lg' | 'xl'; slow?: boolean; label?: string; autoplay?: boolean; className?: string }) {
  const [active, setActive] = useState(false);
  useEffect(() => onSpeaking((on, t) => setActive(on && t === text)), [text]);
  useEffect(() => {
    if (autoplay) {
      const t = setTimeout(() => void speak(text, { slow }), 250);
      return () => clearTimeout(t);
    }
  }, [autoplay, text, slow]);
  if (!ttsSupported) return null;
  return (
    <button
      type="button"
      className={`audio-btn audio-${size} ${active ? 'playing' : ''} ${slow ? 'slow' : ''} ${className}`}
      onClick={(e) => {
        e.stopPropagation();
        void speak(text, { slow });
      }}
      aria-label={label || (slow ? 'Langsam vorlesen' : 'Vorlesen')}
      title={slow ? 'Langsam' : 'Vorlesen'}
    >
      <Icon name={slow ? 'turtle' : 'speaker'} size={size === 'sm' ? 16 : size === 'xl' ? 34 : size === 'lg' ? 28 : 22} />
    </button>
  );
}

// ---------- Pinyin mit Tonfarben ----------
export function Pinyin({ p, colored = true, className = '' }: { p: string; colored?: boolean; className?: string }) {
  if (!colored) return <span className={`pinyin ${className}`}>{p}</span>;
  const parts = p.split(/(\s+)/);
  return (
    <span className={`pinyin ${className}`}>
      {parts.map((part, i) =>
        /\s+/.test(part) ? (
          part
        ) : (
          splitSyllables(part).map((syl, j) => (
            <span key={`${i}-${j}`} className={`t${toneOf(syl)}`}>
              {syl}
            </span>
          ))
        ),
      )}
    </span>
  );
}

// ---------- Wort-Popover ----------
type PopState = { token: string; x: number; y: number } | null;
let popState: PopState = null;
const popListeners = new Set<() => void>();
export function showWordPopover(token: string, rect: DOMRect) {
  popState = { token, x: rect.left + rect.width / 2, y: rect.bottom };
  popListeners.forEach((l) => l());
}
export function hideWordPopover() {
  popState = null;
  popListeners.forEach((l) => l());
}

export function WordPopover() {
  const [, force] = useState(0);
  const favorites = useAppState((s) => s.favorites);
  const settings = useSettings();
  useEffect(() => {
    const l = () => force((n) => n + 1);
    popListeners.add(l);
    return () => void popListeners.delete(l);
  }, []);
  useEffect(() => {
    const h = () => hideWordPopover();
    window.addEventListener('hashchange', h);
    window.addEventListener('resize', h);
    return () => {
      window.removeEventListener('hashchange', h);
      window.removeEventListener('resize', h);
    };
  }, []);
  if (!popState) return null;
  const info = lookup(popState.token);
  if (!info) return null;
  const width = Math.min(300, window.innerWidth - 24);
  const left = Math.max(12, Math.min(window.innerWidth - width - 12, popState.x - width / 2));
  const below = popState.y + 180 < window.innerHeight;
  const style = below ? { left, top: popState.y + 8, width } : { left, bottom: window.innerHeight - popState.y + 48, width };
  return (
    <>
      <div className="popover-backdrop" onClick={hideWordPopover} />
      <div className="popover card" style={style} role="dialog">
        <div className="popover-head">
          <span className="hz popover-hz">{info.h}</span>
          <span className="row">
            {info.word && (
              <button className={`icon-btn fav-btn ${favorites[info.word.id] ? 'on' : ''}`} onClick={() => toggleFavorite(info.word!.id)} aria-label="Merkliste">
                <Icon name="star" size={20} />
              </button>
            )}
            <AudioButton text={info.h} size="sm" autoplay={settings.autoplay} />
          </span>
        </div>
        <Pinyin p={info.p} />
        <div className="popover-gloss">{info.g}</div>
        {info.word && (
          <button
            className="link-btn"
            onClick={() => {
              hideWordPopover();
              navigate(`/word/${encodeURIComponent(info.word!.id)}`);
            }}
          >
            Details & Schreibweise →
          </button>
        )}
      </div>
    </>
  );
}

// ---------- Chinesischer Text mit Pinyin ----------
export function ChineseText({
  tokens,
  pinyin,
  showPinyin,
  size = 'md',
  interactive = true,
  highlight,
  hideIndex,
  className = '',
}: {
  tokens: string[];
  pinyin?: string[];
  showPinyin?: boolean;
  size?: 'sm' | 'md' | 'lg' | 'xl';
  interactive?: boolean;
  highlight?: string[];
  hideIndex?: number;
  className?: string;
}) {
  const settings = useSettings();
  const sp = showPinyin ?? settings.showPinyin;
  // Satzzeichen an das vorherige Wort binden, damit sie nicht allein umbrechen
  const groups: number[][] = [];
  tokens.forEach((t, i) => {
    if (isPunct(t) && groups.length && !/^[“‘（《]$/.test(t)) groups[groups.length - 1].push(i);
    else if (groups.length && /^[“‘（《]$/.test(tokens[i - 1] || '')) groups[groups.length - 1].push(i);
    else groups.push([i]);
  });
  return (
    <span className={`zh-text zh-${size} ${className}`} lang="zh-CN">
      {groups.map((g, gi) => (
        <span key={gi} className="tok-group">
        {g.map((i) => {
        const t = tokens[i];
        const punct = isPunct(t);
        if (i === hideIndex) {
          return (
            <span key={i} className="tok gap">
              <span className="tok-hz">{'＿'.repeat(Math.max(2, [...t].length))}</span>
              {sp && <span className="tok-py">&nbsp;</span>}
            </span>
          );
        }
        const known = !punct && (WORDS[t] || lookup(t));
        return (
          <span
            key={i}
            className={`tok ${punct ? 'punct' : ''} ${interactive && known ? 'tappable' : ''} ${highlight?.includes(t) ? 'hl' : ''}`}
            onClick={
              interactive && known
                ? (e) => {
                    e.stopPropagation();
                    showWordPopover(t, (e.currentTarget as HTMLElement).getBoundingClientRect());
                  }
                : undefined
            }
          >
            <span className="tok-hz">{t}</span>
            {sp && <span className="tok-py">{punct ? ' ' : <Pinyin p={pinyin?.[i] || ''} />}</span>}
          </span>
        );
      })}
        </span>
      ))}
    </span>
  );
}

// ---------- Kleine Bausteine ----------
export function Toggle({ label, desc, value, onChange }: { label: string; desc?: string; value: boolean; onChange: (v: boolean) => void }) {
  return (
    <label className="setting">
      <span>
        <span className="setting-label">{label}</span>
        {desc && <span className="tiny muted block">{desc}</span>}
      </span>
      <input type="checkbox" className="switch" checked={value} onChange={(e) => onChange(e.target.checked)} />
    </label>
  );
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  return (
    <div className="progress">
      <div className="progress-fill" style={{ width: `${Math.max(0, Math.min(1, value)) * 100}%`, background: color }} />
    </div>
  );
}

export function Ring({ value, size = 56, stroke = 6, color = 'var(--accent)', children }: { value: number; size?: number; stroke?: number; color?: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring" style={{ width: size, height: size }}>
      <svg width={size} height={size}>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--line)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          fill="none"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={c * (1 - Math.max(0, Math.min(1, value)))}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
      </svg>
      <div className="ring-label">{children}</div>
    </div>
  );
}

export function Header({ title, onBack, right }: { title: ReactNode; onBack?: () => void; right?: ReactNode }) {
  return (
    <header className="topbar">
      {onBack ? (
        <button className="icon-btn" onClick={onBack} aria-label="Zurück">
          <Icon name="back" />
        </button>
      ) : (
        <span className="topbar-spacer" />
      )}
      <h1 className="topbar-title">{title}</h1>
      <div className="topbar-right">{right}</div>
    </header>
  );
}

export function Modal({ children, onClose }: { children: ReactNode; onClose: () => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal card" ref={ref} onClick={(e) => e.stopPropagation()}>
        {children}
      </div>
    </div>
  );
}

export function Mastery({ level }: { level: number }) {
  return (
    <span className="mastery" title={['Neu', 'Gesehen', 'Lernend', 'Gefestigt', 'Gemeistert'][level]}>
      {[1, 2, 3, 4].map((i) => (
        <i key={i} className={i <= level ? 'on' : ''} />
      ))}
    </span>
  );
}

/** Einfache Markdown-Fettschrift **x** */
export function Rich({ text }: { text: string }) {
  const parts = text.split(/(\*\*[^*]+\*\*)/g);
  return (
    <>
      {parts.map((p, i) =>
        p.startsWith('**') ? (
          <strong key={i}>{p.slice(2, -2)}</strong>
        ) : (
          <span key={i}>{p.split(/([㐀-鿿]+)/g).map((q, j) => (/[㐀-鿿]/.test(q) ? <span key={j} className="hz-inline" lang="zh-CN">{q}</span> : q))}</span>
        ),
      )}
    </>
  );
}
