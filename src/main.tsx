import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';
import './look.css';
import { isNativeApp, setupNative } from './lib/native';
import { initSync } from './lib/sync';
import { setupReminders } from './lib/reminder';
import { setupUpdates } from './lib/update';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

setupNative();
setupReminders();
initSync();
setupUpdates();

// In der Android-App liegen alle Dateien lokal – kein Service Worker nötig
if ('serviceWorker' in navigator && !isNativeApp && !('hanziDesktop' in window)) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      window.dispatchEvent(new Event('hanzi-offline-ready'));
    },
  });
}

// Den Browser bitten, die Lerndaten dauerhaft zu speichern
navigator.storage?.persist?.().catch(() => undefined);
