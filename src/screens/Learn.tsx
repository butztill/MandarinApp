import { Fragment, useState } from 'react';
import { LEVELS, UNITS, WORDS, BAUSTEIN_GROUPS, getUnit, getUnitIndex, levelOf, missionOf, shortGloss, type Unit } from '../data';
import { useAppState, dayKey, type AppState } from '../lib/store';
import { isExtra, unitItems, unitUnlocked, itemUnlocked, isDone, unitProgress, nextItem, unitComplete, type UnitItem } from '../lib/progress';
import { navigate } from '../lib/router';
import { Icon, Ring, Header, ProgressBar, AudioButton, Pinyin, Modal } from '../components/common';
import { checkWords } from '../lib/experiment';
import { dueWords, eveningNow, morningWords } from '../lib/srs';
import { todayPlan, lessonFits, lessonWordCount, type TodayPlan } from '../lib/today';
import { MemorySky } from '../components/MemorySky';
import { UpdateBanner } from '../components/UpdateCard';
import { UNIT_GLYPHS } from '../lib/unitGlyphs';
import jade from '../assets/look/jade.webp';
import siegel from '../assets/look/siegel.webp';
import pinsel from '../assets/look/pinsel.webp';
import stein from '../assets/look/stein.webp';

export function itemRoute(unitId: string, it: UnitItem) {
  if (it.kind === 'lesson') return `/learn/lesson/${it.id}`;
  if (it.kind === 'exam') return `/exam/${it.id.slice(5)}`;
  return `/learn/${it.kind}/${unitId}`;
}

/** Wörter der Lektion, die als Nächstes dran ist (für die Laternen im Himmel) */
function nextLessonWords(unit: Unit, item: UnitItem): string[] {
  const lessons = unit.lessons;
  const at = item.kind === 'lesson' ? lessons.findIndex((l) => l.id === item.id) : 0;
  return (lessons[Math.max(0, at)] || lessons[0])?.words || [];
}

const KIND_ICON: Record<string, string> = { basics: 'music', bausteine: 'cards', lesson: 'book', grammar: 'puzzle', dialogue: 'chat', mission: 'mask', test: 'target', blitz: 'bolt', exam: 'cap' };

const EXTRA_TEXT: Record<string, string> = {
  mission: 'Du spielst selbst mit und wählst deine Antworten',
  blitz: '60 Sekunden gegen einen Endgegner',
  exam: 'Bestehe mit 60 % und hol dir deine Urkunde',
};
/** Sekunden für die Zeitangabe auf der Startseite */
const STEP_SECONDS: Record<string, number> = { mission: 120, blitz: 90, exam: 720 };

/** Extra-Station im Lernpfad, zwischen den Einheiten */
function Station({ unit, item, color, state }: { unit: Unit; item: UnitItem; color: string; state: AppState }) {
  const open = itemUnlocked(state, unit, item);
  const done = isDone(state, item.id);
  return (
    <button className={`station ${done ? 'done' : ''} ${open ? '' : 'locked'}`} style={{ ['--lc' as string]: color }} disabled={!open} onClick={() => navigate(itemRoute(unit.id, item))}>
      <span className="station-icon"><Icon name={open ? KIND_ICON[item.kind] : 'lock'} size={22} /></span>
      <span className="station-text">
        <strong>{item.label}</strong>
        <span className="tiny muted block">{done ? (item.kind === 'exam' ? 'Bestanden · Urkunde ansehen' : 'Geschafft') : EXTRA_TEXT[item.kind]}</span>
      </span>
      <Icon name="chev" size={16} />
    </button>
  );
}

