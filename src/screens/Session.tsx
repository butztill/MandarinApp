import { Coin, Tile } from '../components/Tokens';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { WORDS, EXAMPLES, CHARS, TEILE, BAUSTEIN_GROUPS, lookup, sentenceText, shortGloss, getStory, type Sentence } from '../data';
import { type Exercise, type SectionedExercise, type SessionSpec, type TipId, exerciseSentence, exerciseWords, shuffle, withTips, withNewWords, courseKnown } from '../lib/exercises';
import { AudioButton, ChineseText, Icon, Pinyin, ProgressBar, Modal } from '../components/common';
import { StrokeWriter, StrokeOrderStrip, loadChar, type StrokeWriterHandle } from '../components/StrokeWriter';
import { ruleHint, ruleForStroke, STROKE_RULES } from '../lib/strokeRules';
import { ORDER_LEARNED, orderHits, orderMistake, orderRule, swappedTime } from '../lib/wordOrder';
import { checkRecall, pinyinCandidates, recallHint } from '../lib/recall';
import { TonePad } from '../components/TonePad';
import { CharBreakdown } from '../components/CharBreakdown';
import { CharParts, hasParts } from '../components/CharParts';
import { speak, speakSyllable, hasSyllable, onSpeaking, stopSpeaking, getRecognition, recognizeOnce, ttsSupported } from '../lib/tts';
import { playSound, vibrate } from '../lib/sound';
import { recordCheck } from '../lib/experiment';
import { needsPinyin, recordAnswer, introduceWords, settleWord, confusedWith, pauseWord } from '../lib/srs';
import { addXp, markLesson, setState, useSettings, getState, addMistake, resolveMistake, pauseListening, pauseSpeaking, markTipSeen, markGlossSeen, markCharsSeen, noteOrderRule, writtenLevel, setWrittenLevel } from '../lib/store';
import { applyPlacement } from '../lib/progress';
import { navigate } from '../lib/router';
import { evaluateAchievements, type Achievement } from '../lib/achievements';
import { checkPinyin, TONE_NAMES, stripTones, toneOf, applyTone, splitSyllables, numericToMarks, TONE_COLORS } from '../lib/pinyin';

export interface Result {
  correct: boolean;
  solution?: ReactNode;
  note?: string;
  /** eigene Überschrift statt Lob oder „Nicht ganz …“ */
  title?: string;
  skipFeedback?: boolean;
  ungraded?: boolean;
  speakText?: string;
  /** bei falscher Auswahl: das gewählte Wort (für „nicht verwechseln“) */
  picked?: string;
  /** Pinyin in der Frage aufgedeckt: richtig zählt dann nur als „schwer“ */
  hint?: boolean;
  /** Pinyin stand von Anfang an da (eigene Vergleichszeiten, weil man damit schneller antwortet) */
  open?: boolean;
  /** Aufgaben mit mehreren Wörtern (Paare): nur diese Wörter waren falsch, die übrigen richtig */
  wrongWords?: string[];
}

/**
 * Aufgaben, bei denen ein Fehler nicht heißt, dass das Wort vergessen ist:
 * Satzbau und Übersetzung (ein Fehler betrifft nicht jedes Wort im Satz) und Schreiben, von Hand
 * oder getippt (wer ein Wort nicht aus dem Kopf schreiben kann, erkennt es trotzdem beim Lesen).
 */
const NO_LAPSE_KINDS = new Set(['build', 'translate', 'speak', 'write', 'recall']);

interface ExProps<E extends Exercise = Exercise> {
  ex: E;
  locked: boolean;
  setReady: (b: boolean) => void;
  registerCheck: (fn: (() => Result) | null) => void;
  finish: (r: Result) => void;
  /** Prüfung oder Test: keine Erinnerungen zeigen */
  test: boolean;
}

interface DoneInfo {
  xp: number;
  acc: number;
  seconds: number;
  stars: number;
  passed: boolean;
  achievements: Achievement[];
  sections?: Record<string, { total: number; correct: number }>;
  wrong?: ReactNode[];
}

interface QueueItem {
  ex: SectionedExercise;
  /** Wiederholung nach einem Fehler */
  retry: boolean;
  tries: number;
  key: number;
}

const MAX_RETRIES = 6;

/** Erklärkarten und „Neu in diesem Satz“-Karten einfügen */
function prepareQueue(spec: SessionSpec): SectionedExercise[] {
  if (spec.kind === 'basics' || spec.kind === 'bausteine') return spec.exercises;
  let list = spec.exercises as SectionedExercise[];
  // In Prüfungen und Einstufungstests wird nichts vorgesagt
  if (spec.kind !== 'exam' && spec.kind !== 'placement') {
    const st = getState();
    const known = courseKnown(spec);
    list = withNewWords(list, (t) => (WORDS[t] ? known.has(t) || !!st.srs[t] : !!st.seenGloss?.[t])) as SectionedExercise[];
  }
  return withTips(list, getState().seenTips) as SectionedExercise[];
}

// ---------------------------------------------------------------------------
/** Aufgaben mit einer einzigen Auswahl: Antippen genügt */
const QUICK_KINDS = new Set(['mc', 'question', 'measure', 'bquiz', 'fill']);
const AUTO_NEXT_MS = 1300;

