import { Coin } from '../components/Tokens';
import { useEffect, useMemo, useState } from 'react';
import { navigate } from '../lib/router';
import { getState } from '../lib/store';
import { nextItem } from '../lib/progress';
import { dayStart } from '../lib/srs';
import { todayPlan, reviewsDoneToday, extraReviewsFor, lessonFits, lessonWordCount } from '../lib/today';
import { itemRoute } from './Learn';

const MORE_KEY = 'hanzi-heute-mehr';
/** Heute bewusst über das Zeitbudget hinaus weiterlernen */
const moreToday = () => sessionStorage.getItem(MORE_KEY) === String(dayStart(Date.now()));

/** Der nächste Schritt im Heute-Ablauf: erst Wiederholungen, dann der Kurs, so weit das Zeitbudget reicht */
export function todayNextRoute(force = moreToday()): string | null {
  const plan = todayPlan();
  if (plan.reviews.length) return '/learn/review/heute';
  const nxt = nextItem(getState());
  if (!nxt) return null;
  if (nxt.item.kind === 'lesson' && !force && !lessonFits(plan, lessonWordCount(nxt))) return null;
  return itemRoute(nxt.unit.id, nxt.item) + '/heute';
}

export function TodayHost() {
  const [force, setForce] = useState(false);
  const route = useMemo(() => todayNextRoute(force || moreToday()), [force]);
  useEffect(() => {
    if (route) navigate(route, true);
  }, [route]);
  if (route) return null;

  const s = getState();
  const plan = todayPlan();
  const done = reviewsDoneToday();
  const nxt = nextItem(s);
  const nextWords = nxt?.item.kind === 'lesson' ? lessonWordCount(nxt) : 0;
  return (
    <div className="screen center-screen today-done">
      <Coin c="好" size="l" />
      <h2>Für heute geschafft</h2>
      <p className="muted">
        {done > 0 && `${done} Wiederholungen`}
        {done > 0 && plan.newToday > 0 && ' und '}
        {plan.newToday > 0 && `${plan.newToday} neue Wörter`}
        {done + plan.newToday > 0 ? '. ' : ''}
        {nxt ? `Dein Zeitbudget von ${s.settings.minutesPerDay} Minuten ist ausgeschöpft.` : 'Gerade steht nichts an.'}
      </p>
      {(plan.deferred > 0 || plan.siblingsHeld > 0) && (
        <p className="small muted">
          {plan.deferred > 0 && `${plan.deferred} fällige Wörter verteilen sich auf die nächsten Tage. `}
          {plan.siblingsHeld > 0 && `${plan.siblingsHeld} Wörter warten bis morgen, weil ein verwandtes Wort heute schon dran war.`}
        </p>
      )}
      {nxt && (
        <div className="card today-more">
          <p className="small">
            Du kannst trotzdem weiterlernen. {nextWords > 0 && <>Die nächste Lektion bringt {nextWords} neue Wörter und damit im nächsten Monat etwa {extraReviewsFor(nextWords)} Wiederholungen mehr.</>}
          </p>
          <button
            className="btn btn-block"
            onClick={() => {
              sessionStorage.setItem(MORE_KEY, String(dayStart(Date.now())));
              setForce(true);
            }}
          >
            Trotzdem weiterlernen
          </button>
        </div>
      )}
      <button className="btn btn-primary" onClick={() => navigate('/', true)}>
        Zur Startseite
      </button>
    </div>
  );
}
