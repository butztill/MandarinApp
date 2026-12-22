import { Coin } from '../components/Tokens';
import { steadyNewPerDay } from '../lib/today';
import { enableReminders, remindersAvailable, scheduleReminders } from '../lib/reminder';
import { useEffect, useRef, useState } from 'react';
import { LEVELS } from '../data';
import { useAppState, dayKey, updateSettings, exportState, importState, resetState, setState, useSettings, type Settings } from '../lib/store';
import { wordsLearnedByLevel, unitComplete } from '../lib/progress';
import { ACHIEVEMENTS } from '../lib/achievements';
import { navigate, back } from '../lib/router';
import { Header, Icon, Ring, ProgressBar, Modal } from '../components/common';
import { chineseVoices, onVoicesChanged, speak, ttsSupported, isNative, isDesktop, openVoiceInstall, reloadVoices, nativeChineseSupported } from '../lib/tts';
import { saveTextFile } from '../lib/native';
import { SyncCard } from '../components/SyncCard';
import { forgetSyncBase, syncInfo } from '../lib/sync';
import { getUnit } from '../data';

/** Tagesziel in XP, bevor es in Minuten gemessen wurde */
const OLD_XP_GOAL = 30;

export function ProfileScreen() {
  const s = useAppState((st) => st);
  const byLvl = wordsLearnedByLevel(s);
  const goal = s.settings.minutesPerDay;
  const today = Math.floor((s.dailySec?.[dayKey()] || 0) / 60);
  const learned = Object.keys(s.srs).length;
  const acc = s.stats.answers ? Math.round((s.stats.correct / s.stats.answers) * 100) : 0;
  const minutes = Math.round(s.stats.seconds / 60);

  // Aktivität der letzten 15 Wochen
  const weeks = 15;
  const days: { key: string; share: number; future: boolean }[] = [];
  const now = new Date();
  const startDay = new Date(now);
  startDay.setDate(now.getDate() - ((now.getDay() + 6) % 7) - (weeks - 1) * 7);
  for (let i = 0; i < weeks * 7; i++) {
    const d = new Date(startDay);
    d.setDate(startDay.getDate() + i);
    const k = dayKey(d);
    // Tage vor der Zeitmessung haben nur XP
    const sec = s.dailySec?.[k];
    days.push({ key: k, share: sec !== undefined ? sec / 60 / goal : (s.daily[k] || 0) / OLD_XP_GOAL, future: d > now });
  }
  const levelEst = (() => {
    const done = LEVELS.filter((l) => l.units.every((u) => unitComplete(s, getUnit(u)!))).length;
    return ['Anfänger', 'HSK 1 · A1', 'HSK 2 · A1+', 'HSK 3 · A2', 'HSK 4 · B1'][done];
  })();

  return (
    <div className="screen">
      <header className="home-head">
        <h1 className="screen-title">Profil</h1>
        <button className="icon-btn" onClick={() => navigate('/settings')} aria-label="Einstellungen">
          <Icon name="gear" />
        </button>
      </header>

      <div className="profile-top card">
        <Ring value={today / goal} size={92} stroke={9}>
          <div className="center">
            <div className="ring-big">{today}</div>
            <div className="tiny muted">/ {goal} Min</div>
          </div>
        </Ring>
        <div className="profile-stats">
          <div className="pstat">
            <Icon name="flame" size={20} /> <strong>{s.streak.current}</strong> <span className="muted small">Tage Serie (Rekord {s.streak.best})</span>
          </div>
          <div className="pstat">
            <Icon name="bolt" size={20} /> <strong>{s.xp}</strong> <span className="muted small">XP gesamt</span>
          </div>
          <div className="pstat">
            <Icon name="book" size={20} /> <strong>{learned}</strong> <span className="muted small">Wörter gelernt</span>
          </div>
          <div className="pstat">
            <Icon name="target" size={20} /> <strong>{acc} %</strong> <span className="muted small">Treffer · {minutes} min gelernt</span>
          </div>
        </div>
      </div>
      <div className="card">
        <div className="row between">
          <h3>Dein Niveau</h3>
          <span className="tag">{levelEst}</span>
        </div>
        {LEVELS.map((l) => {
          const r = byLvl[l.level];
          return (
            <div key={l.level} className="lvl-progress">
              <div className="row between small">
                <span>
                  <strong style={{ color: l.color }}>{l.title}</strong> <span className="muted">{l.subtitle}</span>
                </span>
                <span className="muted">
                  {r.learned}/{r.total} · {r.mastered} sicher
                </span>
              </div>
              <ProgressBar value={r.learned / r.total} color={l.color} />
            </div>
          );
        })}
      </div>

      <div className="card">
        <h3>Aktivität</h3>
        <div className="heatmap" style={{ gridTemplateColumns: `repeat(${weeks}, 1fr)` }}>
          {Array.from({ length: weeks }).map((_, w) => (
            <div key={w} className="hm-col">
              {days.slice(w * 7, w * 7 + 7).map((d) => (
                <div
                  key={d.key}
                  className={`hm-cell ${d.future ? 'future' : ''} ${d.share >= 1 ? 'l3' : d.share >= 0.5 ? 'l2' : d.share > 0 ? 'l1' : ''}`}
                  title={`${d.key}: ${Math.round(Math.min(1, d.share) * 100)} % vom Tagesziel`}
                />
              ))}
            </div>
          ))}
        </div>
        <div className="tiny muted">Letzte {weeks} Wochen · dunkler = Tagesziel erreicht</div>
      </div>

      <div className="card">
        <h3>Erfolge ({Object.keys(s.achievements).length}/{ACHIEVEMENTS.length})</h3>
        <div className="ach-grid">
          {ACHIEVEMENTS.map((a) => {
            const got = s.achievements[a.id];
            return (
              <div key={a.id} className={`ach ${got ? 'got' : ''}`} title={a.desc}>
                <Coin c={a.icon} off={!got} />
                <span className="ach-title">{a.title}</span>
                <span className="tiny muted">{a.desc}</span>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function Toggle({ label, desc, value, onChange }: { label: string; desc?: string; value: boolean; onChange: (v: boolean) => void }) {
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

function ReminderCard() {
  const st = useSettings();
  const [denied, setDenied] = useState(false);
  return (
    <div className="card">
      <h3>Wort des Tages</h3>
      <Toggle
        label="Tägliche Erinnerung"
        desc="Eine Benachrichtigung zeigt ein fälliges Wort. Erst überlegen, dann antippen zum Auflösen."
        value={st.reminder}
        onChange={async (v) => {
          if (v) setDenied(!(await enableReminders(st.reminderHour)));
          else {
            updateSettings({ reminder: false });
            await scheduleReminders();
          }
        }}
      />
      {st.reminder && (
        <div className="seg seg-wide">
          {[8, 12, 18, 20].map((h) => (
            <button key={h} className={st.reminderHour === h ? 'on' : ''} onClick={() => void enableReminders(h)}>
              {h} Uhr
            </button>
          ))}
        </div>
      )}
      {denied && <p className="warn small">Benachrichtigungen sind für die App ausgeschaltet. Erlaube sie in den Android-Einstellungen unter Apps → Hànzì Weg.</p>}
    </div>
  );
}

export function SettingsScreen() {
  const st = useSettings();
  const listenPaused = useAppState((x) => x.listenPausedUntil || 0);
  const [voices, setVoices] = useState(chineseVoices());
  const [confirmReset, setConfirmReset] = useState(false);
  const [msg, setMsg] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [zhOk, setZhOk] = useState<boolean | null>(null);
  useEffect(() => {
    void nativeChineseSupported().then(setZhOk);
  }, []);
  useEffect(() => onVoicesChanged(() => setVoices(chineseVoices())), []);
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
  }, []);
  const set = (p: Partial<Settings>) => updateSettings(p);
  const offlineVoice = voices.some((v) => v.localService);

  const download = async () => {
    try {
      setMsg(await saveTextFile(`hanzi-weg-sicherung-${dayKey()}.json`, exportState()));
    } catch (e) {
      setMsg('Speichern fehlgeschlagen: ' + (e as Error).message);
    }
  };

  return (
    <div className="screen">
      <Header title="Einstellungen" onBack={() => back('/profile')} />

      <div className="card">
        <h3>Tagesziel</h3>
        <div className="seg seg-wide">
          {[5, 10, 15, 20, 30, 45, 60].map((m) => (
            <button key={m} className={st.minutesPerDay === m ? 'on' : ''} onClick={() => set({ minutesPerDay: m })}>
              {m}
            </button>
          ))}
        </div>
        <p className="tiny muted">
          Minuten pro Tag. Der Heute-Knopf teilt die Zeit auf: erst Wiederholungen, dann so viele neue Wörter, wie auf Dauer hineinpassen. Bei {st.minutesPerDay} Minuten sind das
          etwa {steadyNewPerDay(st.minutesPerDay)} neue Wörter am Tag. Mehr geht immer, aber jedes neue Wort bringt in den Wochen danach Wiederholungen mit.
        </p>
      </div>

      {remindersAvailable && <ReminderCard />}

      <div className="card">
        <h3>Sprachausgabe</h3>
        {!ttsSupported && <p className="warn small">Dein Browser unterstützt keine Sprachausgabe.</p>}
        {isNative && zhOk === false && (
          <p className="warn small">Auf diesem Handy ist noch keine chinesische Stimme installiert. Tippe auf „Stimme installieren“ und lade „Chinesisch (China)“ herunter.</p>
        )}
        {isNative && (
          <div className="row gap wrap">
            <button className="btn btn-sm" onClick={() => void openVoiceInstall()}>
              Stimme installieren
            </button>
            <button className="btn btn-sm" onClick={() => { reloadVoices(); void nativeChineseSupported().then(setZhOk); }}>
              Erneut prüfen
            </button>
          </div>
        )}
        {isDesktop && <p className="small muted">Eingebaute Offline-Stimme (Mandarin, Sprecherin „Baker“) – keine Installation nötig.</p>}
        {!isNative && !isDesktop && ttsSupported && voices.length === 0 && (
          <p className="warn small">
            Keine chinesische Stimme gefunden. Installiere eine chinesische (Mandarin) Sprachausgabe in den Systemeinstellungen deines Geräts – z. B. Android: „Text-in-Sprache → Google → Sprachdaten installieren → Chinesisch (China)“, iPhone: „Bedienungshilfen → Gesprochene Inhalte → Stimmen → Chinesisch“.
          </p>
        )}
        {voices.length > 0 && (
          <label className="setting">
            <span className="setting-label">Stimme</span>
            <select value={st.voiceURI} onChange={(e) => set({ voiceURI: e.target.value })}>
              <option value="">Automatisch</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang}){v.localService ? ' · offline' : ' · online'}
                </option>
              ))}
            </select>
          </label>
        )}
        {!isNative && !isDesktop && voices.length > 0 && !offlineVoice && <p className="tiny warn">Hinweis: Die gefundenen Stimmen sind evtl. nur online verfügbar. Für Offline-Nutzung eine Stimme im Gerät installieren.</p>}
        <label className="setting">
          <span className="setting-label">Geschwindigkeit</span>
          <input type="range" min={0.5} max={1.2} step={0.05} value={st.rate} onChange={(e) => set({ rate: Number(e.target.value) })} />
          <span className="tiny">{Math.round(st.rate * 100)} %</span>
        </label>
        <button className="btn btn-sm" onClick={() => void speak('你好！欢迎学习汉语。')}>
          <Icon name="speaker" size={16} /> Testen: 你好！欢迎学习汉语。
        </button>
        <Toggle label="Automatisch vorlesen" desc="Wörter und Sätze beim Anzeigen abspielen" value={st.autoplay} onChange={(v) => set({ autoplay: v })} />
      </div>

      <div className="card">
        <h3>Lernen</h3>
        <Toggle label="Pinyin anzeigen" desc="In Texten und Beispielen. In Fragen erscheint es auf Antippen oder nach der Antwort" value={st.showPinyin} onChange={(v) => set({ showPinyin: v })} />
        <Toggle label="Hörübungen" desc="Aufgaben, bei denen du nur hörst" value={st.listeningExercises} onChange={(v) => set({ listeningExercises: v })} />
        {listenPaused > Date.now() && (
          <div className="row between small">
            <span className="muted">Hörübungen pausiert bis {new Date(listenPaused).toLocaleTimeString('de-DE', { hour: '2-digit', minute: '2-digit' })}</span>
            <button className="btn btn-sm" onClick={() => setState((x) => ({ ...x, listenPausedUntil: 0 }))}>
              Fortsetzen
            </button>
          </div>
        )}
        <Toggle label="Schreibübungen" desc="Schriftzeichen mit dem Finger nachschreiben" value={st.writingExercises} onChange={(v) => set({ writingExercises: v })} />
        <Toggle label="Sprechübungen" desc="Nachsprechen mit Aufnahme/Spracherkennung" value={st.speakingExercises} onChange={(v) => set({ speakingExercises: v })} />
        <Toggle label="Soundeffekte" value={st.sounds} onChange={(v) => set({ sounds: v })} />
        <div className="row between small setting">
          <span>
            <span className="setting-label">Erklärungen erneut zeigen</span>
            <span className="tiny muted block">Die „Kurz erklärt“-Karten vor jedem Aufgabentyp</span>
          </span>
          <button className="btn btn-sm" onClick={() => { setState((x) => ({ ...x, seenTips: {} })); setMsg('Erklärungen werden wieder angezeigt.'); }}>
            Zurücksetzen
          </button>
        </div>
      </div>

      <div className="card">
        <h3>Darstellung</h3>
        <div className="seg seg-wide">
          {(['system', 'light', 'dark'] as const).map((t) => (
            <button key={t} className={st.theme === t ? 'on' : ''} onClick={() => set({ theme: t })}>
              {{ system: 'System', light: 'Hell', dark: 'Dunkel' }[t]}
            </button>
          ))}
        </div>
      </div>

      <details className="fold">
        <summary>
          <span>
            <strong>Erweitert</strong>
            <span className="small muted block">Feinheiten beim Lernen, alle Einheiten freischalten</span>
          </span>
          <Icon name="chev" size={18} />
        </summary>
        <div className="card">
          <Toggle label="Lücken zwischen Wörtern" desc="In chinesischen Sätzen, werden mit jeder HSK-Stufe kleiner" value={st.wordGaps} onChange={(v) => set({ wordGaps: v })} />
          <Toggle label="Bausteine & Merkhilfen" desc="Bei neuen Wörtern zeigen, aus welchen Teilen die Zeichen bestehen" value={st.charHints} onChange={(v) => set({ charHints: v })} />
          <Toggle label="Erst raten" desc="Bei manchen neuen Wörtern zuerst die Bedeutung aus den Teilen erschließen" value={st.guessFirst} onChange={(v) => set({ guessFirst: v })} />
          <Toggle label="Laut nachsprechen" desc="Bei neuen Wörtern daran erinnern, sie einmal laut zu sagen" value={st.sayAloud} onChange={(v) => set({ sayAloud: v })} />
          <div className="setting">
            <span>
              <span className="setting-label">Wie viel willst du behalten?</span>
              <span className="tiny muted block">Höher heißt öfter wiederholen. Gilt ab der nächsten Wiederholung eines Wortes.</span>
            </span>
            <div className="seg">
              {[0.85, 0.9, 0.95].map((r) => (
                <button key={r} className={st.retention === r ? 'on' : ''} onClick={() => set({ retention: r })}>
                  {`${Math.round(r * 100)}\u00a0%`}
                </button>
              ))}
            </div>
          </div>
          <Toggle label="Schnell antworten" desc="Bei Auswahlaufgaben prüft schon das Antippen, richtige Antworten gehen von selbst weiter" value={st.quickAnswer !== false} onChange={(v) => set({ quickAnswer: v })} />
          {st.writingExercises && (
            <Toggle
              label="Aus dem Kopf schreiben"
              desc="Aus: immer mit Vorlage nachschreiben, der Fokus liegt aufs Wiedererkennen"
              value={st.writeFromMemory}
              onChange={(v) => set({ writeFromMemory: v })}
            />
          )}
          <Toggle label="Töne beim Pinyin-Tippen verlangen" desc="Aus: Silben ohne Töne zählen als richtig" value={st.toneInput === 'marks'} onChange={(v) => set({ toneInput: v ? 'marks' : 'free' })} />
          <Toggle label="Alle Einheiten freischalten" desc="Frei durch den Kurs springen" value={st.unlockAll} onChange={(v) => set({ unlockAll: v })} />
          <Toggle label="Gedächtnis-Himmel" desc="Gelernte Zeichen als Sterne auf der Startseite" value={st.homeSky !== false} onChange={(v) => set({ homeSky: v })} />
          <button className="list-row fold-link" onClick={() => navigate('/experiment')}>
            <span className="list-row-text">
              <strong>Was wirkt bei dir?</strong>
              <span className="tiny muted block">Lernmethoden im 30-Tage-Vergleich</span>
            </span>
            <Icon name="chev" size={18} />
          </button>
        </div>
      </details>

      <SyncCard />

      <div className="card">
        <h3>Daten & Offline</h3>
        <p className="small muted">
          Die App funktioniert vollständig offline. Dein Fortschritt wird auf diesem Gerät gespeichert{syncInfo().cfg ? ' und mit deinen anderen Geräten synchronisiert' : ''}.
          {persisted === false && !isNative && !isDesktop && ' Tipp: Installiere die App auf dem Startbildschirm, damit der Browser die Daten dauerhaft behält.'}
        </p>
        {persisted === false && !isNative && !isDesktop && navigator.storage?.persist && (
          <button className="btn btn-sm" onClick={() => navigator.storage.persist().then((p) => { setPersisted(p); setMsg(p ? 'Speicher ist jetzt dauerhaft.' : 'Der Browser hat abgelehnt – installiere die App.'); })}>
            Dauerhaften Speicher anfordern
          </button>
        )}
        <div className="row gap wrap">
          <button className="btn btn-sm" onClick={() => void download()}>
            Sicherung herunterladen
          </button>
          <button className="btn btn-sm" onClick={() => file.current?.click()}>
            Sicherung laden
          </button>
          <input
            ref={file}
            type="file"
            accept="application/json,.json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              try {
                importState(await f.text());
                forgetSyncBase();
                setMsg('Sicherung erfolgreich geladen');
              } catch (err) {
                setMsg('Fehler: ' + (err as Error).message);
              }
              e.target.value = '';
            }}
          />
          <button className="btn btn-sm btn-danger" onClick={() => setConfirmReset(true)}>
            Fortschritt zurücksetzen
          </button>
        </div>
        {msg && <p className="small">{msg}</p>}
      </div>

      <div className="card small muted">
        <h3>Über</h3>
        <p>Hànzì Weg · Kurs für HSK 1–4 (≈ A1–B1) mit {`>`}1200 Wörtern, Grammatik, Dialogen und Schreibtraining.</p>
        <p>
          Wortliste: „complete-hsk-vocabulary“ (MIT). Strichfolgen: Make Me a Hanzi / hanzi-writer-data (Arphic Public License). Pinyin-Hilfe: pinyin-pro.
        </p>
      </div>

      {confirmReset && (
        <Modal onClose={() => setConfirmReset(false)}>
          <h2>Alles zurücksetzen?</h2>
          <p>Lektionen, Wörter, XP und Erfolge werden gelöscht. Einstellungen bleiben erhalten. Das kann nicht rückgängig gemacht werden.{syncInfo().cfg ? ' Achtung: Die Synchronisierung ist verbunden – beim nächsten Abgleich wird der Stand deiner anderen Geräte wieder übernommen.' : ''}</p>
          <div className="modal-actions">
            <button className="btn" onClick={() => setConfirmReset(false)}>
              Abbrechen
            </button>
            <button
              className="btn btn-danger"
              onClick={() => {
                resetState();
                forgetSyncBase();
                setConfirmReset(false);
                setMsg('Fortschritt wurde zurückgesetzt.');
              }}
            >
              Zurücksetzen
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}
