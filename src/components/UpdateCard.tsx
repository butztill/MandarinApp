import { downloadUpdate, checkForUpdate, installUpdate, RELEASES_URL, snoozeUpdate, useUpdate } from '../lib/update';
import { updateSettings, useSettings } from '../lib/store';
import { openExternal } from '../lib/native';
import { ProgressBar, Toggle } from './common';

/** Text und Knöpfe für ein gefundenes Update; auf der Startseite und in den Einstellungen gleich */
function UpdateSteps({ onLater }: { onLater?: () => void }) {
  const { info, phase, update, progress, message } = useUpdate();
  if (!info || !update) return null;
  const mb = Math.max(1, Math.round(update.size / 1e6));
  const arch = info.target?.startsWith('arch');
  const restarts = info.target !== 'android';
  return (
    <div className="update">
      <strong>{phase === 'ready' ? `Version ${update.version} ist bereit` : `Version ${update.version} ist da`}</strong>
      <span className="small muted">
        {phase === 'loading' && `Wird geladen und geprüft, ${Math.round(progress * 100)} % von ${mb} MB`}
        {phase === 'ready' && `Signatur und Prüfsumme stimmen. ${restarts ? 'Zum Installieren startet die App neu.' : 'Android fragt beim Installieren noch einmal nach.'}${arch ? ' Das System fragt dafür nach deinem Passwort.' : ''}`}
        {phase === 'installing' && 'Wird installiert …'}
        {(phase === 'idle' || phase === 'checking') &&
          (info.target ? `Du hast ${info.version}. Dein Lernstand bleibt erhalten. Download: ${mb} MB.` : `Du hast ${info.version}. Diese Installation kann sich nicht selbst erneuern.`)}
      </span>
      {phase === 'loading' && <ProgressBar value={progress} />}
      {message && <span className="small update-msg">{message}</span>}
      {phase !== 'loading' && phase !== 'installing' && (
        <div className="row gap wrap">
          {phase === 'ready' ? (
            <button className="btn btn-sm btn-primary" onClick={() => void installUpdate()}>
              {restarts ? 'Installieren und neu starten' : 'Installieren'}
            </button>
          ) : (
            <button className="btn btn-sm btn-primary" onClick={() => (info.target ? void downloadUpdate() : openExternal(RELEASES_URL))}>
              {info.target ? 'Update' : 'Zur Download-Seite'}
            </button>
          )}
          {onLater && (
            <button className="btn btn-sm" onClick={onLater}>
              Später
            </button>
          )}
        </div>
      )}
    </div>
  );
}

/** Hinweis auf der Startseite */
export function UpdateBanner() {
  const on = useSettings().updateCheck;
  const { update, phase, snoozeUntil } = useUpdate();
  const busy = phase === 'loading' || phase === 'ready' || phase === 'installing';
  if (!update || (!busy && (!on || snoozeUntil > Date.now()))) return null;
  return (
    <div className="card">
      <UpdateSteps onLater={phase === 'idle' ? snoozeUpdate : undefined} />
    </div>
  );
}

/** Version, Schalter und Suche von Hand in den Einstellungen */
export function UpdateSettings() {
  const on = useSettings().updateCheck;
  const { info, phase, update, message, checked } = useUpdate();
  if (!info) return null;
  if (!info.build) return <p>Selbst gebaute Version, ohne Updates.</p>;
  return (
    <div className="update-settings">
      <Toggle
        label="Auf Updates hinweisen"
        desc="Fragt höchstens einmal am Tag bei GitHub nach. Geladen wird erst, wenn du auf „Update“ tippst."
        value={on}
        onChange={(v) => updateSettings({ updateCheck: v })}
      />
      {update ? (
        <UpdateSteps />
      ) : (
        <div className="row between">
          <span>
            Version {info.version}
            {message ? ` · ${message}` : checked ? ' · aktuell' : ''}
          </span>
          <button className="btn btn-sm" disabled={phase === 'checking'} onClick={() => void checkForUpdate()}>
            {phase === 'checking' ? 'Sucht …' : 'Jetzt suchen'}
          </button>
        </div>
      )}
    </div>
  );
}