export function TopStats() {
  const streak = useAppState((s) => s.streak);
  const dailySec = useAppState((s) => s.dailySec);
  const goal = useAppState((s) => s.settings.minutesPerDay);
  useAppState((s) => s.srs);
  const today = Math.floor((dailySec?.[dayKey()] || 0) / 60);
  const due = dueWords().length;
  const activeToday = streak.lastDay === dayKey();
  return (
    <div className="top-stats">
      <button className={`stat-pill ${activeToday ? 'flame-on' : ''}`} onClick={() => navigate('/profile')} title="Tage in Folge">
        <Icon name="flame" size={18} /> {streak.current} <span className="pill-unit">{streak.current === 1 ? 'Tag' : 'Tage'}</span>
      </button>
      <button className="stat-pill" onClick={() => navigate('/learn/today')} title="Fällige Wiederholungen">
        <Icon name="refresh" size={18} /> {due} <span className="pill-unit">fällig</span>
      </button>
      <button className="stat-pill goal" onClick={() => navigate('/profile')} title="Tagesziel">
        <Ring value={today / goal} size={24} stroke={4} />
        <span>
          {today}/{goal} Min
        </span>
      </button>
    </div>
  );
}

export function LearnScreen() {
  const state = useAppState((s) => s);
  const nxt = nextItem(state);
  const due = dueWords().length;
  const morning = morningWords().length;
  const checks = checkWords().length;
  const started = Object.keys(state.lessons).length > 0;
  // Einmal pro Darstellung berechnen und weiterreichen (bei großem Rückstand nicht ganz billig)
  const plan = started ? todayPlan(Date.now(), state) : null;
  // Nur die Stufe, an der du gerade bist, ist aufgeklappt; die anderen auf Tipp
  const currentLevel = nxt?.unit.level ?? LEVELS[LEVELS.length - 1].level;
  const [openLevels, setOpenLevels] = useState<Record<number, boolean>>({});
  const sky = state.settings.homeSky !== false;
  const stage = started ? todayStage(plan!, morning, nxt) : firstStage(nxt);
  return (
    <div className="screen home">
      <section className="stage">
        <header className="home-head">
          <span className="brand-mark" role="img" aria-label="Hànzì Weg">汉</span>
          <TopStats />
        </header>

        <div className={`still ${sky ? '' : 'no-orb'}`}>
          {sky && <MemorySky orb nextWords={nxt ? nextLessonWords(nxt.unit, nxt.item) : []} />}
          <img className="obj obj-brush" src={pinsel} alt="" draggable={false} />
          <img className="obj obj-tile" src={stein} alt="" draggable={false} />
          <img className="obj obj-seal" src={siegel} alt="" draggable={false} />
        </div>

        <div className="stage-text">
          <h1>{stage.title}</h1>
          <p>{stage.note}</p>
        </div>

        <div className="jade">
          <img src={jade} alt="" draggable={false} />
          <button className="btn btn-primary stage-go" onClick={() => navigate(stage.to)}>
            {stage.action}
          </button>
        </div>
      </section>

      <div className="course">
      <UpdateBanner />
      {started && nxt && (
        <button className="next-row" onClick={() => navigate(itemRoute(nxt.unit.id, nxt.item))}>
          <UnitTile unit={nxt.unit} state="open" />
          <span className="unit-text">
            <span className="small muted">Direkt im Kurs weiter</span>
            <span className="unit-title">{nxt.unit.title}</span>
            <span className="small muted">{nxt.item.label}</span>
          </span>
          <Icon name="chev" size={20} />
        </button>
      )}

      {checks > 0 && (
        <button className="banner card banner-alt" onClick={() => navigate('/learn/check')}>
          <span className="banner-emoji">🔬</span>
          <span>
            <strong>30-Tage-Check:</strong> {checks === 1 ? '1 Wort' : `${checks} Wörter`} für deinen Vergleich abfragen.
          </span>
          <Icon name="chev" />
        </button>
      )}

      {!started && due > morning && (
        <button className="banner card" onClick={() => navigate('/learn/today')}>
          <Icon name="refresh" />
          <span>
            <strong>{due} Wörter</strong> sind zur Wiederholung fällig
          </span>
          <Icon name="chev" />
        </button>
      )}

      {started && !isDone(state, 'h1u1-bausteine') && !state.seenTips?.bausteine && (
        <button className="banner card banner-alt" onClick={() => navigate('/bausteine')}>
          <span className="banner-emoji">🧩</span>
          <span>
            <strong>Neu: Zeichen-Bausteine.</strong> 40 Grundteile, mit denen du dir Zeichen leichter merkst.
          </span>
          <Icon name="chev" />
        </button>
      )}


      <h3 className="section-title course-title">Dein Kurs</h3>
      {LEVELS.map((lvl) => {
        const units = lvl.units.map((id) => getUnit(id)!);
        const doneUnits = units.filter((u) => unitComplete(state, u)).length;
        const isOpen = openLevels[lvl.level] ?? lvl.level === currentLevel;
        const status = doneUnits === units.length ? 'fertig' : lvl.level === currentLevel ? 'aktuell' : lvl.level < currentLevel ? 'offen' : 'später';
        return (
          <section key={lvl.level} className={`level ${isOpen ? 'open' : 'closed'}`}>
            <button
              className="level-head"
              style={{ ['--lc' as string]: lvl.color }}
              aria-expanded={isOpen}
              onClick={() => setOpenLevels((o) => ({ ...o, [lvl.level]: !isOpen }))}
            >
              <div>
                <h2>{lvl.title}</h2>
                <div className="small muted">
                  {lvl.subtitle} · {units.reduce((a, u) => a + u.words.length, 0)} Wörter
                </div>
              </div>
              <div className="level-side">
                <span className="level-count">
                  {status === 'fertig' ? '✓ ' : ''}
                  {doneUnits}/{units.length}
                </span>
                <span className="level-chev">
                  <Icon name="chev" size={18} />
                </span>
              </div>
            </button>
            {isOpen && (
            <div className="path">
              {units.map((u, i) => {
                const unlocked = unitUnlocked(state, u);
                const prog = unitProgress(state, u);
                const complete = unitComplete(state, u);
                return (
                  <Fragment key={u.id}>
                  <button
                    className={`unit-node ${unlocked ? '' : 'locked'} ${complete ? 'complete' : ''} ${i % 2 ? 'right' : 'left'}`}
                    style={{ ['--lc' as string]: lvl.color }}
                    onClick={() => navigate(`/unit/${u.id}`)}
                  >
                    <UnitTile unit={u} state={complete ? 'done' : unlocked ? 'open' : 'locked'} />
                    <div className="unit-text">
                      <div className="unit-title">{u.title}</div>
                      <div className="small muted">{u.subtitle}</div>
                      <div className="tiny muted">
                        {complete ? 'Abgeschlossen' : unlocked ? `${prog.done}/${prog.total} Schritte` : 'Noch verdeckt'} · {u.words.length} Wörter
                      </div>
                      {!complete && prog.done > 0 && <ProgressBar value={prog.ratio} />}
                    </div>
                  </button>
                  {unitItems(u).filter(isExtra).map((it) => (
                    <Station key={it.id} unit={u} item={it} color={lvl.color} state={state} />
                  ))}
                  </Fragment>
                );
              })}
            </div>
            )}
          </section>
        );
      })}
      <p className="footer-note small muted">
        Nach HSK 3 erreichst du etwa A2, nach HSK 4 etwa B1 (GER). Weiter so! 加油！
      </p>
      </div>
    </div>
  );
}

