import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);

if ('serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onOfflineReady() {
      window.dispatchEvent(new Event('hanzi-offline-ready'));
    },
  });
}

// Den Browser bitten, die Lerndaten dauerhaft zu speichern
navigator.storage?.persist?.().catch(() => undefined);