export function Session({ spec, onExit, onRestart }: { spec: SessionSpec; onExit: () => void; onRestart?: () => void }) {
  const [queue, setQueue] = useState<QueueItem[]>(() =>
    prepareQueue(spec).map((ex, i) => ({ ex, retry: false, tries: 0, key: i })),
  );
  const skipListen = useRef(false);
  const [pos, setPos] = useState(0);
  const [ready, setReady] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [confirmExit, setConfirmExit] = useState(false);
  const [done, setDone] = useState<null | DoneInfo>(null);
  const sections = useRef<Record<string, { total: number; correct: number }>>({});
  const wrongList = useRef<ReactNode[]>([]);
  const [elapsed, setElapsed] = useState(0);
  const checkFn = useRef<(() => Result) | null>(null);
  const stats = useRef({ graded: 0, firstCorrect: 0, answers: 0, correct: 0, combo: 0, maxCombo: 0 });
  const start = useRef(Date.now());
  const recorded = useRef(new Set<string>());
  const helped = useRef(new Set<string>());
  // Antwortzeit: ab Anzeige der Aufgabe; war die App zwischendurch im Hintergrund, zählt sie nicht
  const shownAt = useRef(Date.now());
  const wasHidden = useRef(false);

  const item = queue[pos];
  useEffect(() => {
    shownAt.current = Date.now();
    wasHidden.current = document.hidden;
  }, [item?.key]);
  useEffect(() => {
    const h = () => {
      if (document.hidden) wasHidden.current = true;
    };
    document.addEventListener('visibilitychange', h);
    return () => document.removeEventListener('visibilitychange', h);
  }, []);
  const total = queue.length;

  const registerCheck = useCallback((fn: (() => Result) | null) => {
    checkFn.current = fn;
  }, []);

  const finishSession = useCallback(() => {
    stopSpeaking();
    const st = stats.current;
    const acc = st.graded ? st.firstCorrect / st.graded : 1;
    const seconds = Math.round((Date.now() - start.current) / 1000);
    const passed = spec.passMark ? acc >= spec.passMark : true;
    const stars = acc >= 0.95 ? 3 : acc >= 0.8 ? 2 : 1;
    let xp = 5 + st.firstCorrect;
    if (spec.kind === 'lesson' || spec.kind === 'test') xp += 5;
    if (acc === 1 && st.graded >= 5) xp += 5;
    if (!passed) xp = Math.round(xp / 2);
    if (spec.introduce && passed) {
      // Wer unterwegs nicht sprechen konnte, dessen Lektion zählt für „Laut nachsprechen“ nicht
      const noSpeak = (getState().speakPausedUntil || 0) > start.current;
      const arms = Object.fromEntries(Object.entries(spec.arms || {}).map(([w, x]) => [w, noSpeak ? { ...x, say: undefined } : x]));
      introduceWords(spec.introduce, arms);
      // Tempo für das Zeitbudget: Sekunden pro neuem Wort (gleitender Mittelwert)
      const per = seconds / Math.max(1, spec.introduce.length);
      if (per > 5 && per < 600) setState((s) => ({ ...s, paceNew: s.paceNew ? Math.round(s.paceNew * 0.7 + per * 0.3) : Math.round(per) }));
    }
    if (spec.id && passed) {
      if (spec.kind === 'lesson') markLesson(spec.id, stars);
      if (spec.kind === 'test') markLesson(`${spec.id}-test`, stars);
      if (spec.kind === 'grammar') {
        markLesson(`${spec.id}-grammar`, stars);
        setState((s) => ({ ...s, seenGrammar: { ...s.seenGrammar, [spec.id!]: Date.now() } }));
      }
      if (spec.kind === 'dialogue') {
        markLesson(`${spec.id}-dialogue`, stars);
        setState((s) => ({ ...s, readDialogues: { ...s.readDialogues, [spec.id!]: Date.now() } }));
      }
      if (spec.kind === 'placement') applyPlacement(spec.id);
      if (spec.kind === 'basics') markLesson('h1u1-basics', stars);
      if (spec.kind === 'bausteine') markLesson(spec.id, stars);
      if (spec.kind === 'story') setState((s) => ({ ...s, readStories: { ...s.readStories, [spec.id!]: Date.now() } }));
    }
    if (spec.kind === 'exam' && spec.id) {
      const id = spec.id;
      setState((s) => {
        const prev = s.exams[id];
        return { ...s, exams: { ...s.exams, [id]: { best: Math.max(prev?.best || 0, acc), last: acc, date: Date.now(), passed: (prev?.passed || false) || passed, passedAt: prev?.passedAt ?? (prev?.passed ? prev.date : passed ? Date.now() : undefined) } } };
      });
    }
    addXp(xp, seconds, st.answers, st.correct);
    const ach = evaluateAchievements();
    playSound('complete');
    setDone({ xp, acc, seconds, stars, passed, achievements: ach, sections: spec.kind === 'exam' ? sections.current : undefined, wrong: spec.kind === 'exam' ? wrongList.current : undefined });
  }, [spec]);

  const next = useCallback(() => {
    setResult(null);
    setReady(false);
    checkFn.current = null;
    let n = pos + 1;
    // nach „Kann gerade nicht hören“ alle weiteren Hör-Aufgaben überspringen
    while (skipListen.current && n < queue.length && isListening(queue[n].ex)) n++;
    if (n >= queue.length) finishSession();
    else setPos(n);
  }, [pos, queue.length, finishSession]);

  const handleResult = useCallback(
    (r: Result) => {
      if (!item) return;
      const st = stats.current;
      if (!r.ungraded && item.ex.kind !== 'intro' && item.ex.kind !== 'guess' && item.ex.kind !== 'tip' && item.ex.kind !== 'newwords' && item.ex.kind !== 'help') {
        st.answers++;
        if (r.correct) st.correct++;
        if (!item.retry) {
          st.graded++;
          if (r.correct) st.firstCorrect++;
        }
        st.combo = r.correct ? st.combo + 1 : 0;
        st.maxCombo = Math.max(st.maxCombo, st.combo);
        // SRS: nur einmal pro Wort und Sitzung beim ersten Versuch zählen
        const ms = wasHidden.current ? undefined : Date.now() - shownAt.current;
        const exk0 = item.ex;
        // Töne: Wörter mit mehr Silben brauchen länger, deshalb getrennte Vergleichswerte je Silbenzahl
        const kind = (exk0.kind === 'mc' ? `mc:${exk0.sentence ? 'context' : exk0.mode}` : exk0.kind === 'tone' ? `tone${WORDS[exk0.word]?.s.length || 1}` : exk0.kind) + (r.open ? '+py' : '');
        const helpFor: { word: string; level: number }[] = [];
        for (const w of exerciseWords(item.ex)) {
          const key = w;
          if (item.retry || recorded.current.has(key)) continue;
          if (spec.kind === 'lesson' && spec.introduce?.includes(w)) continue; // neue Wörter erst nach der Lektion
          if (!getState().srs[w]) continue;
          const ok = r.wrongWords ? !r.wrongWords.includes(w) : r.correct;
          // Kein Vergessen werten; das Wort kann in einer späteren Aufgabe zählen
          if (!ok && NO_LAPSE_KINDS.has(item.ex.kind)) continue;
          recorded.current.add(key);
          // Im 30-Tage-Check zählt nur, was ohne aufgedecktes Pinyin gewusst wurde
          if (spec.kind === 'check') recordCheck(w, ok && !r.hint);
          recordAnswer(w, ok, { ms, kind, picked: r.picked, hint: r.hint, sentence: exerciseSentence(exk0) });
          // Gestufte Hilfe: ab dem zweiten Vergessen gibt es mehr Unterstützung
          const lapses = getState().srs[w]?.lapses || 0;
          if (!ok && lapses >= 2 && !helped.current.has(w) && spec.kind !== 'check' && spec.kind !== 'placement') {
            helped.current.add(w);
            helpFor.push({ word: w, level: Math.min(4, lapses) });
          }
        }
        const exam = spec.kind === 'exam';
        if (exam) {
          const sec = item.ex.section || 'Aufgaben';
          const cur = sections.current[sec] || { total: 0, correct: 0 };
          sections.current[sec] = { total: cur.total + 1, correct: cur.correct + (r.correct ? 1 : 0) };
          if (!r.correct && r.solution) wrongList.current.push(r.solution);
        }
        const exk = item.ex;
        if (exk.kind === 'build' || exk.kind === 'fill' || exk.kind === 'translate') {
          if (!r.correct) addMistake(exk.sentence);
          else if (spec.kind === 'mistakes') resolveMistake(exk.sentence.tokens);
        }
        // Abfragen, bis es einmal richtig war (mit Obergrenze, damit niemand festhängt)
        if (!r.correct && item.tries < MAX_RETRIES && !exam) {
          setQueue((q) => {
            const out = [...q];
            // Hilfekarte direkt nach der Rückmeldung
            helpFor.forEach((h, i) => out.splice(pos + 1 + i, 0, { ex: { kind: 'help', word: h.word, level: h.level }, retry: false, tries: 0, key: q.length + 2000 + i }));
            out.push({ ex: item.ex, retry: true, tries: item.tries + 1, key: q.length + 1000 });
            // Ab dem dritten Vergessen: mehrmals mit Abstand abfragen (Nakata 2017: 5–7 Abrufe schlagen 1–3)
            if (helpFor.some((h) => h.level >= 3)) out.push({ ex: item.ex, retry: true, tries: item.tries + 1, key: q.length + 3000 });
            return out;
          });
        }
        if (r.correct && item.retry) exerciseWords(item.ex).forEach(settleWord);
        playSound(r.correct ? 'correct' : 'wrong');
        if (!r.correct) vibrate(80);
      }
      if (r.skipFeedback || spec.kind === 'exam') {
        next();
        return;
      }
      setResult(r);
      if (r.speakText && getState().settings.autoplay) void speak(r.speakText);
    },
    [item, next, spec, pos],
  );

  const onCheck = () => {
    if (result) return next();
    if (!checkFn.current) return;
    handleResult(checkFn.current());
  };

  // Schnell antworten: Bei Auswahlaufgaben prüft schon das Antippen, und Richtiges geht von selbst weiter
  const quick = getState().settings.quickAnswer !== false && !!item && QUICK_KINDS.has(item.ex.kind);
  useEffect(() => {
    if (quick && ready && !result && checkFn.current) handleResult(checkFn.current());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  const autoNext = quick && !!result && result.correct && !result.ungraded && spec.kind !== 'exam';
  useEffect(() => {
    if (!autoNext) return;
    const t = setTimeout(next, AUTO_NEXT_MS);
    return () => clearTimeout(t);
  }, [autoNext, next]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && !(e.target instanceof HTMLInputElement && !result)) {
        if (result || ready) {
          e.preventDefault();
          onCheck();
        }
      }
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  });

  useEffect(() => () => stopSpeaking(), []);
  useEffect(() => {
    if (!spec.timed) return;
    const t = setInterval(() => setElapsed(Math.round((Date.now() - start.current) / 1000)), 1000);
    return () => clearInterval(t);
  }, [spec.timed]);

  if (done) return <SessionDone spec={spec} done={done} onExit={onExit} onRestart={onRestart} />;
  if (!item) return null;

  const progress = pos / total;
  const ex = item.ex;
  const selfManaged = ex.kind === 'match' || ex.kind === 'write' || ex.kind === 'speak';

  return (
    <div className="session">
      <div className="session-top">
        <button className="icon-btn" onClick={() => (pos > 0 ? setConfirmExit(true) : onExit())} aria-label="Beenden">
          <Icon name="close" />
        </button>
        <ProgressBar value={progress} />
        {spec.timed ? (
          <span className="timer">{fmtTime(elapsed)}</span>
        ) : (
          stats.current.combo >= 3 && <span className="combo"><Icon name="flame" size={18} /> {stats.current.combo}</span>
        )}
      </div>
      {spec.kind === 'exam' && item.ex.section && (
        <div className="section-tag">
          Teil: {item.ex.section} · Aufgabe {pos + 1}/{total}
        </div>
      )}
      {item.retry && <div className="retry-tag">Noch einmal</div>}
      <div className="session-body" key={item.key}>
        <ExerciseView ex={ex} locked={!!result} setReady={setReady} registerCheck={registerCheck} finish={handleResult} test={['exam', 'placement', 'test'].includes(spec.kind)} />
      </div>
      <div className={`session-foot ${result ? (result.correct ? 'ok' : 'bad') : ''}`}>
        {result && (
          <div className="feedback">
            <div className="feedback-title">
              {result.title ? result.title : result.ungraded ? 'Weiter so!' : result.correct ? pickPraise() : 'Nicht ganz …'}
              {result.speakText && <AudioButton text={result.speakText} size="sm" />}
            </div>
            {result.solution && <div className="feedback-solution">{result.solution}</div>}
            {result.note && <div className="feedback-note">{result.note}</div>}
          </div>
        )}
        {!result && isListening(ex) && (
          <button
            className="link-btn skip-listen"
            onClick={() => {
              skipListen.current = true;
              pauseListening(15);
              handleResult({ correct: true, ungraded: true, skipFeedback: true });
            }}
          >
            Kann gerade nicht hören
          </button>
        )}
        {(!selfManaged || result) && (
          <button
            className={`btn btn-primary btn-block ${result && !result.correct ? 'btn-danger' : ''} ${autoNext ? 'auto-next' : ''}`}
            style={autoNext ? { ['--auto-ms' as string]: `${AUTO_NEXT_MS}ms` } : undefined}
            disabled={!result && !ready}
            onClick={onCheck}
          >
            {result ? 'Weiter' : ex.kind === 'guess' ? 'Auflösen' : ex.kind === 'intro' || ex.kind === 'tip' || ex.kind === 'newwords' || ex.kind === 'baustein' || ex.kind === 'help' ? 'Verstanden' : 'Prüfen'}
          </button>
        )}
      </div>
      {confirmExit && (
        <Modal onClose={() => setConfirmExit(false)}>
          <h2>Wirklich beenden?</h2>
          <p className="muted">{spec.introduce ? 'Die neuen Wörter dieser Lektion werden dann nicht gespeichert.' : 'Deine Antworten bis hierher zählen trotzdem für die Wiederholungen.'}</p>
          <div className="modal-actions">
            <button className="btn" onClick={() => setConfirmExit(false)}>
              Weiterlernen
            </button>
            <button className="btn btn-danger" onClick={onExit}>
              Beenden
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

/** Aufgaben, bei denen man hören muss */
function isListening(ex: Exercise) {
  return (ex.kind === 'mc' && ex.mode === 'listen') || (ex.kind === 'build' && ex.mode === 'listen') || ex.kind === 'tone' || (ex.kind === 'translate' && !!ex.hideText);
}

const PRAISE = ['Richtig!', 'Super!', 'Sehr gut!', 'Klasse!', '太好了！', 'Genau!', '对！'];
const pickPraise = () => PRAISE[Math.floor(Math.random() * PRAISE.length)];

function fmtTime(s: number) {
  const m = Math.floor(s / 60);
  return `${m}:${String(s % 60).padStart(2, '0')}`;
}

function SessionDone({ spec, done, onExit, onRestart }: { spec: SessionSpec; done: DoneInfo; onExit: () => void; onRestart?: () => void }) {
  const failed = !done.passed;
  return (
    <div className="session-done">
      <Coin c={failed ? '再' : done.stars === 3 ? '棒' : '好'} size="l" />
      <h1>{failed ? (spec.kind === 'exam' ? 'Noch nicht bestanden' : 'Fast geschafft!') : spec.kind === 'placement' || spec.kind === 'exam' ? 'Bestanden!' : 'Geschafft!'}</h1>
      <p className="muted">
        {failed
          ? `Du brauchst mindestens ${Math.round((spec.passMark || 0.8) * 100)} % richtige Antworten (du hattest ${Math.round(done.acc * 100)} %). Versuch es gleich noch einmal!`
          : spec.title}
      </p>
      {!failed && (spec.kind === 'lesson' || spec.kind === 'test') && (
        <div className="stars-big">
          {[1, 2, 3].map((i) => (
            <span key={i} className={i <= done.stars ? 'on' : ''}>
              <Icon name="star" size={40} />
            </span>
          ))}
        </div>
      )}
      <div className="done-stats">
        <div className="stat-box xp">
          <div className="stat-label">XP</div>
          <div className="stat-value">+{done.xp}</div>
        </div>
        <div className="stat-box acc">
          <div className="stat-label">Treffer</div>
          <div className="stat-value">{Math.round(done.acc * 100)} %</div>
        </div>
        <div className="stat-box time">
          <div className="stat-label">Zeit</div>
          <div className="stat-value">{fmtTime(done.seconds)}</div>
        </div>
      </div>
      {done.sections && (
        <div className="card exam-result">
          <h3>Ergebnis nach Prüfungsteil</h3>
          {Object.entries(done.sections).map(([sec, v]) => (
            <div key={sec} className="exam-row">
              <span>{sec}</span>
              <ProgressBar value={v.correct / v.total} />
              <strong>
                {v.correct}/{v.total}
              </strong>
            </div>
          ))}
          <p className="small muted">Bestanden ab 60 %. Die echte HSK-Prüfung ist länger, prüft aber die gleichen Fähigkeiten.</p>
        </div>
      )}
      {done.wrong && done.wrong.length > 0 && (
        <details className="card wrong-list">
          <summary>Falsche Antworten ansehen ({done.wrong.length})</summary>
          {done.wrong.map((w, i) => (
            <div key={i} className="wrong-item">
              {w}
            </div>
          ))}
        </details>
      )}
      {spec.introduce && !failed && (
        <div className="done-words card">
          <div className="small muted">Neue Wörter</div>
          <div className="chips">
            {spec.introduce.map((w) => (
              <span key={w} className="chip" onClick={() => void speak(w)}>
                <span className="hz">{w}</span> <span className="small muted">{shortGloss(WORDS[w].g)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
      {done.achievements.length > 0 && (
        <div className="done-ach">
          {done.achievements.map((a) => (
            <div key={a.id} className="ach-toast">
              <Coin c={a.icon} />
              <div>
                <strong>Erfolg freigeschaltet: {a.title}</strong>
                <div className="small muted">{a.desc}</div>
              </div>
            </div>
          ))}
        </div>
      )}
      {spec.flow === 'today' && !failed ? (
        <div className="done-actions">
          <button className="btn btn-block" onClick={onExit}>
            Für heute aufhören
          </button>
          <button className="btn btn-primary btn-block" onClick={() => navigate('/learn/today', true)} autoFocus>
            Weiter
          </button>
        </div>
      ) : (
      <div className="done-actions">
        {(failed || spec.kind === 'practice' || spec.kind === 'review') && onRestart && (
          <button className="btn btn-block" onClick={onRestart}>
            {failed ? 'Nochmal versuchen' : 'Noch eine Runde'}
          </button>
        )}
        <button className="btn btn-primary btn-block" onClick={onExit} autoFocus>
          {spec.kind === 'exam' && !failed ? 'Zur Urkunde' : 'Weiter'}
        </button>
      </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
function ExerciseView(props: ExProps) {
  const { ex } = props;
  switch (ex.kind) {
    case 'intro':
      return <IntroEx {...(props as ExProps<typeof ex>)} />;
    case 'guess':
      return <GuessEx {...(props as ExProps<typeof ex>)} />;
    case 'mc':
      return <McEx {...(props as ExProps<typeof ex>)} />;
    case 'match':
      return <MatchEx {...(props as ExProps<typeof ex>)} />;
    case 'build':
      return <BuildEx {...(props as ExProps<typeof ex>)} />;
    case 'fill':
      return <FillEx {...(props as ExProps<typeof ex>)} />;
    case 'translate':
      return <TranslateEx {...(props as ExProps<typeof ex>)} />;
    case 'tone':
      return <ToneEx {...(props as ExProps<typeof ex>)} />;
    case 'type':
      return <TypeEx {...(props as ExProps<typeof ex>)} />;
    case 'recall':
      return <RecallEx {...(props as ExProps<typeof ex>)} />;
    case 'write':
      return <WriteEx {...(props as ExProps<typeof ex>)} />;
    case 'speak':
      return <SpeakEx {...(props as ExProps<typeof ex>)} />;
    case 'question':
      return <QuestionEx {...(props as ExProps<typeof ex>)} />;
    case 'measure':
      return <MeasureEx {...(props as ExProps<typeof ex>)} />;
    case 'tip':
      return <TipEx {...(props as ExProps<typeof ex>)} />;
    case 'newwords':
      return <NewWordsEx {...(props as ExProps<typeof ex>)} />;
    case 'baustein':
      return <BausteinEx {...(props as ExProps<typeof ex>)} />;
    case 'bquiz':
      return <BQuizEx {...(props as ExProps<typeof ex>)} />;
    case 'help':
      return <HelpEx {...(props as ExProps<typeof ex>)} />;
  }
}

// ---------- Erklärkarten ----------
/** Hörbeispiel für den neutralen Ton: im zweiten „ma“ von 妈妈 */
const NEUTRAL_EXAMPLE = '妈妈';
const MA: [number, string, string][] = [
  [1, '妈', 'Mama'],
  [2, '麻', 'Hanf'],
  [3, '马', 'Pferd'],
  [4, '骂', 'schimpfen'],
];

function SayBtn({ text, label, syl }: { text: string; label: ReactNode; syl?: string }) {
  return (
    <button className="tip-say" onClick={() => void (syl ? speakSyllable(syl, { fallbackText: text }) : speak(text))}>
      <Icon name="speaker" size={16} /> {label}
    </button>
  );
}

const TIPS: Record<TipId, { icon: string; title: string; body: () => ReactNode }> = {
  bausteine: {
    icon: '部',
    title: 'Zeichen bestehen aus Bausteinen',
    body: () => (
      <>
        <p>
          Die meisten Zeichen sind aus wenigen Grundteilen zusammengesetzt. <span className="hz">好</span> (gut) zum Beispiel ist <span className="hz">女</span> Frau +{' '}
          <span className="hz">子</span> Kind: „Eine Frau mit ihrem Kind, das ist gut.“
        </p>
        <p>Wer etwa 40 Bausteine kennt, kann neue Zeichen viel leichter zerlegen und behalten. Hier lernst du die ersten zehn.</p>
        <p className="small muted">
          Viele Bausteine sehen anders aus, wenn sie links im Zeichen stehen: Aus <span className="hz">水</span> Wasser wird <span className="hz">氵</span>. Manche Teile geben
          auch den Klang an: In <span className="hz">妈</span> mā steckt <span className="hz">马</span> mǎ.
        </p>
      </>
    ),
  },
  welcome: {
    icon: '你',
    title: 'Willkommen beim Chinesischlernen!',
    body: () => (
      <>
        <p>Drei Dinge musst du über Chinesisch wissen:</p>
        <ul className="plain">
          <li><strong>Schriftzeichen (Hànzì):</strong> Jedes Zeichen steht für eine Silbe mit Bedeutung, z. B. <span className="hz">好</span> = gut. Es gibt kein Alphabet.</li>
          <li><strong>Pinyin:</strong> Die Aussprache wird mit lateinischen Buchstaben geschrieben: <span className="hz">好</span> = <Pinyin p="hǎo" />.</li>
          <li><strong>Töne:</strong> Jede Silbe hat eine Tonhöhe. Ein anderer Ton ergibt ein anderes Wort.</li>
        </ul>
        <p className="small muted">Die gute Nachricht: Verben werden nicht konjugiert, es gibt keine Artikel und keine Fälle!</p>
      </>
    ),
  },
  intro: {
    icon: '新',
    title: 'Neue Wörter',
    body: () => (
      <p>
        Neue Wörter zeigen dir das Zeichen, darunter die Aussprache in <strong>Pinyin</strong> und die Bedeutung. Tippe auf <Icon name="speaker" size={14} />, um es zu hören, auf die Schildkröte für langsam. Unten siehst du, wie man das Zeichen schreibt. In Fragen steht das Pinyin dabei, bis ein Wort sitzt. Danach liest du das Zeichen selbst, und ein Tipp auf <strong>„Pinyin zeigen“</strong> hilft.
      </p>
    ),
  },
  pinyin: {
    icon: '拼',
    title: 'Pinyin – die Lautschrift',
    body: () => (
      <>
        <p>
          <strong>Pinyin</strong> schreibt die chinesische Aussprache mit lateinischen Buchstaben. Das Zeichen über dem Vokal zeigt den <strong>Ton</strong>:
        </p>
        <div className="tip-tones">
          {MA.map(([t, c, de]) => (
            <SayBtn key={t} text={c} syl={['', 'mā', 'má', 'mǎ', 'mà'][t]} label={<span><Pinyin p={['', 'mā', 'má', 'mǎ', 'mà'][t]} /> <span className="hz">{c}</span> <span className="tiny muted">{de}</span></span>} />
          ))}
        </div>
        <p>
          Gleiche Buchstaben, anderer Ton – ganz anderes Wort! In der App haben die Töne Farben: <span className="t1">1. Ton</span>, <span className="t2">2. Ton</span>, <span className="t3">3. Ton</span>, <span className="t4">4. Ton</span>, <span className="t5">neutral</span>.
        </p>
        <p className="small muted">In Aufgaben „Wie spricht man das aus?“ wählst du die Schreibweise mit dem richtigen Tonzeichen.</p>
      </>
    ),
  },
  tone: {
    icon: '调',
    title: 'Die vier Töne',
    body: () => (
      <>
        <p>Jede Silbe hat einen von vier Tönen (oder ist neutral). Hör sie dir an:</p>
        <div className="tip-tone-list">
          {MA.map(([t, c]) => (
            <button key={t} className={`tip-tone t${t}`} onClick={() => void speakSyllable(['', 'mā', 'má', 'mǎ', 'mà'][t], { fallbackText: c })}>
              <ToneGlyph t={t} />
              <span>
                <strong>{t}. Ton {['', 'ā', 'á', 'ǎ', 'à'][t]}</strong>
                <span className="tiny block">{['', 'hoch und gleichbleibend – wie ein langes Singen', 'steigend – wie eine erstaunte Frage: „Hä?“', 'tief, fällt und steigt wieder', 'kurz und stark fallend – wie ein Befehl: „Stopp!“'][t]}</span>
              </span>
              <Icon name="speaker" size={16} />
            </button>
          ))}
          <button className="tip-tone t5" onClick={() => void speak(NEUTRAL_EXAMPLE)}>
            <ToneGlyph t={5} />
            <span>
              <strong>Neutral: 妈妈 māma</strong>
              <span className="tiny block">kurz und leicht, ohne Betonung – hör auf das zweite „ma“</span>
            </span>
            <Icon name="speaker" size={16} />
          </button>
        </div>
        <p className="small">
          <strong>So geht die Aufgabe:</strong> Hör das Wort an und zeichne für jede Silbe den Tonverlauf ins Feld, oder tippe das passende Symbol an. Bei Unsicherheit: 🐢 spielt es langsam ab.
        </p>
      </>
    ),
  },
  listen: {
    icon: '听',
    title: 'Hörübungen',
    body: () => (
      <p>
        Hör genau hin und wähle aus, was du hörst. Mit 🐢 hörst du es langsam. Kannst du gerade nichts hören (z. B. unterwegs ohne Kopfhörer)? Tippe auf <strong>„Kann gerade nicht hören“</strong> – dann werden Hörübungen 15 Minuten lang übersprungen.
      </p>
    ),
  },
  match: {
    icon: '对',
    title: 'Paare finden',
    body: () => <p>Tippe links ein chinesisches Wort an und dann rechts die passende Bedeutung. Richtige Paare verschwinden.</p>,
  },
  build: {
    icon: '句',
    title: 'Sätze bauen',
    body: () => (
      <>
        <p>Tippe die Wörter in der richtigen Reihenfolge an. Ein angetipptes Wort kannst du durch erneutes Antippen zurücklegen. Es sind auch ein paar falsche Wörter dabei!</p>
        <p className="small">
          <strong>Grundregel der Satzstellung:</strong> Wer – Wann – Wo – Was tun – Was. <span className="hz">我 今天 在 家 吃 米饭。</span> = Ich esse heute zu Hause Reis.
        </p>
      </>
    ),
  },
  fill: {
    icon: '空',
    title: 'Lückentext',
    body: () => <p>Im Satz fehlt ein Wort. Die deutsche Übersetzung darunter hilft dir. Wähle das Wort, das in die Lücke passt.</p>,
  },
  write: {
    icon: '写',
    title: 'Schriftzeichen schreiben',
    body: () => (
      <>
        <p>Bei einem neuen Zeichen siehst du zuerst die Strichfolge als Animation und Bildreihe. Danach schreibst du es mit Vorlage nach, der nächste Strich leuchtet jeweils auf.</p>
        <p className="small">Zum Lesen reicht es, Zeichen wiederzuerkennen. Wer sie auch aus dem Kopf schreiben will, schaltet das unter Profil → Einstellungen ein. Dort lassen sich Schreibübungen auch ganz abschalten.</p>
        <p>Unter dem Schreibfeld steht, welche Strichfolge-Regel beim aktuellen Strich gilt. Alle Regeln mit Beispielen findest du unter Üben → Strichfolge-Regeln.</p>
        <p>„Strich zeigen“ lässt nur den Strich aufleuchten, der dran ist, „Alles zeigen“ spielt die ganze Folge ab und du machst danach an derselben Stelle weiter. Nach zwei Fehlern hilft die App von selbst.</p>
        <p className="small">
          <strong>Grundregeln der Strichfolge:</strong> oben vor unten · links vor rechts · waagerecht vor senkrecht · außen vor innen · „Kasten“ zuletzt schließen.
        </p>
      </>
    ),
  },
  speak: {
    icon: '说',
    title: 'Sprechen',
    body: () => <p>Hör dir den Satz an und sprich ihn nach. Nimm dich auf und vergleiche deine Aussprache mit dem Original. Geht gerade nicht? Tippe auf „Gerade nicht sprechen“.</p>,
  },
  type: {
    icon: '打',
    title: 'Pinyin tippen',
    body: () => (
      <p>
        Tippe die Buchstaben, zum Beispiel <strong>nihao</strong>. Darunter zeichnest du für jedes Zeichen den Ton, so wie die Stimme verläuft: <strong>waagerecht</strong> = ā, <strong>nach oben</strong> = á, <strong>runter und wieder hoch</strong> = ǎ, <strong>nach unten</strong> = à, <strong>kurzer Tipp</strong> = neutral. Für ü tippst du <strong>v</strong> (nv = nü).
      </p>
    ),
  },
  recall: {
    icon: '默',
    title: 'Aus dem Kopf schreiben',
    body: () => (
      <>
        <p>
          Du siehst die Bedeutung und schreibst das chinesische Wort selbst. Tippe es in Lautschrift ohne Töne, zum Beispiel <strong>nihao</strong>. Darunter erscheinen dann die passenden Zeichen, wie bei einer chinesischen Tastatur. Klingen mehrere Wörter gleich, tippst du das richtige an.
        </p>
        <p className="small muted">Für ü tippst du v (nv = nü). Hast du eine chinesische Tastatur, kannst du auch direkt Zeichen eingeben.</p>
      </>
    ),
  },
  measure: {
    icon: '个',
    title: 'Zählwörter',
    body: () => (
      <p>
        Zwischen Zahl und Nomen steht im Chinesischen immer ein <strong>Zählwort</strong>: <span className="hz">一本书</span> (ein Buch), <span className="hz">一只猫</span> (eine Katze). <span className="hz">个</span> passt sehr oft, aber viele Nomen haben ein eigenes Zählwort.
      </p>
    ),
  },
};

function TipEx({ ex, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'tip' }>>) {
  const tip = TIPS[ex.tip];
  useEffect(() => {
    markTipSeen(ex.tip);
    setReady(true);
    registerCheck(() => ({ correct: true, skipFeedback: true, ungraded: true }));
  }, [ex.tip, setReady, registerCheck]);
  return (
    <div className="ex">
      <div className="ex-kicker">Kurz erklärt</div>
      <div className="card tip-card">
        <Tile c={tip.icon} />
        <h2>{tip.title}</h2>
        {tip.body()}
      </div>
    </div>
  );
}

// ---------- Zeichen-Bausteine ----------
const bausteinByForm = (f: string) => BAUSTEIN_GROUPS.flat().find((b) => b.forms.includes(f))!;

function BausteinCard({ f }: { f: string }) {
  const b = bausteinByForm(f);
  return (
    <div className="card baustein-card">
      <div className="baustein-forms">
        {b.forms.map((x, i) => (
          <span key={x} className={`hz ${i ? 'baustein-variant' : 'baustein-main'}`} lang="zh-CN">
            {x}
          </span>
        ))}
      </div>
      <div className="baustein-name">{b.name}</div>
      <p className="small">{b.text}</p>
      {b.ex.length > 0 && (
        <div className="baustein-ex">
          {b.ex.slice(0, 5).map((c) => (
            <button key={c} className="baustein-ex-item" onClick={() => void speak(c)}>
              <span className="hz" lang="zh-CN">{c}</span>
              <span className="tiny muted">{shortGloss(CHARS[c]?.g || '').split(',')[0]}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function BausteinEx({ ex, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'baustein' }>>) {
  useEffect(() => {
    setReady(true);
    registerCheck(() => ({ correct: true, skipFeedback: true, ungraded: true }));
  }, [setReady, registerCheck]);
  return (
    <div className="ex">
      <div className="ex-kicker">Neuer Baustein</div>
      <BausteinCard f={ex.b} />
      {ex.first && <p className="small muted center">Tippe auf ein Beispielzeichen, um es zu hören.</p>}
    </div>
  );
}

function BQuizEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'bquiz' }>>) {
  const b = bausteinByForm(ex.b);
  const answer = ex.mode === 'meaning' ? b.name : ex.b;
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    setReady(sel !== null);
    registerCheck(
      sel === null
        ? null
        : () => ({
            correct: sel === answer,
            solution: (
              <span>
                <span className="hz">{b.forms.join(' ')}</span> = {b.name}
                {ex.char && (
                  <>
                    {' '}· steckt in <span className="hz">{ex.char}</span>
                  </>
                )}
              </span>
            ),
          }),
    );
  }, [sel, answer, b, ex.char, setReady, registerCheck]);
  return (
    <div className="ex">
      <h2 className="ex-title">{ex.mode === 'meaning' ? 'Was bedeutet dieser Baustein?' : 'Welcher Baustein steckt in diesem Zeichen?'}</h2>
      <div className="prompt-word">
        <div className="intro-hz hz" lang="zh-CN">
          {ex.mode === 'meaning' ? b.forms.join(' ') : ex.char}
        </div>
        {ex.char && <div className="muted">{shortGloss(CHARS[ex.char]?.g || '')}</div>}
      </div>
      <div className={`options ${ex.mode === 'find' ? 'options-grid' : 'options-text'}`}>
        {ex.options.map((o, i) => (
          <button
            key={o}
            disabled={locked}
            className={`option ${locked ? (o === answer ? 'correct' : o === sel ? 'wrong' : 'dim') : o === sel ? 'selected' : ''}`}
            onClick={() => {
              setSel(o);
              playSound('tap');
            }}
          >
            <span className="opt-num">{i + 1}</span>
            <span className="opt-label">
              {ex.mode === 'find' ? (
                <>
                  <span className="hz opt-hz" lang="zh-CN">{o}</span>
                  {locked && <span className="opt-py">{bausteinByForm(o).name}</span>}
                </>
              ) : (
                o
              )}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- Neue Wörter vor einem Satz ----------
function NewWordsEx({ ex, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'newwords' }>>) {
  useEffect(() => {
    markGlossSeen(ex.words.filter((t) => !WORDS[t]));
    setReady(true);
    registerCheck(() => ({ correct: true, skipFeedback: true, ungraded: true }));
  }, [ex.words, setReady, registerCheck]);
  return (
    <div className="ex">
      <div className="ex-kicker">Neu im nächsten Satz</div>
      <h2 className="ex-title">{ex.words.length > 1 ? 'Diese Wörter kommen gleich vor' : 'Dieses Wort kommt gleich vor'}</h2>
      <div className="newwords">
        {ex.words.map((t) => {
          const info = lookup(t);
          if (!info) return null;
          return (
            <button key={t} className="card newword" onClick={() => void speak(t)}>
              <span className="hz newword-hz" lang="zh-CN">{t}</span>
              <span className="newword-txt">
                <Pinyin p={info.p} />
                <span className="newword-g">{info.g.split(/;\s*/).slice(0, 3).join('; ')}</span>
              </span>
              <Icon name="speaker" size={18} />
            </button>
          );
        })}
      </div>
      <p className="small muted center">Tippe auf ein Wort, um es zu hören. Im Satz kannst du Wörter auch antippen.</p>
    </div>
  );
}

// ---------- Leseverständnis ----------
function QuestionEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'question' }>>) {
  const story = getStory(ex.story);
  const [sel, setSel] = useState<string | null>(null);
  const [open, setOpen] = useState(!!ex.expanded);
  useEffect(() => {
    setReady(sel !== null);
    registerCheck(sel === null ? null : () => ({ correct: sel === ex.answer, solution: <span>Richtig ist: {ex.answer}</span> }));
  }, [sel, ex, setReady, registerCheck]);
  return (
    <div className="ex">
      <h2 className="ex-title">Leseverständnis</h2>
      {story && (
        <div className="card story-box">
          <button className="row between story-toggle" onClick={() => setOpen(!open)}>
            <strong>
              {story.title}
            </strong>
            <span className="small muted">{open ? 'Text ausblenden' : 'Text anzeigen'}</span>
          </button>
          {open && (
            <div className="story-text">
              {story.sentences.map((s, i) => (
                <ChineseText key={i} tokens={s.tokens} pinyin={s.pinyin} size="sm" />
              ))}
            </div>
          )}
        </div>
      )}
      <div className="prompt-de">{ex.q}</div>
      <div className="options options-text">
        {ex.options.map((o, i) => (
          <button
            key={o}
            className={`option ${locked ? (o === ex.answer ? 'correct' : o === sel ? 'wrong' : 'dim') : o === sel ? 'selected' : ''}`}
            disabled={locked}
            onClick={() => {
              setSel(o);
              playSound('tap');
            }}
          >
            <span className="opt-num">{i + 1}</span>
            <span className="opt-label">{o}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- Zählwörter ----------
/** Aussprache als Zählwort (weicht teils von der Wort-Aussprache ab) */
const MEASURE_PY: Record<string, string> = { 只: 'zhī', 个: 'gè', 张: 'zhāng', 条: 'tiáo', 把: 'bǎ', 种: 'zhǒng', 场: 'chǎng', 间: 'jiān', 头: 'tóu', 节: 'jié', 段: 'duàn', 家: 'jiā', 门: 'mén', 台: 'tái', 位: 'wèi' };

/** Wofür ein Zählwort verwendet wird – damit man die Aufgabe durch Nachdenken lösen kann */
const MEASURE_USE: Record<string, string> = {
  个: 'allgemein, für vieles', 位: 'Personen (höflich)', 名: 'Personen (Beruf, Rang)', 只: 'Tiere; eins von einem Paar', 条: 'lange, schmale Dinge',
  次: 'Male (Häufigkeit)', 张: 'flache Dinge: Papier, Tisch, Bett', 场: 'Spiele, Filme, Regen', 种: 'Art, Sorte', 份: 'Portion, Exemplar, Job',
  家: 'Firmen, Geschäfte, Restaurants', 本: 'Bücher, Hefte', 把: 'Dinge mit Griff: Stuhl, Schirm', 门: 'Fächer, Kurse', 块: 'Stück; Geldstück',
  台: 'Geräte, Maschinen', 座: 'Berge, Gebäude, Brücken', 件: 'Kleidung (oben); Angelegenheiten', 套: 'Set; Wohnung', 双: 'Paar: Schuhe, Stäbchen',
  杯: 'ein Glas/Becher voll', 段: 'Abschnitt, Zeitspanne', 支: 'Stifte; Lieder; Teams', 篇: 'Texte, Artikel', 头: 'große Tiere: Rind, Schwein',
  瓶: 'eine Flasche voll', 辆: 'Fahrzeuge', 层: 'Stockwerk, Schicht', 棵: 'Bäume, Pflanzen', 群: 'Gruppe, Menge', 朵: 'Blüten, Wolken',
  节: 'Unterrichtsstunden', 封: 'Briefe', 页: 'Seiten', 口: 'Familienmitglieder', 碗: 'eine Schüssel voll', 首: 'Lieder, Gedichte', 间: 'Räume, Zimmer',
};

function MeasureEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'measure' }>>) {
  const settings = useSettings();
  const peek = usePeek(locked, [ex.word]);
  const w = WORDS[ex.word];
  const accepted = w.cl || [];
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    setReady(sel !== null);
    registerCheck(
      sel === null
        ? null
        : () => {
            const shown = accepted.find((c) => c !== '个') || accepted[0];
            const phrase = `一${sel && accepted.includes(sel) ? sel : shown}${w.h}`;
            return {
              correct: accepted.includes(sel),
              solution: (
                <span>
                  <span className="hz">{phrase}</span> – Zählwort{accepted.length > 1 ? 'e' : ''}: <span className="hz">{accepted.join('、')}</span>
                </span>
              ),
              speakText: phrase,
            };
          },
    );
  }, [sel, accepted, w, setReady, registerCheck]);
  return (
    <div className="ex">
      <h2 className="ex-title">Welches Zählwort passt?</h2>
      <div className="prompt-word">
        <span className="hz prompt-hz measure-phrase" lang="zh-CN">
          一<span className="measure-gap">{locked ? accepted.find((c) => c !== '个') || accepted[0] : sel || '＿'}</span>
          {w.h}
        </span>
        {(peek.on || (locked && settings.showPinyin)) && <Pinyin p={w.p} />}
        <div className="muted">„ein(e) {shortGloss(w.g)}“</div>
      </div>
      {peek.button}
      <div className="options options-grid">
        {ex.options.map((o, i) => (
          <button
            key={o}
            className={`option ${locked ? (accepted.includes(o) ? 'correct' : o === sel ? 'wrong' : 'dim') : o === sel ? 'selected' : ''}`}
            disabled={locked}
            onClick={() => {
              setSel(o);
              playSound('tap');
            }}
          >
            <span className="opt-num">{i + 1}</span>
            <span className="opt-label">
              <span className="hz opt-hz" lang="zh-CN">{o}</span>
              {(peek.on || locked) && <span className="opt-py">{MEASURE_PY[o] || lookup(o)?.p}</span>}
              {MEASURE_USE[o] && <span className="opt-use">{MEASURE_USE[o]}</span>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function WordSolution({ id }: { id: string }) {
  const w = WORDS[id];
  return (
    <span className="sol-word">
      <span className="hz">{w.h}</span> <Pinyin p={w.p} /> – {w.g}
    </span>
  );
}

function SentenceSolution({ s }: { s: Sentence }) {
  return (
    <div className="sol-sentence">
      <ChineseText tokens={s.tokens} pinyin={s.pinyin} showPinyin size="sm" />
      <div className="sol-de">{s.de}</div>
    </div>
  );
}

// ---------- Einführung eines neuen Wortes ----------
/** Erst raten: Bedeutung aus den Teilen erschließen, direkt danach kommt die Auflösung */
function GuessEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'guess' }>>) {
  const w = WORDS[ex.word];
  const chars = [...w.h];
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    setReady(sel !== null);
    registerCheck(
      sel === null
        ? null
        : () => ({
            correct: true,
            ungraded: true,
            title: sel === ex.word ? 'Gut kombiniert!' : 'Knapp daneben, zählt nicht als Fehler',
            solution: (
              <span>
                <span className="hz">{w.h}</span> <Pinyin p={w.p} /> = {shortGloss(w.g)}
              </span>
            ),
            note: (chars.length === 1 && CHARS[w.h]?.m) || undefined,
          }),
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel, ex.word, setReady, registerCheck]);
  const parts = chars.length === 1 ? CHARS[w.h].z!.map((c) => ({ c, g: TEILE[c].g })) : chars.map((c) => ({ c, g: shortGloss(CHARS[c].g) }));
  return (
    <div className="ex">
      <div className="ex-kicker">Erst raten</div>
      <h2 className="ex-title">Was könnte das heißen?</h2>
      <div className="prompt-word">
        <div className="intro-hz hz" lang="zh-CN">
          {w.h}
        </div>
      </div>
      <div className="guess-parts">
        {parts.map((p, i) => (
          <span key={i} className="parts-item">
            {i > 0 && <span className="parts-op">+</span>}
            <span className="part-chip">
              <span className="hz part-hz" lang="zh-CN">{p.c}</span>
              <span className="part-name">{p.g}</span>
            </span>
          </span>
        ))}
      </div>
      <div className="options options-text">
        {ex.options.map((o, i) => (
          <button
            key={o}
            disabled={locked}
            className={`option ${locked ? (o === ex.word ? 'correct' : 'dim') : o === sel ? 'selected' : ''}`}
            onClick={() => {
              setSel(o);
              playSound('tap');
            }}
          >
            <span className="opt-num">{i + 1}</span>
            <span className="opt-label">{shortGloss(WORDS[o].g)}</span>
          </button>
        ))}
      </div>
      {!locked && <p className="small muted center">Du musst es nicht wissen. Schon der Versuch hilft beim Merken.</p>}
    </div>
  );
}

function IntroEx({ ex, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'intro' }>>) {
  const w = WORDS[ex.word];
  const settings = useSettings();
  const writer = useRef<StrokeWriterHandle>(null);
  const [charIdx, setCharIdx] = useState(0);
  const chars = [...w.h];
  const example = EXAMPLES[w.id]?.[0];
  // Bausteine nur für Zeichen zeigen, die man hier zum ersten Mal sieht; die anderen auf Wunsch
  const [newChars] = useState(() => {
    const seen = getState().seenChars || {};
    return [...new Set(chars)].filter((c) => hasParts(c) && !seen[c]);
  });
  const [showParts, setShowParts] = useState(false);
  const [sayIt, setSayIt] = useState(() => !ex.quiet && settings.sayAloud && Date.now() > (getState().speakPausedUntil || 0));
  useEffect(() => {
    setReady(true);
    registerCheck(() => ({ correct: true, skipFeedback: true }));
  }, [setReady, registerCheck]);
  useEffect(() => {
    if (settings.charHints) markCharsSeen(newChars);
  }, [newChars, settings.charHints]);
  return (
    <div className="ex intro">
      <div className="ex-kicker">Neues Wort</div>
      <div className="intro-card card">
        <div className="intro-top">
          <div className="intro-hz hz" lang="zh-CN">
            {w.h}
          </div>
          <div className="intro-audio">
            <AudioButton text={w.h} size="lg" autoplay={settings.autoplay} />
            <AudioButton text={w.h} size="md" slow />
          </div>
        </div>
        <Pinyin p={w.p} className="intro-py" />
        <div className="intro-gloss">{w.g}</div>
        {sayIt && (
          <div className="say-aloud">
            <span>Hör zu und sag es <strong>einmal laut</strong> nach.</span>
            <button
              className="link-btn small"
              onClick={() => {
                pauseSpeaking(15);
                setSayIt(false);
              }}
            >
              Geht gerade nicht
            </button>
          </div>
        )}
        {w.t !== w.h && <div className="small muted">Traditionell: <span className="hz">{w.t}</span></div>}
        <CharBreakdown word={w} />
        {settings.charHints &&
          (newChars.length > 0 || showParts ? (
            <CharParts chars={showParts ? chars : newChars} title={newChars.length ? 'Neues Zeichen: Bausteine & Merkhilfe' : 'Bausteine & Merkhilfe'} />
          ) : (
            chars.some(hasParts) && (
              <button className="link-btn small" onClick={() => setShowParts(true)}>
                Bausteine zeigen
              </button>
            )
          ))}
        <div className="intro-strokes">
          <StrokeWriter ref={writer} char={chars[charIdx]} size={120} mode="animate" />
          <div className="intro-stroke-ctrl">
            <button className="btn btn-sm" onClick={() => writer.current?.animate()}>
              <Icon name="play" size={14} /> Strichfolge
            </button>
            {chars.length > 1 && (
              <div className="seg">
                {chars.map((c, i) => (
                  <button key={i} className={i === charIdx ? 'on' : ''} onClick={() => setCharIdx(i)}>
                    {c}
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
        {example && (
          <div className="intro-example">
            <div className="row">
              <ChineseText tokens={example.tokens} pinyin={example.pinyin} size="sm" highlight={[w.id]} />
              <AudioButton text={sentenceText(example)} size="sm" />
            </div>
            <div className="small muted">{example.de}</div>
          </div>
        )}
      </div>
    </div>
  );
}

// ---------- Gestufte Hilfe für hartnäckige Wörter ----------
const HELP_KICKER = ['', '', 'Zum 2. Mal vergessen: kleine Hilfe', 'Zum 3. Mal vergessen: genau hinsehen', 'Dieses Wort ist hartnäckig'];

function HelpEx({ ex, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'help' }>>) {
  const w = WORDS[ex.word];
  const settings = useSettings();
  const chars = [...w.h];
  const example = EXAMPLES[w.id]?.[0];
  const other = ex.level >= 3 ? confusedWith(w.id) : null;
  const [note, setNote] = useState(() => getState().notes?.[w.id] || '');
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    setReady(true);
    registerCheck(() => ({ correct: true, skipFeedback: true }));
  }, [setReady, registerCheck]);
  const saveNote = (v: string) => {
    setNote(v);
    setState((s) => {
      const notes = { ...s.notes };
      if (v.trim()) notes[w.id] = v;
      else delete notes[w.id];
      return { ...s, notes };
    });
  };
  const savedNote = getState().notes?.[w.id];
  return (
    <div className="ex help-ex">
      <div className="ex-kicker">{HELP_KICKER[ex.level] || HELP_KICKER[4]}</div>
      <div className="intro-card card">
        <div className="intro-top">
          <div className="intro-hz hz" lang="zh-CN">
            {w.h}
          </div>
          <div className="intro-audio">
            <AudioButton text={w.h} size="lg" autoplay={settings.autoplay} />
          </div>
        </div>
        <Pinyin p={w.p} className="intro-py" />
        <div className="intro-gloss">{w.g}</div>
        {ex.level < 4 && savedNote && (
          <div className="help-note">
            <span className="tiny muted">Deine Eselsbrücke</span>
            <div>{savedNote}</div>
          </div>
        )}
        <CharBreakdown word={w} />
        {chars.some(hasParts) && <CharParts chars={chars} title="Bausteine & Merkhilfe" />}
        {example && (
          <div className="intro-example">
            <div className="row">
              <ChineseText tokens={example.tokens} pinyin={example.pinyin} size="sm" highlight={[w.id]} />
              <AudioButton text={sentenceText(example)} size="sm" />
            </div>
            <div className="small muted">{example.de}</div>
          </div>
        )}
      </div>
      {other && <ConfusionCard a={w.id} b={other} />}
      {ex.level >= 4 && (
        <div className="card help-own">
          <label className="small">
            <strong>Bau dir eine eigene Eselsbrücke.</strong> Ein Bild, eine Geschichte oder ein Klang, der dich an „{shortGloss(w.g)}“ erinnert. Selbst
            ausgedachte Merkhilfen halten besonders gut.
          </label>
          <textarea
            className="input help-input"
            rows={2}
            value={note}
            placeholder={`z. B. „${chars[0]} sieht aus wie …“`}
            onChange={(e) => saveNote(e.target.value)}
          />
          <button
            className="link-btn small"
            disabled={paused}
            onClick={() => {
              pauseWord(w.id, 14);
              setPaused(true);
            }}
          >
            {paused ? 'Pausiert: kommt in 2 Wochen wieder' : 'Wort 2 Wochen pausieren'}
          </button>
        </div>
      )}
    </div>
  );
}

/** Zwei leicht verwechselte Wörter nebeneinander, Unterschiede markiert */
function ConfusionCard({ a, b }: { a: string; b: string }) {
  const wa = WORDS[a];
  const wb = WORDS[b];
  const ca = [...wa.h];
  const cb = [...wb.h];
  const col = (w: typeof wa, mine: string[], theirs: string[]) => (
    <div className="conf-col">
      <div className="hz conf-hz" lang="zh-CN">
        {mine.map((c, i) => (
          <span key={i} className={theirs.includes(c) ? '' : 'conf-diff'}>
            {c}
          </span>
        ))}
      </div>
      <Pinyin p={w.p} />
      <div className="small">{shortGloss(w.g)}</div>
      <AudioButton text={w.h} size="sm" />
    </div>
  );
  return (
    <div className="card conf-card">
      <div className="small muted">Nicht verwechseln: Damit hast du es am häufigsten vertauscht</div>
      <div className="conf-row">
        {col(wa, ca, cb)}
        <div className="conf-vs">≠</div>
        {col(wb, cb, ca)}
      </div>
    </div>
  );
}

/**
 * Pinyin in Fragen: Solange eines der Wörter noch nicht sitzt, steht es von Anfang an da.
 * Danach ist es verdeckt, damit man das Zeichen liest; ein Tipp deckt es auf.
 * Gilt immer für die ganze Aufgabe, damit einzelne Antworten mit Pinyin nichts verraten.
 */
function usePeek(locked: boolean, words: string[]) {
  const settings = useSettings();
  // nur beim Anzeigen entscheiden: Die Antwort selbst ändert den Stand des Wortes
  const [auto] = useState(() => settings.showPinyin && needsPinyin(words));
  const [tapped, setTapped] = useState(false);
  const button =
    auto || tapped || locked ? null : (
      <button type="button" className="link-btn small peek-btn" onClick={() => setTapped(true)}>
        Pinyin zeigen
      </button>
    );
  return { on: auto || tapped, auto, hint: tapped, button };
}

// ---------- Multiple Choice ----------
function McEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'mc' }>>) {
  const settings = useSettings();
  const peek = usePeek(locked, [ex.word]);
  const w = WORDS[ex.word];
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    setReady(sel !== null);
    registerCheck(
      sel === null
        ? null
        : () => ({
            correct: sel === ex.answer,
            hint: peek.hint,
            open: peek.auto && ex.mode !== 'pinyin',
            picked: sel !== ex.answer && ex.mode !== 'pinyin' ? sel : undefined,
            solution: <WordSolution id={ex.word} />,
            speakText: ex.mode !== 'listen' ? w.h : undefined,
          }),
    );
  }, [sel, ex, w, peek.hint, peek.auto, setReady, registerCheck]);

  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (locked) return;
      const n = Number(e.key);
      if (n >= 1 && n <= ex.options.length) setSel(ex.options[n - 1]);
    };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [ex, locked]);

  let prompt: ReactNode;
  let title: string;
  if (ex.mode === 'meaning' && ex.sentence) {
    const s = ex.sentence;
    title = 'Was bedeutet das markierte Wort?';
    prompt = (
      <div className="prompt-sentence">
        <ChineseText tokens={s.tokens} pinyin={s.pinyin} size="lg" highlight={[w.id]} showPinyin={peek.on || (locked && settings.showPinyin)} interactive={locked} />
        {locked && <div className="prompt-de small">„{s.de}“</div>}
      </div>
    );
  } else if (ex.mode === 'meaning') {
    title = 'Was bedeutet das?';
    // Wenn das Wort sitzt, würden Ton und Pinyin die Antwort verraten: beides erst auf Antippen oder nach der Antwort
    prompt = (
      <div className="prompt-word">
        <span className="hz prompt-hz" lang="zh-CN">{w.h}</span>
        {(peek.on || locked) && <Pinyin p={w.p} />}
        {(peek.on || locked) && <AudioButton text={w.h} autoplay={peek.auto && !locked && settings.autoplay} />}
      </div>
    );
  } else if (ex.mode === 'hanzi') {
    title = 'Wähle das richtige Wort';
    prompt = <div className="prompt-de">„{w.g}“</div>;
  } else if (ex.mode === 'listen') {
    title = 'Was hörst du?';
    prompt = (
      <div className="prompt-listen">
        <AudioButton text={w.h} size="xl" autoplay />
        <AudioButton text={w.h} size="md" slow />
      </div>
    );
  } else {
    title = 'Wie spricht man das aus?';
    prompt = (
      <div className="prompt-word">
        <span className="hz prompt-hz" lang="zh-CN">{w.h}</span>
        {locked && <Pinyin p={w.p} />}
        <div className="muted">{shortGloss(w.g)}</div>
        <div className="row center">
          {w.s.length === 1 && hasSyllable(w.s[0]) ? (
            <>
              <SylButton syl={w.s[0]} text={w.h} size="lg" autoplay={settings.autoplay} />
              <SylButton syl={w.s[0]} text={w.h} slow />
            </>
          ) : (
            <>
              <AudioButton text={w.h} size="lg" autoplay={settings.autoplay} />
              <AudioButton text={w.h} slow />
            </>
          )}
        </div>
        {!locked && <div className="small muted hint-line">Hör genau hin: Welcher Ton passt? Die Linien unter den Antworten zeigen den Tonverlauf.</div>}
      </div>
    );
  }

  return (
    <div className="ex">
      <h2 className="ex-title">{title}</h2>
      {prompt}
      {ex.mode !== 'pinyin' && peek.button}
      <div className={`options ${ex.mode === 'meaning' ? 'options-text' : 'options-grid'}`}>
        {ex.options.map((o, i) => {
          const isAns = o === ex.answer;
          const cls = locked ? (isAns ? 'correct' : o === sel ? 'wrong' : 'dim') : o === sel ? 'selected' : '';
          let label: ReactNode;
          if (ex.mode === 'meaning') label = WORDS[o].g;
          else if (ex.mode === 'pinyin')
            label = (
              <>
                <Pinyin p={o} colored={locked} />
                <span className="opt-tones" aria-hidden>
                  {o.split(/\s+/).flatMap(splitSyllables).map((syl, j) => (
                    <ToneGlyph key={j} t={toneOf(syl)} />
                  ))}
                </span>
              </>
            );
          else
            label = (
              <>
                <span className="hz opt-hz" lang="zh-CN">{WORDS[o].h}</span>
                {(peek.on || locked) && <span className="opt-py">{WORDS[o].p}</span>}
                {locked && <span className="opt-py">{shortGloss(WORDS[o].g)}</span>}
              </>
            );
          return (
            <button
              key={o + i}
              className={`option ${cls}`}
              disabled={locked}
              onClick={() => {
                setSel(o);
                playSound('tap');
                if (ex.mode === 'hanzi' && settings.autoplay) void speak(WORDS[o].h);
              }}
            >
              <span className="opt-num">{i + 1}</span>
              <span className="opt-label">{label}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

// ---------- Paare zuordnen ----------
function MatchEx({ ex, finish }: ExProps<Extract<Exercise, { kind: 'match' }>>) {
  const settings = useSettings();
  const peek = usePeek(false, ex.words);
  const left = useMemo(() => shuffle(ex.words), [ex.words]);
  const right = useMemo(() => shuffle(ex.words), [ex.words]);
  const [selL, setSelL] = useState<string | null>(null);
  const [selR, setSelR] = useState<string | null>(null);
  const [matched, setMatched] = useState<string[]>([]);
  const [wrong, setWrong] = useState<string | null>(null);
  const mistakes = useRef(0);
  /** Wörter, deren Bedeutung falsch zugeordnet wurde */
  const missed = useRef(new Set<string>());

  useEffect(() => {
    if (selL && selR) {
      if (selL === selR) {
        playSound('match');
        const m = [...matched, selL];
        setMatched(m);
        setSelL(null);
        setSelR(null);
        if (m.length === ex.words.length) {
          setTimeout(
            () =>
              finish({
                correct: mistakes.current <= 1,
                note: mistakes.current ? `${mistakes.current} Fehler beim Zuordnen` : undefined,
                wrongWords: mistakes.current <= 1 ? [] : [...missed.current],
              }),
            350,
          );
        }
      } else {
        mistakes.current++;
        missed.current.add(selL);
        playSound('wrong');
        setWrong(selL + '|' + selR);
        setTimeout(() => {
          setWrong(null);
          setSelL(null);
          setSelR(null);
        }, 500);
      }
    }
  }, [selL, selR, matched, ex.words.length, finish]);

  return (
    <div className="ex">
      <h2 className="ex-title">Finde die Paare</h2>
      {peek.button}
      <div className="match">
        <div className="match-col">
          {left.map((w) => (
            <button
              key={w}
              className={`match-item ${matched.includes(w) ? 'done' : ''} ${selL === w ? 'selected' : ''} ${wrong?.startsWith(w + '|') ? 'shake' : ''}`}
              disabled={matched.includes(w)}
              onClick={() => {
                setSelL(w);
                if (settings.autoplay) void speak(WORDS[w].h);
              }}
            >
              <span className="hz" lang="zh-CN">{WORDS[w].h}</span>
              {(peek.on || (matched.includes(w) && settings.showPinyin)) && <span className="opt-py">{WORDS[w].p}</span>}
            </button>
          ))}
        </div>
        <div className="match-col">
          {right.map((w) => (
            <button
              key={w}
              className={`match-item de ${matched.includes(w) ? 'done' : ''} ${selR === w ? 'selected' : ''} ${wrong?.endsWith('|' + w) ? 'shake' : ''}`}
              disabled={matched.includes(w)}
              onClick={() => setSelR(w)}
            >
              {shortGloss(WORDS[w].g)}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

// ---------- Satz bauen ----------
function tokenPinyin(s: Sentence, t: string) {
  const i = s.tokens.indexOf(t);
  if (i >= 0) return s.pinyin[i];
  return lookup(t)?.p || '';
}

function BuildEx({ ex, locked, setReady, registerCheck, test }: ExProps<Extract<Exercise, { kind: 'build' }>>) {
  const settings = useSettings();
  const bank = useMemo(() => ex.bank.map((t, i) => ({ t, i })), [ex.bank]);
  const [chosen, setChosen] = useState<number[]>([]);
  const s = ex.sentence;
  const isZh = ex.mode !== 'de';
  const peek = usePeek(locked, s.tokens);
  const py = peek.on || (locked && settings.showPinyin);
  // Erinnerung an die Satzbau-Regel: von selbst, bis sie ein paar Mal geklappt hat, danach auf Antippen
  const hits = useMemo(() => (isZh && !test ? orderHits(s) : []), [isZh, test, s]);
  const rule = hits.length && ex.mode === 'zh' ? orderRule(hits[0].rule) : null;
  const [showRule, setShowRule] = useState(() => !!rule && (getState().orderOk?.[rule.id] || 0) < ORDER_LEARNED);
  const norm = (x: string) => x.toLowerCase().replace(/[.,!?;:„“"'…]/g, '');

  useEffect(() => {
    setReady(chosen.length > 0);
    registerCheck(
      chosen.length === 0
        ? null
        : () => {
            const given = chosen.map((i) => bank[i].t);
            const exact = isZh ? given.join('') === ex.answer.join('') : norm(given.join(' ')) === norm(ex.answer.join(' '));
            // „今天我…“ statt „我今天…“ ist genauso richtig
            const swapped = isZh && !exact && ex.mode !== 'listen' && given.join('') === swappedTime(s)?.join('');
            const correct = exact || swapped;
            const slip = isZh && !correct ? orderMistake(s, given) : null;
            if (hits.length && (correct || slip)) noteOrderRule(slip?.rule || hits[0].rule, correct);
            const note = swapped ? 'Beides geht: Die Zeit darf vor oder nach dem „Wer“ stehen.' : slip ? `${orderRule(slip.rule).title}. Hier: ${slip.here}.` : undefined;
            return { correct, note, solution: <SentenceSolution s={s} />, speakText: ex.mode === 'de' ? undefined : sentenceText(s) };
          },
    );
  }, [chosen, bank, ex, s, isZh, hits, setReady, registerCheck]);

  const tap = (i: number) => {
    if (locked) return;
    playSound('tap');
    if (chosen.includes(i)) setChosen(chosen.filter((c) => c !== i));
    else {
      setChosen([...chosen, i]);
      if (isZh && settings.autoplay && ex.mode !== 'listen') void speak(bank[i].t);
    }
  };

  const chip = (i: number) => {
    const t = bank[i].t;
    return (
      <span className="chip-inner">
        <span className={isZh ? 'hz' : ''} lang={isZh ? 'zh-CN' : 'de'}>
          {t}
        </span>
        {isZh && py && <span className="chip-py">{tokenPinyin(s, t)}</span>}
      </span>
    );
  };

  return (
    <div className="ex">
      <h2 className="ex-title">{ex.mode === 'zh' ? 'Übersetze ins Chinesische' : ex.mode === 'de' ? 'Übersetze ins Deutsche' : 'Schreibe, was du hörst'}</h2>
      {ex.mode === 'zh' && <div className="prompt-de">„{s.de}“</div>}
      {ex.mode === 'de' && (
        <div className="prompt-sentence">
          <AudioButton text={sentenceText(s)} autoplay={settings.autoplay} />
          <ChineseText tokens={s.tokens} pinyin={s.pinyin} size="md" showPinyin={py} />
        </div>
      )}
      {rule &&
        !locked &&
        (showRule ? (
          <div className="order-hint">
            <span className="tiny muted">{rule.title}</span>
            <strong>{rule.pattern}</strong>
          </div>
        ) : (
          <button type="button" className="link-btn small peek-btn" onClick={() => setShowRule(true)}>
            Satzbau-Tipp
          </button>
        ))}
      {peek.button}
      {ex.mode === 'listen' && (
        <div className="prompt-listen">
          <AudioButton text={sentenceText(s)} size="xl" autoplay />
          <AudioButton text={sentenceText(s)} size="md" slow />
        </div>
      )}
      <div className="build-answer">
        {chosen.map((i) => (
          <button key={i} className="chip chip-btn placed" onClick={() => tap(i)} disabled={locked}>
            {chip(i)}
          </button>
        ))}
        {!chosen.length && <span className="build-placeholder">Tippe die Wörter in der richtigen Reihenfolge an</span>}
      </div>
      <div className="build-bank">
        {bank.map(({ i }) => (
          <button key={i} className={`chip chip-btn ${chosen.includes(i) ? 'used' : ''}`} onClick={() => tap(i)} disabled={locked || chosen.includes(i)}>
            {chip(i)}
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- Lückentext ----------
function FillEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'fill' }>>) {
  const settings = useSettings();
  const peek = usePeek(locked, ex.sentence.tokens);
  const s = ex.sentence;
  const answer = s.tokens[ex.gap];
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    setReady(sel !== null);
    registerCheck(sel === null ? null : () => ({ correct: sel === answer, hint: peek.hint, open: peek.auto, solution: <SentenceSolution s={s} />, speakText: sentenceText(s) }));
  }, [sel, answer, s, peek.hint, peek.auto, setReady, registerCheck]);
  return (
    <div className="ex">
      <h2 className="ex-title">Fülle die Lücke</h2>
      <div className="prompt-sentence">
        <ChineseText tokens={s.tokens} pinyin={s.pinyin} hideIndex={locked ? undefined : ex.gap} size="lg" showPinyin={peek.on || (locked && settings.showPinyin)} highlight={locked ? [answer] : undefined} />
      </div>
      <div className="prompt-de small">„{s.de}“</div>
      {peek.button}
      <div className="options options-grid">
        {ex.options.map((o, i) => (
          <button
            key={o}
            className={`option ${locked ? (o === answer ? 'correct' : o === sel ? 'wrong' : 'dim') : o === sel ? 'selected' : ''}`}
            disabled={locked}
            onClick={() => {
              setSel(o);
              playSound('tap');
            }}
          >
            <span className="opt-num">{i + 1}</span>
            <span className="opt-label">
              <span className="hz opt-hz" lang="zh-CN">{o}</span>
              {(peek.on || locked) && <span className="opt-py">{WORDS[o]?.p}</span>}
              {locked && <span className="opt-py">{WORDS[o] && shortGloss(WORDS[o].g)}</span>}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- Übersetzung wählen ----------
function TranslateEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'translate' }>>) {
  const settings = useSettings();
  const peek = usePeek(locked, ex.sentence.tokens);
  const s = ex.sentence;
  const [sel, setSel] = useState<string | null>(null);
  useEffect(() => {
    setReady(sel !== null);
    registerCheck(sel === null ? null : () => ({ correct: sel === ex.answer, solution: <SentenceSolution s={s} /> }));
  }, [sel, ex, s, setReady, registerCheck]);
  return (
    <div className="ex">
      <h2 className="ex-title">{ex.hideText ? 'Was hörst du?' : 'Was bedeutet der Satz?'}</h2>
      {ex.hideText && !locked ? (
        <div className="prompt-listen">
          <AudioButton text={sentenceText(s)} size="xl" autoplay />
          <AudioButton text={sentenceText(s)} size="md" slow />
        </div>
      ) : (
        <div className="prompt-sentence">
          <AudioButton text={sentenceText(s)} autoplay={settings.autoplay && !ex.hideText} />
          <ChineseText tokens={s.tokens} pinyin={s.pinyin} size="lg" showPinyin={peek.on || (locked && settings.showPinyin)} />
        </div>
      )}
      {!ex.hideText && peek.button}
      <div className="options options-text">
        {ex.options.map((o, i) => (
          <button
            key={o}
            className={`option ${locked ? (o === ex.answer ? 'correct' : o === sel ? 'wrong' : 'dim') : o === sel ? 'selected' : ''}`}
            disabled={locked}
            onClick={() => {
              setSel(o);
              playSound('tap');
            }}
          >
            <span className="opt-num">{i + 1}</span>
            <span className="opt-label">{o}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

// ---------- Töne erkennen ----------
/** Abspielknopf für eine Silbe im Lehrbuch-Ton */
function SylButton({ syl, text, size = 'md', slow = false, autoplay = false }: { syl: string; text: string; size?: 'md' | 'lg'; slow?: boolean; autoplay?: boolean }) {
  const [active, setActive] = useState(false);
  useEffect(() => onSpeaking((on, t) => setActive(on && t === text)), [text]);
  useEffect(() => {
    if (!autoplay) return;
    const t = setTimeout(() => void speakSyllable(syl, { slow, fallbackText: text }), 250);
    return () => clearTimeout(t);
  }, [autoplay, syl, text, slow]);
  return (
    <button
      type="button"
      className={`audio-btn audio-${size} ${active ? 'playing' : ''} ${slow ? 'slow' : ''}`}
      onClick={() => void speakSyllable(syl, { slow, fallbackText: text })}
      aria-label={slow ? 'Langsam anhören' : 'Anhören'}
    >
      <Icon name={slow ? 'turtle' : 'speaker'} size={size === 'lg' ? 28 : 22} />
    </button>
  );
}

function ToneEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'tone' }>>) {
  const settings = useSettings();
  const w = WORDS[ex.word];
  const chars = [...w.h];
  const target = w.s.map(toneOf);
  const single = w.s.length === 1 && hasSyllable(w.s[0]);
  // 3. Ton vor 3. Ton wird wie 2. Ton gesprochen
  const sandhi = target.some((t, i) => t === 3 && target[i + 1] === 3);
  const [tones, setTones] = useState<(number | null)[]>(() => w.s.map(() => null));
  const [active, setActive] = useState(0);
  const choose = (i: number, t: number) => {
    const next = tones.map((x, j) => (j === i ? t : x));
    setTones(next);
    const open = next.indexOf(null);
    setActive(open >= 0 ? open : i);
    // Zum Vergleichen: die Silbe in diesem Ton vorspielen
    if (t <= 4 && hasSyllable(w.s[i], t)) void speakSyllable(w.s[i], { tone: t, fallbackText: `${chars[i]}~${t}` });
    else playSound('tap');
  };
  useEffect(() => {
    const complete = tones.every((t) => t !== null);
    setReady(complete);
    registerCheck(
      !complete
        ? null
        : () => {
            const correct = tones.every((t, i) => t === target[i] || (target[i] === 5 && t === 5));
            return {
              correct,
              solution: <WordSolution id={w.id} />,
              speakText: single ? undefined : w.h,
              note: sandhi ? 'Zwei 3. Töne hintereinander: Der erste wird wie ein 2. Ton gesprochen, geschrieben bleibt er aber 3. Ton.' : undefined,
            };
          },
    );
  }, [tones, target, w, setReady, registerCheck, single, sandhi]);
  useEffect(() => {
    if (locked && single && settings.autoplay) void speakSyllable(w.s[0], { fallbackText: w.h });
  }, [locked, single, w, settings.autoplay]);
  return (
    <div className="ex">
      <h2 className="ex-title">Welche Töne hörst du?</h2>
      <div className="prompt-word">
        <span className="hz prompt-hz" lang="zh-CN">{w.h}</span>
        <div className="muted">{shortGloss(w.g)}</div>
        <div className="row center">
          {single ? (
            <>
              <SylButton syl={w.s[0]} text={w.h} size="lg" autoplay />
              <SylButton syl={w.s[0]} text={w.h} slow />
            </>
          ) : (
            <>
              <AudioButton text={w.h} size="lg" autoplay />
              <AudioButton text={w.h} slow />
            </>
          )}
        </div>
      </div>
      <div className="tone-rows">
        {w.s.map((syl, i) => (
          <div key={i} className={`tone-row ${!locked && w.s.length > 1 && i === active ? 'active' : ''}`}>
            <div className="tone-syl" onClick={() => !locked && setActive(i)}>
              <span className="hz">{chars[i]}</span>
              <span className="tone-base">{tones[i] ? applyTone(syl, tones[i]!) : stripTones(syl)}</span>
              {!single && locked && target[i] >= 1 && target[i] <= 4 && hasSyllable(syl) && (
                <button className="tone-syl-play" onClick={() => void speakSyllable(syl, { fallbackText: `${chars[i]}#${i}` })} aria-label="Silbe anhören">
                  <Icon name="speaker" size={14} />
                </button>
              )}
            </div>
            <div className="tone-btns">
              {[1, 2, 3, 4, 5].map((t) => (
                <button
                  key={t}
                  className={`tone-btn ${tones[i] === t ? 'on' : ''} ${locked && target[i] === t ? 'correct' : ''} ${locked && tones[i] === t && target[i] !== t ? 'wrong' : ''}`}
                  style={{ ['--tc' as string]: TONE_COLORS[t] }}
                  disabled={locked}
                  onClick={() => choose(i, t)}
                  aria-label={`Ton ${t}`}
                >
                  <ToneGlyph t={t} />
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
      {!locked && (
        <>
          <TonePad label={w.s.length > 1 ? `Ton für ${chars[active]} zeichnen` : 'Tonverlauf zeichnen'} onTone={(t) => choose(active, t)} />
          <p className="small muted center hint-line">Zeichne, wie die Stimme verläuft, oder tippe ein Symbol an. Danach hörst du die Silbe in diesem Ton und kannst vergleichen.</p>
        </>
      )}
    </div>
  );
}

export function ToneGlyph({ t }: { t: number }) {
  const paths: Record<number, string> = { 1: 'M4 6h16', 2: 'M4 18 20 6', 3: 'M4 8l8 10 8-12', 4: 'M4 6l16 12', 5: '' };
  return (
    <svg width="26" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
      {t === 5 ? <circle cx="12" cy="12" r="3" fill="currentColor" /> : <path d={paths[t]} />}
    </svg>
  );
}

// ---------- Pinyin tippen ----------
function TypeEx({ ex, locked, setReady, registerCheck }: ExProps<Extract<Exercise, { kind: 'type' }>>) {
  const settings = useSettings();
  const w = WORDS[ex.word];
  const [val, setVal] = useState('');
  const input = useRef<HTMLInputElement>(null);
  // Silben und Zeichen passen nicht immer 1:1 (哪儿 = nǎr)
  const chars = [...w.h].length === w.s.length ? [...w.h] : w.s.length === 1 ? [w.h] : w.s.map((_, i) => `${i + 1}. Silbe`);
  const [tones, setTones] = useState<(number | null)[]>(() => w.s.map(() => null));
  const [active, setActive] = useState(0);
  const typedTones = hasTypedTones(val);
  const choose = (t: number) => {
    const next = tones.map((x, j) => (j === active ? t : x));
    setTones(next);
    setActive(Math.min(active + 1, w.s.length - 1));
    playSound('tap');
  };
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    setReady(val.trim().length > 0);
    registerCheck(
      !val.trim()
        ? null
        : () => {
            const r = checkTyped(val, tones, w.s);
            const strict = settings.toneInput === 'marks';
            if (r === 'exact') return { correct: true, solution: <WordSolution id={w.id} />, speakText: w.h };
            if (r === 'tones')
              return {
                correct: !strict,
                solution: <WordSolution id={w.id} />,
                note: strict ? 'Die Silben stimmen, aber die Töne nicht.' : 'Silben richtig – achte noch auf die Töne.',
                speakText: w.h,
              };
            return { correct: false, solution: <WordSolution id={w.id} />, speakText: w.h };
          },
    );
  }, [val, tones, w, settings.toneInput, setReady, registerCheck]);
  return (
    <div className="ex">
      <h2 className="ex-title">Schreibe das Pinyin</h2>
      <div className="prompt-word">
        <span className="hz prompt-hz" lang="zh-CN">{w.h}</span>
        <div className="muted">{shortGloss(w.g)}</div>
      </div>
      <input
        ref={input}
        className="text-input"
        value={val}
        disabled={locked}
        onChange={(e) => setVal(e.target.value)}
        placeholder="Buchstaben, z. B. nihao"
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
        inputMode="text"
      />
      {typedTones ? (
        <TypePreview val={val} />
      ) : (
        <>
          <div className="type-slots" role="group" aria-label="Töne der Silben">
            {chars.map((c, i) => (
              <button
                key={i}
                type="button"
                disabled={locked}
                className={`type-slot ${!locked && i === active ? 'on' : ''} ${tones[i] ? `t${tones[i]}` : ''}`}
                onPointerDown={(e) => e.preventDefault()}
                onClick={() => setActive(i)}
                aria-label={`Ton von ${c}: ${tones[i] ? TONE_NAMES[tones[i]!] : 'noch offen'}`}
              >
                <span className="hz" lang="zh-CN">{c}</span>
                {tones[i] ? <ToneGlyph t={tones[i]!} /> : <span className="type-slot-open">?</span>}
              </button>
            ))}
          </div>
          {!locked && <TonePad label={chars.length > 1 ? `Ton für ${chars[active]} zeichnen` : 'Tonverlauf zeichnen'} onTone={choose} />}
        </>
      )}
      <details className="type-tone-help">
        <summary>Wie klingen die Töne?</summary>
        <p className="small">Zeichne den Ton so, wie die Stimme verläuft. Ein kurzer Tipp ins Feld steht für den neutralen Ton. Tippe hier, um die Töne zu hören:</p>
        <div className="tip-tone-list">
          {MA.map(([t, c]) => (
            <button key={t} type="button" className={`tip-tone t${t}`} onClick={() => void speakSyllable(['', 'mā', 'má', 'mǎ', 'mà'][t], { fallbackText: c })}>
              <ToneGlyph t={t} />
              <span>
                <strong>
                  {t}. Ton: {['', 'mā', 'má', 'mǎ', 'mà'][t]}
                </strong>
                <span className="tiny block">{TONE_HELP[t]}</span>
              </span>
              <Icon name="speaker" size={16} />
            </button>
          ))}
          <button type="button" className="tip-tone t5" onClick={() => void speak(NEUTRAL_EXAMPLE)}>
            <ToneGlyph t={5} />
            <span>
              <strong>Neutral: ma, z. B. 妈妈 mā·ma</strong>
              <span className="tiny block">{TONE_HELP[5]} – hör auf das zweite „ma“</span>
            </span>
            <Icon name="speaker" size={16} />
          </button>
        </div>
        <p className="small muted">Für ü tippst du v (nv = nü). Wer lieber nur tippt, kann den Ton auch als Zahl hinter die Silbe schreiben: ni3hao3 = nǐhǎo.</p>
      </details>
    </div>
  );
}

/** Töne direkt im Text, als Zahl (ni3) oder Tonzeichen (nǐ) */
const hasTypedTones = (val: string) => /[1-5]/.test(val) || stripTones(val) !== val;

/** Getippte Buchstaben und gezeichnete Töne zusammen prüfen; Töne im Text haben Vorrang */
function checkTyped(val: string, tones: (number | null)[], syllables: string[]): 'exact' | 'tones' | 'wrong' {
  const r = checkPinyin(val, syllables);
  if (r === 'wrong' || hasTypedTones(val)) return r;
  return syllables.every((syl, i) => (tones[i] ?? 5) === toneOf(syl)) ? 'exact' : 'tones';
}

const TONE_HELP = [
  '',
  'hoch und gleichbleibend – wie ein langes Singen',
  'steigend – wie eine erstaunte Frage: „Hä?“',
  'tief, fällt und steigt wieder',
  'kurz und stark fallend – wie ein Befehl: „Stopp!“',
  'neutral: kurz und leicht, ohne Betonung (z. B. 吗 ma)',
];

/** Zeigt die Eingabe live mit Tonzeichen an (ni3hao3 → nǐhǎo) */
function TypePreview({ val }: { val: string }) {
  const marked = numericToMarks(val.trim().toLowerCase()).replace(/u:/g, 'ü').replace(/v/g, 'ü').replace(/[1-5]/g, '');
  return (
    <p className="center type-preview">
      <span className="small muted">Mit Tonzeichen: </span>
      <Pinyin p={marked} className="type-preview-py" />
    </p>
  );
}

// ---------- Aus dem Kopf schreiben ----------
function RecallEx({ ex, locked, setReady, registerCheck, finish }: ExProps<Extract<Exercise, { kind: 'recall' }>>) {
  const settings = useSettings();
  const w = WORDS[ex.word];
  const s = ex.sentence;
  const peek = usePeek(locked, s ? s.tokens.filter((t) => t !== w.id) : []);
  const [val, setVal] = useState('');
  const [hint, setHint] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  // Zur Auswahl stehen gelernte Wörter, wie bei einer Tastatur, die nur den eigenen Wortschatz kennt
  const words = useMemo(() => [w.id, ...Object.keys(getState().srs)], [w.id]);
  const cands = pinyinCandidates(val, words);
  // Klingen mehrere Wörter gleich, muss man sich für eines entscheiden
  const open = cands.length > 1;
  const canCheck = val.trim().length > 0 && !open;
  const solution = s ? <SentenceSolution s={s} /> : <WordSolution id={w.id} />;
  const speakText = s ? sentenceText(s) : w.h;

  const check = (): Result => {
    const r = checkRecall(val, w.id, words);
    if (r.kind === 'right') return { correct: true, hint, solution: <WordSolution id={w.id} />, speakText };
    if (r.kind === 'synonym')
      return {
        correct: true,
        ungraded: true,
        title: 'Passt auch!',
        solution: <WordSolution id={w.id} />,
        note: `Dieses Wort war gesucht. ${WORDS[r.word].h} bedeutet fast das Gleiche.`,
        speakText,
      };
    return { correct: false, solution, note: r.word ? `${WORDS[r.word].h} heißt „${shortGloss(WORDS[r.word].g)}“.` : undefined, speakText };
  };
  useEffect(() => {
    input.current?.focus();
  }, []);
  useEffect(() => {
    setReady(canCheck);
    registerCheck(canCheck ? check : null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [val, hint, canCheck, setReady, registerCheck]);

  return (
    <div className="ex">
      <h2 className="ex-title">{s ? 'Welches Wort fehlt?' : 'Schreibe das Wort auf Chinesisch'}</h2>
      {s && (
        <div className="prompt-sentence">
          <ChineseText tokens={s.tokens} pinyin={s.pinyin} hideIndex={locked ? undefined : s.tokens.indexOf(w.id)} size="lg" showPinyin={peek.on || (locked && settings.showPinyin)} highlight={locked ? [w.id] : undefined} interactive={locked} />
          <div className="small muted recall-de">„{s.de}“</div>
        </div>
      )}
      <div className="prompt-de">„{w.g}“</div>
      {s && peek.button}
      <input
        ref={input}
        className="text-input"
        value={val}
        disabled={locked}
        onChange={(e) => setVal(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || e.nativeEvent.isComposing || locked || !canCheck) return;
          e.preventDefault();
          e.stopPropagation();
          finish(check());
        }}
        placeholder="Lautschrift oder Zeichen"
        aria-label="Das chinesische Wort"
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        spellCheck={false}
      />
      <div className="recall-cands" aria-live="polite">
        {!locked &&
          cands.map((id) => (
            <button
              key={id}
              type="button"
              className="chip chip-btn"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setVal(WORDS[id].h);
                playSound('tap');
                input.current?.focus();
              }}
            >
              <span className="hz" lang="zh-CN">{WORDS[id].h}</span>
            </button>
          ))}
      </div>
      {!locked && (
        <div className="recall-help">
          {open ? (
            <span className="small muted">Diese Wörter klingen ähnlich. Tippe das richtige an.</span>
          ) : hint ? (
            <>
              <span className="small">
                Beginnt mit <strong>{recallHint(w.id)}</strong>
              </span>
              <button type="button" className="link-btn small" onClick={() => finish({ correct: false, solution, speakText })}>
                Lösung zeigen
              </button>
            </>
          ) : (
            <button type="button" className="link-btn small" onClick={() => setHint(true)}>
              Tipp
            </button>
          )}
        </div>
      )}
    </div>
  );
}

// ---------- Schreiben ----------
function WriteEx({ ex, finish, locked }: ExProps<Extract<Exercise, { kind: 'write' }>>) {
  const w = WORDS[ex.word];
  const writer = useRef<StrokeWriterHandle>(null);
  // Neues Zeichen: erst Strichfolge ansehen, dann geführt nachschreiben. Bekanntes Zeichen: aus dem Kopf (falls eingeschaltet).
  const fromMemory = useSettings().writeFromMemory;
  const [level] = useState(() => writtenLevel(ex.char));
  const [phase, setPhase] = useState<'watch' | 'guided' | 'free'>(level > 0 ? (fromMemory ? 'free' : 'guided') : 'watch');
  const [mistakes, setMistakes] = useState(0);
  const [hints, setHints] = useState(0);
  const [step, setStep] = useState(0);
  const size = Math.min(280, window.innerWidth - 80);
  const idx = [...w.h].indexOf(ex.char);
  const isNew = level === 0;
  const [medians, setMedians] = useState<[number, number][][] | null>(null);
  const [missedAt, setMissedAt] = useState(-1);
  useEffect(() => {
    let live = true;
    loadChar(ex.char)
      .then((d) => live && setMedians(d.medians as [number, number][][]))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [ex.char]);
  // Regel zum aktuellen Strich: beim Nachschreiben immer, aus dem Kopf erst nach einem Fehler an diesem Strich
  const showRule = medians && step < medians.length && (phase === 'guided' || (phase === 'free' && missedAt === step));
  const rule = showRule ? ruleHint(medians, step) : null;
  const charRules = useMemo(() => {
    if (!medians) return [];
    const ids = new Set(medians.map((_, k) => ruleForStroke(medians, k)));
    return STROKE_RULES.filter((r) => ids.has(r.id)).map((r) => r.title);
  }, [medians]);

  const complete = () => {
    void speak(w.h);
    const penalty = mistakes + hints;
    let correct: boolean;
    let note: string;
    if (phase === 'guided') {
      correct = true;
      // Wer beim Nachschreiben sicher war, schreibt das Zeichen nächstes Mal aus dem Kopf
      setWrittenLevel(ex.char, penalty <= 3 ? Math.max(1, level) : 0);
      if (!fromMemory) note = mistakes ? `Nachgeschrieben – ${mistakes} Fehlstriche.` : 'Sauber nachgeschrieben!';
      else {
        note = mistakes ? `Nachgeschrieben – ${mistakes} Fehlstriche. Nächstes Mal schreibst du es aus dem Kopf.` : 'Sauber nachgeschrieben! Nächstes Mal schreibst du es aus dem Kopf.';
        if (penalty > 3) note = `Nachgeschrieben – ${mistakes} Fehlstriche. Wir üben es nächstes Mal noch einmal mit Vorlage.`;
      }
    } else {
      correct = penalty <= 4;
      if (penalty <= 2) setWrittenLevel(ex.char, level + 1);
      else if (!correct) setWrittenLevel(ex.char, 0);
      note = !penalty ? 'Perfekt aus dem Kopf geschrieben!' : `${mistakes} Fehlstriche${hints ? `, ${hints} Hilfen` : ''}${correct ? '' : ' – nächstes Mal zeige ich dir die Strichfolge noch einmal.'}`;
    }
    setTimeout(() => finish({ correct, solution: <WordSolution id={w.id} />, note }), 600);
  };

  return (
    <div className="ex">
      <h2 className="ex-title">{phase === 'watch' ? 'Neues Zeichen: So wird es geschrieben' : phase === 'guided' ? 'Schreibe das Zeichen nach' : 'Schreibe das Zeichen'}</h2>
      {isNew && (
        <div className="write-steps" aria-hidden>
          <span className={phase === 'watch' ? 'on' : ''}>1 Ansehen</span>
          <span className={phase === 'guided' ? 'on' : ''}>2 Nachschreiben</span>
        </div>
      )}
      <div className="prompt-word">
        <div className="write-word hz" lang="zh-CN">
          {[...w.h].map((c, i) => (
            <span key={i} className={i === idx ? 'target' : ''}>
              {i === idx && phase === 'free' ? '？' : c}
            </span>
          ))}
        </div>
        <Pinyin p={w.p} />
        <div className="muted">{shortGloss(w.g)}</div>
      </div>
      <div className="write-area">
        {phase === 'watch' ? (
          <StrokeWriter key="watch" ref={writer} char={ex.char} size={size} mode="animate" />
        ) : (
          <StrokeWriter
            key={phase}
            ref={writer}
            char={ex.char}
            size={size}
            mode="quiz"
            guided={phase === 'guided'}
            outline={phase === 'guided' || hints > 0}
            onStroke={(_left, mistake) => {
              if (mistake) {
                setMistakes((m) => m + 1);
                setMissedAt(step);
              } else setStep((n) => n + 1);
            }}
            onQuizComplete={complete}
          />
        )}
      </div>
      {rule && !locked && (
        <p className="write-rule">
          <strong>Strich {step + 1}:</strong> {rule}
        </p>
      )}
      {(phase !== 'free' || hints > 0) && <StrokeOrderStrip char={ex.char} active={phase === 'watch' ? undefined : step} />}
      {phase === 'watch' && (
        <>
          {charRules.length > 0 && (
            <p className="write-rule">
              <strong>Regeln in diesem Zeichen:</strong> {charRules.join(' · ')}
            </p>
          )}
          <p className="small muted center">Jedes Kästchen zeigt einen Strich mehr. Der blaue Punkt markiert, wo der neue Strich beginnt.</p>
          <div className="row center gap">
            <button className="btn btn-sm" onClick={() => writer.current?.animate()}>
              <Icon name="play" size={16} /> Nochmal zeigen
            </button>
            <button className="btn btn-sm btn-primary" onClick={() => setPhase('guided')}>
              Jetzt selbst schreiben
            </button>
          </div>
        </>
      )}
      {phase !== 'watch' && !locked && (
        <div className="row center gap">
          <button
            className="btn btn-sm"
            onClick={() => {
              if (phase === 'free') setHints((h) => h + 1);
              writer.current?.hintStroke();
            }}
          >
            <Icon name="eye" size={16} /> Strich zeigen
          </button>
          <button
            className="btn btn-sm"
            onClick={() => {
              if (phase === 'free') setHints((h) => h + 2);
              writer.current?.replayAndContinue();
            }}
          >
            <Icon name="play" size={16} /> Alles zeigen
          </button>
          <button className="btn btn-sm" onClick={() => finish({ correct: true, ungraded: true, skipFeedback: true })}>
            Überspringen
          </button>
        </div>
      )}
      {phase === 'guided' && !locked && <p className="small muted center">Der nächste Strich leuchtet jeweils kurz auf – zeichne ihn vom Anfang aus nach.</p>}
      {phase === 'free' && mistakes > 0 && !locked && <p className="small muted center">Fehlstriche: {mistakes} – nach 2 Fehlern erscheint ein Hinweis.</p>}
    </div>
  );
}

// ---------- Sprechen ----------
function similarity(a: string, b: string) {
  const x = [...a.replace(/[^㐀-鿿]/g, '')];
  const y = [...b.replace(/[^㐀-鿿]/g, '')];
  if (!x.length || !y.length) return 0;
  const dp = Array.from({ length: x.length + 1 }, () => new Array(y.length + 1).fill(0));
  for (let i = 1; i <= x.length; i++) for (let j = 1; j <= y.length; j++) dp[i][j] = x[i - 1] === y[j - 1] ? dp[i - 1][j - 1] + 1 : Math.max(dp[i - 1][j], dp[i][j - 1]);
  return dp[x.length][y.length] / Math.max(x.length, y.length);
}

function SpeakEx({ ex, finish, locked }: ExProps<Extract<Exercise, { kind: 'speak' }>>) {
  const s = ex.sentence;
  const text = sentenceText(s);
  const [recState, setRecState] = useState<'idle' | 'recording' | 'recorded' | 'listening'>('idle');
  const [audioUrl, setAudioUrl] = useState<string | null>(null);
  const [heard, setHeard] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const canRecord = typeof window !== 'undefined' && 'MediaRecorder' in window && !!navigator.mediaDevices?.getUserMedia;
  const canRecognize = !!getRecognition() && navigator.onLine;

  useEffect(() => () => {
    if (audioUrl) URL.revokeObjectURL(audioUrl);
  }, [audioUrl]);

  const startRecording = async () => {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const chunks: Blob[] = [];
      const mr = new MediaRecorder(stream);
      mr.ondataavailable = (e) => chunks.push(e.data);
      mr.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: mr.mimeType || 'audio/webm' });
        setAudioUrl(URL.createObjectURL(blob));
        setRecState('recorded');
      };
      recorder.current = mr;
      mr.start();
      setRecState('recording');
      setTimeout(() => mr.state === 'recording' && mr.stop(), 12000);
    } catch {
      setErr('Kein Zugriff auf das Mikrofon. Bitte erlaube den Zugriff in den Browser-Einstellungen.');
    }
  };

  const recognize = async () => {
    setErr(null);
    setRecState('listening');
    try {
      const alts = await recognizeOnce();
      setRecState('idle');
      if (!alts.length) {
        setErr('Ich habe nichts gehört. Versuch es noch einmal.');
        return;
      }
      const best = alts.reduce((a, b) => (similarity(b, text) > similarity(a, text) ? b : a));
      setHeard(best);
      const score = similarity(best, text);
      if (score >= 0.75) finish({ correct: true, note: `Erkannt: ${best}`, solution: <SentenceSolution s={s} /> });
      else setErr(`Erkannt: „${best}“ (${Math.round(score * 100)} %). Versuch es noch einmal!`);
    } catch (e) {
      setRecState('idle');
      setErr((e as Error).message === 'not-allowed' ? 'Mikrofon nicht erlaubt.' : 'Spracherkennung nicht verfügbar (benötigt meist Internet). Nutze die Aufnahme-Funktion.');
    }
  };

  return (
    <div className="ex">
      <h2 className="ex-title">Sprich nach</h2>
      <div className="prompt-sentence">
        <AudioButton text={text} autoplay={getState().settings.autoplay} />
        <AudioButton text={text} slow />
        <ChineseText tokens={s.tokens} pinyin={s.pinyin} size="lg" showPinyin />
      </div>
      <div className="prompt-de small">„{s.de}“</div>
      {!locked && (
        <div className="speak-ctrl">
          {canRecognize && (
            <button className={`btn btn-primary btn-mic ${recState === 'listening' ? 'pulse' : ''}`} onClick={recognize} disabled={recState === 'listening'}>
              <Icon name="mic" /> {recState === 'listening' ? 'Ich höre zu …' : 'Sprechen & prüfen'}
            </button>
          )}
          {canRecord && (
            <button
              className={`btn btn-mic ${recState === 'recording' ? 'pulse rec' : ''}`}
              onClick={() => (recState === 'recording' ? recorder.current?.stop() : void startRecording())}
            >
              <Icon name={recState === 'recording' ? 'stop' : 'mic'} /> {recState === 'recording' ? 'Aufnahme stoppen' : 'Aufnehmen & vergleichen'}
            </button>
          )}
          {audioUrl && (
            <div className="compare card">
              <div className="small muted">Vergleiche deine Aussprache mit dem Original:</div>
              <div className="row center gap">
                <button className="btn btn-sm" onClick={() => void speak(text)}>
                  <Icon name="speaker" size={16} /> Original
                </button>
                <button
                  className="btn btn-sm"
                  onClick={() => {
                    stopSpeaking();
                    void new Audio(audioUrl).play();
                  }}
                >
                  <Icon name="play" size={16} /> Ich
                </button>
              </div>
              <div className="row center gap">
                <button className="btn btn-sm" onClick={() => void startRecording()}>
                  Nochmal aufnehmen
                </button>
                <button className="btn btn-sm btn-primary" onClick={() => finish({ correct: true, ungraded: true, solution: <SentenceSolution s={s} /> })}>
                  Klingt gut
                </button>
              </div>
            </div>
          )}
          {heard && <div className="small muted">Zuletzt erkannt: {heard}</div>}
          {err && <div className="small warn">{err}</div>}
          {!ttsSupported && <div className="small warn">Dein Browser unterstützt keine Sprachausgabe.</div>}
          <button className="link-btn" onClick={() => finish({ correct: true, ungraded: true, skipFeedback: true })}>
            Gerade nicht sprechen
          </button>
        </div>
      )}
    </div>
  );
}

