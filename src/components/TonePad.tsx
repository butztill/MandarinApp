import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { toneFromSwipe, type Point } from '../lib/toneSwipe';
import { TONE_COLORS, TONE_NAMES } from '../lib/pinyin';

const GUIDES = ['M8 14h32', 'M8 32 40 10', 'M8 14l16 20 16-22', 'M8 10l32 22'];

/** Feld, in das man den Tonverlauf mit dem Finger (oder der Maus) zeichnet */
export function TonePad({ onTone, disabled, label }: { onTone: (t: number) => void; disabled?: boolean; label: string }) {
  const box = useRef<HTMLDivElement>(null);
  const pts = useRef<Point[]>([]);
  const pointer = useRef<number | null>(null);
  const [trace, setTrace] = useState('');
  const [tone, setTone] = useState<number | null | undefined>(undefined); // undefined = noch nichts gezeichnet

  const timer = useRef<number>();
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const add = (e: PointerEvent) => {
    const r = box.current!.getBoundingClientRect();
    pts.current.push({ x: e.clientX - r.left, y: e.clientY - r.top });
    setTrace(pts.current.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' '));
  };
  const down = (e: PointerEvent) => {
    e.preventDefault(); // Fokus im Eingabefeld behalten
    if (disabled || pointer.current !== null) return;
    pointer.current = e.pointerId;
    box.current!.setPointerCapture(e.pointerId);
    pts.current = [];
    window.clearTimeout(timer.current);
    setTone(undefined);
    add(e);
  };
  const move = (e: PointerEvent) => {
    if (e.pointerId === pointer.current) add(e);
  };
  const up = (e: PointerEvent) => {
    if (e.pointerId !== pointer.current) return;
    pointer.current = null;
    const t = toneFromSwipe(pts.current);
    setTone(t);
    if (!t) return;
    onTone(t);
    // kurz stehen lassen, dann Platz für die nächste Silbe machen
    timer.current = window.setTimeout(() => {
      setTrace('');
      setTone(undefined);
    }, 1100);
  };
  const cancel = (e: PointerEvent) => {
    if (e.pointerId !== pointer.current) return;
    pointer.current = null;
    setTrace('');
  };

  return (
    <div
      ref={box}
      className={`tone-pad ${disabled ? 'off' : ''}`}
      style={{ ['--tc' as string]: tone ? TONE_COLORS[tone] : 'var(--accent)' }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      // iOS: Tastatur beim Zeichnen offen lassen
      onMouseDown={(e) => e.preventDefault()}
    >
      {!trace && (
        <svg className="tone-pad-guides" viewBox="0 0 192 44" aria-hidden="true">
          {GUIDES.map((d, i) => (
            <path key={i} d={d} transform={`translate(${i * 48} 0)`} style={{ stroke: TONE_COLORS[i + 1] }} />
          ))}
        </svg>
      )}
      <svg className="tone-pad-trace" aria-hidden="true">
        <polyline points={trace} />
      </svg>
      <span className="tone-pad-label" aria-live="polite">
        {tone === undefined ? label : tone === null ? 'Nicht erkannt, zeichne noch einmal' : TONE_NAMES[tone]}
      </span>
    </div>
  );
}
