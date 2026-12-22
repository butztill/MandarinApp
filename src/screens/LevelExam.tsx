import { Coin } from '../components/Tokens';
import { useMemo, useState } from 'react';
import { UNITS, levelOf } from '../data';
import { updateSettings, useAppState, useSettings } from '../lib/store';
import { levelComplete } from '../lib/progress';
import { navigate } from '../lib/router';
import { saveSvgImage } from '../lib/native';
import { CERT_SIZE, certificateSvg } from '../lib/certificate';
import { Header, Icon } from '../components/common';
import { Later } from './Mission';

/** Abschlussprüfung einer Stufe: vorher die Ankündigung, nach dem Bestehen die Urkunde */
export function LevelExamScreen({ level, flow }: { level: number; flow: boolean }) {
  const lvl = levelOf(level);
  const exam = useAppState((s) => s.exams[String(level)]);
  const ready = useAppState((s) => levelComplete(s, level));
  if (!lvl)
    return (
      <div className="screen">
        <Header title="Abschlussprüfung" onBack={() => navigate('/', true)} />
        <p className="muted">Diese Stufe gibt es nicht.</p>
      </div>
    );
  return (
    <div className="screen">
      <Header title={`${lvl.title} · Abschlussprüfung`} onBack={() => navigate('/', true)} />
      {exam?.passed ? (
        <Certificate level={level} best={exam.best} at={exam.passedAt || exam.date} />
      ) : (
        <div className="card station-intro">
          <Coin c="考" size="l" />
          <h1>{lvl.title} abschließen</h1>
          <p>
            Hören, Lesen und Schreiben, etwa 15 Minuten. Mit 60 % hast du bestanden und bekommst deine Urkunde.
          </p>
          {exam && <p className="small muted">Bisher bestes Ergebnis: {Math.round(exam.best * 100)} %</p>}
          {!ready && <p className="small muted">Du hast noch nicht alle Einheiten dieser Stufe abgeschlossen. Versuchen kannst du es trotzdem.</p>}
        </div>
      )}
      <button className={`btn btn-block ${exam?.passed ? '' : 'btn-primary'}`} onClick={() => navigate(`/learn/exam/${level}`)}>
        {exam?.passed ? 'Prüfung noch einmal machen' : exam ? 'Noch einmal versuchen' : 'Prüfung starten'}
      </button>
      {!exam && ready && <Later id={`exam-${level}`} flow={flow} exit="/" />}
    </div>
  );
}

function Certificate({ level, best, at }: { level: number; best: number; at: number }) {
  const settings = useSettings();
  const [msg, setMsg] = useState('');
  const name = settings.certName || settings.duelName;
  const words = useMemo(() => UNITS.filter((u) => u.level <= level).reduce((a, u) => a + u.words.length, 0), [level]);
  const svg = useMemo(() => certificateSvg({ level, name, best, at, words }), [level, name, best, at, words]);
  const save = async () => {
    try {
      setMsg(await saveSvgImage(`urkunde-hsk-${level}`, svg, CERT_SIZE.w, CERT_SIZE.h));
    } catch (e) {
      // „Teilen“ abgebrochen ist kein Fehler
      setMsg(/cancel/i.test((e as Error).message) ? '' : 'Speichern hat nicht geklappt.');
    }
  };
  return (
    <>
      <div className="certificate" role="img" aria-label={`Urkunde: ${name || 'Du'} hat die HSK-${level}-Abschlussprüfung mit ${Math.round(best * 100)} % bestanden`} dangerouslySetInnerHTML={{ __html: svg }} />
      <label className="small muted" htmlFor="cert-name">
        Name auf der Urkunde
      </label>
      <div className="search">
        <input id="cert-name" value={name} maxLength={28} placeholder="Dein Name" onChange={(e) => updateSettings({ certName: e.target.value })} />
      </div>
      <button className="btn btn-primary btn-block" onClick={() => void save()}>
        <Icon name="star" size={18} /> Als Bild speichern
      </button>
      {msg && (
        <p className="small muted" role="status">
          {msg}
        </p>
      )}
    </>
  );
}