/** Mahjong-Stein mit einem Zeichen der Einheit; gesperrte Einheiten liegen verdeckt */
function UnitTile({ unit, state }: { unit: Unit; state: 'open' | 'done' | 'locked' }) {
  return (
    <span className={`mj mj-${state}`} aria-hidden>
      {state !== 'locked' && UNIT_GLYPHS[unit.id]}
      {state === 'done' && (
        <span className="mj-check">
          <Icon name="check" size={12} />
        </span>
      )}
    </span>
  );
}

interface Stage {
  title: string;
  note: string;
  action: string;
  to: string;
}

function firstStage(nxt: ReturnType<typeof nextItem>): Stage {
  if (!nxt) return { title: 'Alles gelernt', note: 'Du hast den ganzen Kurs geschafft.', action: 'Üben', to: '/practice' };
  return { title: 'Dein erstes Zeichen wartet', note: `${nxt.unit.title} · ${nxt.item.label}`, action: 'Anfangen', to: itemRoute(nxt.unit.id, nxt.item) };
}

/** Ein Knopf für den ganzen Tag: Auffrischen, Wiederholen und die nächste Lektion, so weit das Zeitbudget reicht */
function todayStage(plan: TodayPlan, morning: number, nxt: ReturnType<typeof nextItem>): Stage {
  const lessonNext = nxt?.item.kind === 'lesson';
  // Der Heute-Ablauf startet die Lektion, sobald noch Platz für neue Wörter ist, und sie bringt alle ihre Wörter mit
  const fits = lessonNext && lessonFits(plan, lessonWordCount(nxt!));
  const newWords = fits ? lessonWordCount(nxt!) : 0;
  const to = '/learn/today';
  if (!plan.reviews.length && (!nxt || (lessonNext && !fits)))
    return { title: 'Für heute geschafft', note: 'Morgen geht es weiter, oder du hängst noch etwas dran.', action: 'Trotzdem weiterlernen', to };
  const minutes = Math.max(1, Math.round((plan.reviews.length * plan.secReview + newWords * plan.secNew + (nxt && !lessonNext ? STEP_SECONDS[nxt.item.kind] || 180 : 0)) / 60));
  const parts: string[] = [];
  if (plan.reviews.length) parts.push(`${plan.reviews.length} ${plan.reviews.length === 1 ? 'Wiederholung' : 'Wiederholungen'}`);
  if (newWords > 0) parts.push(`${newWords} neue Wörter`);
  else if (nxt && !lessonNext) parts.push(nxt.item.label);
  const note =
    morning > 0
      ? `Zuerst ${morning === 1 ? '1 Wort' : `${morning} Wörter`} von gestern Abend`
      : plan.deferred > 0
        ? `${plan.deferred} weitere sind auf die nächsten Tage verteilt`
        : 'Erst wiederholen, dann Neues';
  return { title: parts.join(' und ') || 'Weiter lernen', note: `Etwa ${minutes} Min. ${note}`, action: eveningNow() ? 'Abendrunde starten' : 'Loslegen', to };
}

