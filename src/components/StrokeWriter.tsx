import { useEffect, useImperativeHandle, useRef, useState, forwardRef } from 'react';
import HanziWriter from 'hanzi-writer';
import { STROKE_MAP } from '../data';
import { ruleForStroke, type RuleId } from '../lib/strokeRules';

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
  /** Im Quiz: den nächsten Strich aufblinken lassen (Fortschritt bleibt erhalten) */
  hintStroke: () => void;
  /** Im Quiz: ganze Strichfolge abspielen und danach beim aktuellen Strich weitermachen */
  replayAndContinue: () => void;
}

interface Props {
  char: string;
  size?: number;
  mode: 'show' | 'animate' | 'quiz';
  outline?: boolean;
  /** Geführtes Schreiben: der nächste Strich wird jedes Mal vorgezeigt, Hinweis schon nach 1 Fehler */
  guided?: boolean;
  onQuizComplete?: (mistakes: number) => void;
  onStroke?: (strokesLeft: number, mistake: boolean) => void;
}

function cssVar(name: string, fallback: string) {
  const v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return v || fallback;
}

export const StrokeWriter = forwardRef<StrokeWriterHandle, Props>(function StrokeWriter({ char, size = 220, mode, outline = true, guided = false, onQuizComplete, onStroke }, ref) {
  const el = useRef<HTMLDivElement>(null);
  const writer = useRef<HanziWriter | null>(null);
  const [error, setError] = useState(false);
  const cb = useRef({ onQuizComplete, onStroke });
  cb.current = { onQuizComplete, onStroke };
  /** Index des Strichs, der im Quiz als Nächstes dran ist */
  const cur = useRef(0);
  const guidedRef = useRef(guided);
  guidedRef.current = guided;
  const timer = useRef<number | undefined>(undefined);

  const flash = (n: number, delay = 0) => {
    window.clearTimeout(timer.current);
    const w = writer.current;
    timer.current = window.setTimeout(() => {
      if (w && w === writer.current) void w.highlightStroke(n);
    }, delay);
  };

  const startQuiz = (from = 0) => {
    const w = writer.current;
    if (!w) return;
    cur.current = from;
    void w
      .quiz({
        quizStartStrokeNum: from,
        showHintAfterMisses: guidedRef.current ? 1 : 2,
        highlightOnComplete: true,
        onMistake: (d) => cb.current.onStroke?.(d.strokesRemaining, true),
        onCorrectStroke: (d) => {
          cur.current = d.strokeNum + 1;
          if (guidedRef.current && d.strokesRemaining > 0) flash(cur.current, 350);
          cb.current.onStroke?.(d.strokesRemaining, false);
        },
        onComplete: (d) => cb.current.onQuizComplete?.(d.totalMistakes),
      })
      .then(() => {
        if (guidedRef.current && w === writer.current) flash(from, 300);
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
    hintStroke: () => flash(cur.current),
    replayAndContinue: () => {
      const w = writer.current;
      if (!w) return;
      const from = cur.current;
      w.cancelQuiz();
      window.clearTimeout(timer.current);
      w.hideCharacter();
      void w.animateCharacter({
        onComplete: () => {
          if (w !== writer.current) return;
          window.setTimeout(() => {
            if (w === writer.current) startQuiz(from);
          }, 500);
        },
      });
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
      window.clearTimeout(timer.current);
      try {
        w.cancelQuiz();
      } catch {
        /* */
      }
      writer.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [char, size, mode]);

  // Umriss ein-/ausblenden, ohne das Quiz neu zu starten
  const firstOutline = useRef(true);
  useEffect(() => {
    if (firstOutline.current) {
      firstOutline.current = false;
      return;
    }
    if (outline) void writer.current?.showOutline();
    else void writer.current?.hideOutline();
  }, [outline]);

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

/** Strichfolge als Bildreihe: Kästchen n zeigt die Striche 1…n, der neue Strich ist farbig und nummeriert. */
export function StrokeOrderStrip({ char, size = 46, active, markRule }: { char: string; size?: number; active?: number; markRule?: RuleId }) {
  const [data, setData] = useState<CharData | null>(null);
  useEffect(() => {
    let live = true;
    setData(null);
    loadChar(char)
      .then((d) => live && setData(d))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [char]);
  if (!data) return null;
  const n = data.strokes.length;
  if (markRule && active === undefined) {
    const k = data.medians.findIndex((_, i) => ruleForStroke(data.medians as [number, number][][], i) === markRule);
    if (k >= 0) active = k;
  }
  return (
    <div className="stroke-strip" aria-label={`Strichfolge: ${n} Striche`}>
      {data.strokes.map((_, k) => {
        const start = data.medians[k]?.[0];
        return (
          <div key={k} className={'stroke-step' + (active === k ? ' active' : '')} style={{ width: size, height: size }}>
            <svg viewBox="0 0 1024 1024" width={size} height={size} aria-hidden>
              <g transform="translate(0, 900) scale(1, -1)">
                {data.strokes.slice(0, k + 1).map((d, i) => (
                  <path key={i} d={d} className={i === k ? 'new' : 'old'} />
                ))}
                {start && <circle cx={start[0]} cy={start[1]} r={40} className="start" />}
              </g>
            </svg>
            <span className="stroke-num">{k + 1}</span>
          </div>
        );
      })}
    </div>
  );
}
