import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import HanziWriter from 'hanzi-writer';
import { STROKE_MAP } from '../data';

type CharData = { strokes: string[]; medians: number[][][] };
const bundleCache = new Map<number, Promise<Record<string, CharData>>>();

function loadBundle(level: number) {
  if (!bundleCache.has(level)) {
    bundleCache.set(
      level,
      fetch(`./strokes/strokes-${level}.json`).then((r) => {
        if (!r.ok) throw new Error('Strichdaten nicht gefunden');
        return r.json();
      }),
    );
  }
  return bundleCache.get(level)!;
}

export function hasStrokes(ch: string) {
  return !!STROKE_MAP[ch];
}

export async function loadChar(ch: string): Promise<CharData> {
  const lvl = STROKE_MAP[ch];
  if (!lvl) throw new Error('keine Daten');
  const b = await loadBundle(lvl);
  return b[ch];
}

export interface StrokeWriterHandle {
  animate: () => void;
  quiz: () => void;
  reset: () => void;
  hint: () => void;
}

interface Props {
  char: string;
  size?: number;
  mode: 'show' | 'animate' | 'quiz';
  outline?: boolean;
  onQuizComplete?: (mistakes: number) => void;
  onStroke?: (strokesLeft: number, mistake: boolean) => void;
}

function cssVar(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export const StrokeWriter = forwardRef<StrokeWriterHandle, Props>(function StrokeWriter({ char, size = 220, mode, outline = true, onQuizComplete, onStroke }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [error, setError] = useState(false);
  const cb = useRef({ onQuizComplete, onStroke });
  cb.current = { onQuizComplete, onStroke };

  const startQuiz = () => {
    writer.current?.quiz({
      showHintAfterMisses: 2,
      highlightOnComplete: true,
      onMistake: (d) => cb.current.onStroke?.(d.strokesRemaining, true),
      onCorrectStroke: (d) => cb.current.onStroke?.(d.strokesRemaining, false),
      onComplete: (d) => cb.current.onQuizComplete?.(d.totalMistakes),
    });
  };

  useImperativeHandle(ref, () => ({
    animate: () => {
      writer.current?.cancelQuiz();
      writer.current?.showCharacter();
      void writer.current?.animateCharacter();
    },
    quiz: () => {
      writer.current?.cancelQuiz();
      writer.current?.hideCharacter();
      startQuiz();
    },
    reset: () => {
      writer.current?.cancelQuiz();
      writer.current?.hideCharacter();
      startQuiz();
    },
    hint: () => {
      void writer.current?.animateCharacter();
    },
  }));

  useEffect(() => {
    if (!el.current) return;
    el.current.innerHTML = '';
    setError(false);
    const w = HanziWriter.create(el.current, char, {
      width: size,
      height: size,
      padding: 8,
      showOutline: outline,
      showCharacter: mode === 'show',
      strokeAnimationSpeed: 1.1,
      delayBetweenStrokes: 180,
      strokeColor: cssVar('--ink', '#222'),
      outlineColor: cssVar('--line-strong', '#ddd'),
      drawingColor: cssVar('--ink', '#222'),
      highlightColor: cssVar('--accent', '#d7263d'),
      radicalColor: cssVar('--accent', '#d7263d'),
      drawingWidth: Math.max(14, size / 14),
      charDataLoader: (c, onLoad, onErr) => {
        loadChar(c)
          .then((d) => onLoad(d as never))
          .catch((e) => {
            setError(true);
            onErr(e);
          });
      },
    });
    writer.current = w;
    if (mode === 'animate') void w.animateCharacter();
    if (mode === 'quiz') startQuiz();
    return () => {
      try {
        w.cancelQuiz();
      } catch {
        /* */
      }
      writer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char, size, mode, outline]);

  return (
    <div className="stroke-box" style={{ width: size, height: size }}>
      <svg className="stroke-grid" width={size} height={size} aria-hidden>
        <line x1="0" y1="0" x2={size} y2={size} />
        <line x1={size} y1="0" x2="0" y2={size} />
        <line x1={size / 2} y1="0" x2={size / 2} y2={size} />
        <line x1="0" y1={size / 2} x2={size} y2={size / 2} />
      </svg>
      <div ref={el} className="stroke-canvas" />
      {error && <div className="stroke-error">Keine Strichdaten</div>}
    </div>
  );
});
