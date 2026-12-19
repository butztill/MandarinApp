import { useEffect, useState } from 'react';
import { connect, disconnect, onSyncChange, syncInfo, syncNow } from '../lib/sync';
import { openExternal } from '../lib/native';

const TOKEN_URL = 'https://github.com/settings/tokens/new?scopes=gist&description=H%C3%A0nz%C3%AC%20Weg%20Sync';

function ago(t?: number) {
  if (!t) return 'noch nie';
  const s = Math.round((Date.now() - t) / 1000);
  if (s < 60) return 'gerade eben';
  if (s < 3600) return `vor ${Math.round(s / 60)} Min.`;
  if (s < 86400) return `vor ${Math.round(s / 3600)} Std.`;
  return new Date(t).toLocaleString('de-DE');
}

export function SyncCard() {
  const [info, setInfo] = useState(syncInfo());
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  useEffect(() => onSyncChange(() => setInfo({ ...syncInfo() })), []);
  const { cfg, status } = info;

  if (cfg?.token) {
    return (
      <div className="card">
        <h3>Synchronisierung</h3>
        <p className="small">
          Verbunden mit GitHub{cfg.login ? <> als <strong>{cfg.login}</strong></> : null}. Dein Fortschritt wird automatisch mit deinen anderen Geräten abgeglichen.
        </p>
        <p className="small muted">
          {status === 'syncing' ? 'Synchronisiere …' : `Zuletzt synchronisiert: ${ago(cfg.lastSync)}`}
        </p>
        {status === 'error' && cfg.lastError && <p className="small sync-error">⚠️ {cfg.lastError}</p>}
        <div className="row gap wrap">
          <button className="btn btn-sm" disabled={status === 'syncing'} onClick={() => void syncNow()}>
            Jetzt synchronisieren
          </button>
          <button className="btn btn-sm" onClick={() => disconnect()}>
            Trennen
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <h3>Synchronisierung</h3>
      <p className="small">
        Nutze die App auf Handy und PC mit demselben Fortschritt. Gespeichert wird in einem <strong>privaten Gist</strong> in deinem GitHub-Konto. Das musst du nur einmal pro Gerät einrichten:
      </p>
      <ol className="small sync-steps">
        <li>
          <button className="link-btn" onClick={() => openExternal(TOKEN_URL)}>
            Token bei GitHub erstellen
          </button>{' '}
          (Häkchen „gist“ ist schon gesetzt, Ablaufdatum z. B. „No expiration“) und auf „Generate token“ tippen.
        </li>
        <li>Den Token (beginnt mit „ghp_“) kopieren und hier einfügen. Auf dem zweiten Gerät denselben Token verwenden.</li>
      </ol>
      <div className="row gap">
        <input
          className="text-input sync-input"
          type="password"
          autoComplete="off"
          placeholder="ghp_…"
          value={token}
          onChange={(e) => setToken(e.target.value)}
        />
        <button
          className="btn btn-sm btn-primary"
          disabled={busy || !token.trim()}
          onClick={async () => {
            setBusy(true);
            setErr('');
            try {
              await connect(token);
              setToken('');
            } catch (e) {
              setErr((e as Error).message === 'Failed to fetch' ? 'Keine Internetverbindung' : (e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? '…' : 'Verbinden'}
        </button>
      </div>
      {err && <p className="small sync-error">⚠️ {err}</p>}
      <p className="tiny muted">Der Token bleibt nur auf diesem Gerät und landet nicht in Sicherungsdateien. Er erlaubt nur den Zugriff auf deine Gists.</p>
    </div>
  );
}