export function UnitScreen({ id }: { id: string }) {
  const state = useAppState((s) => s);
  const unit = getUnit(id);
  const [placement, setPlacement] = useState(false);
  if (!unit) return <div className="screen">Einheit nicht gefunden.</div>;
  const lvl = levelOf(unit.level);
  const items = unitItems(unit);
  const unlocked = unitUnlocked(state, unit);
  const ui = getUnitIndex(unit.id);
  const prevUnit = UNITS[ui - 1];
  const nxt = nextItem(state);
  const nextId = nxt?.unit.id === unit.id ? nxt.item.id : null;
  return (
    <div className="screen">
      <Header title={`${lvl.title} · Einheit ${lvl.units.indexOf(unit.id) + 1}`} onBack={() => navigate('/')} />
      <div className="unit-hero card" style={{ ['--lc' as string]: lvl.color }}>
        <div className="unit-hero-icon">{unit.icon}</div>
        <div>
          <h1>{unit.title}</h1>
          <div className="muted">{unit.subtitle}</div>
          <ProgressBar value={unitProgress(state, unit).ratio} color={lvl.color} />
        </div>
      </div>

      {!unlocked && (
        <div className="card lock-card">
          <p>
            <Icon name="lock" size={18} /> Diese Einheit ist noch gesperrt. Schließe zuerst <strong>{prevUnit?.title}</strong> ab – oder überspringe mit einem Einstufungstest.
          </p>
          <button className="btn btn-primary" onClick={() => setPlacement(true)}>
            Einstufungstest machen
          </button>
        </div>
      )}

      <div className="items">
        {items.map((it) => {
          const open = itemUnlocked(state, unit, it);
          const rec = state.lessons[it.id];
          const done = isDone(state, it.id);
          const lesson = it.kind === 'lesson' ? unit.lessons.find((l) => l.id === it.id) || null : null;
          return (
            <button key={it.id} className={`item card ${open ? '' : 'locked'} ${done ? 'done' : ''} ${it.id === nextId ? 'is-next' : ''}`} style={{ ['--lc' as string]: lvl.color }} disabled={!open} onClick={() => navigate(itemRoute(unit.id, it))}>
              <span className="item-icon" style={{ background: done ? lvl.color : undefined }}>
                {open ? <Icon name={done ? 'check' : KIND_ICON[it.kind]} /> : <Icon name="lock" />}
              </span>
              <span className="item-text">
                <span className="item-title">
                  {it.label}
                  {it.id === nextId && <span className="next-badge">Als Nächstes</span>}
                </span>
                <span className="small muted">
                  {it.kind === 'basics'
                    ? 'Was ist Pinyin? Wie funktionieren die vier Töne?'
                    : it.kind === 'bausteine'
                    ? (BAUSTEIN_GROUPS[Number(it.label.replace(/\D/g, '')) - 1] || []).map((b) => b.forms[0]).join(' · ')
                    : lesson
                    ? lesson.words.map((w) => WORDS[w].h).join(' · ')
                    : it.kind === 'grammar'
                      ? unit.grammar.map((g) => g.title).join(' · ')
                      : it.kind === 'dialogue'
                        ? unit.dialogues.map((d) => d.title).join(' · ')
                        : it.kind === 'mission'
                        ? missionOf(unit.id)?.intro
                        : isExtra(it)
                        ? EXTRA_TEXT[it.kind]
                        : 'Bestehe mit 80 %, um die nächste Einheit freizuschalten'}
                </span>
              </span>
              {rec?.done && rec.count > 0 && (
                <span className="item-stars">
                  {[1, 2, 3].map((i) => (
                    <span key={i} className={i <= rec.best ? 'on' : ''}>
                      <Icon name="star" size={14} />
                    </span>
                  ))}
                </span>
              )}
            </button>
          );
        })}
      </div>

      <div className="row gap wrap">
        {unit.grammar.length > 0 && (
          <button className="btn" onClick={() => navigate(`/grammar/${unit.id}`)}>
            <Icon name="puzzle" size={18} /> Grammatik lesen
          </button>
        )}
        {unit.dialogues.length > 0 && (
          <button className="btn" onClick={() => navigate(`/read/${unit.id}`)}>
            <Icon name="chat" size={18} /> Dialog & Sätze lesen
          </button>
        )}
      </div>

      <h3 className="section-title">Wörter dieser Einheit</h3>
      <div className="word-grid">
        {unit.words.map((w) => (
          <WordRow key={w} id={w} state={state} />
        ))}
      </div>

      {placement && (
        <Modal onClose={() => setPlacement(false)}>
          <h2>Einstufungstest</h2>
          <p>
            Du bekommst ca. 20 Aufgaben aus allen vorherigen Einheiten. Mit mindestens <strong>80 %</strong> werden alle vorherigen Einheiten als abgeschlossen markiert und ihre Wörter kommen in deine Wiederholung.
          </p>
          <div className="modal-actions">
            <button className="btn" onClick={() => setPlacement(false)}>
              Abbrechen
            </button>
            <button className="btn btn-primary" onClick={() => navigate(`/learn/placement/${unit.id}`)}>
              Test starten
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

export function WordRow({ id, state }: { id: string; state: AppState }) {
  const w = WORDS[id];
  const card = state.srs[id];
  return (
    <div className="word-row" onClick={() => navigate(`/word/${encodeURIComponent(id)}`)}>
      <span className="hz word-row-hz" lang="zh-CN">{w.h}</span>
      <span className="word-row-mid">
        <Pinyin p={w.p} />
        <span className="small muted ellipsis">{shortGloss(w.g)}</span>
      </span>
      <span className={`dot ${card ? (card.ivl >= 21 ? 'm4' : card.ivl >= 7 ? 'm3' : card.ivl >= 2 ? 'm2' : 'm1') : ''}`} />
      <AudioButton text={w.h} size="sm" />
    </div>
  );
}
