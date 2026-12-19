// Hànzì Weg – Desktop-Hülle (Electron) mit eingebauter Offline-Stimme
const { app, BrowserWindow, protocol, net, shell, ipcMain, session } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

const APP_DIR = path.join(__dirname, 'app');
const VOICE_DIR = app.isPackaged ? path.join(process.resourcesPath, 'voice') : path.join(__dirname, 'voice');

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } },
]);

if (!app.requestSingleInstanceLock()) app.quit();

// ---------- Sprachausgabe (sherpa-onnx, Matcha-TTS) ----------
let tts = null;
let ttsError = null;
function getTts() {
  if (tts || ttsError) return tts;
  try {
    const sherpa = require('sherpa-onnx-node');
    const v = (f) => path.join(VOICE_DIR, f);
    tts = new sherpa.OfflineTts({
      model: {
        matcha: {
          acousticModel: v('model-steps-3.onnx'),
          vocoder: v('vocos-22khz-univ.onnx'),
          lexicon: v('lexicon.txt'),
          tokens: v('tokens.txt'),
          dictDir: v('dict'),
        },
        numThreads: 2,
      },
      ruleFsts: ['phone.fst', 'date.fst', 'number.fst'].map(v).filter((f) => fs.existsSync(f)).join(','),
      maxNumSentences: 1,
    });
  } catch (e) {
    ttsError = String(e && e.message ? e.message : e);
    console.error('TTS nicht verfügbar:', ttsError);
  }
  return tts;
}

ipcMain.handle('tts', (_e, text, speed) => {
  const t = getTts();
  if (!t || typeof text !== 'string' || !text.trim()) return null;
  const audio = t.generate({ text: text.slice(0, 500), sid: 0, enableExternalBuffer: false, speed: Math.min(2, Math.max(0.3, Number(speed) || 1)) });
  return { samples: audio.samples, sampleRate: audio.sampleRate };
});
ipcMain.handle('tts-available', () => !!getTts());

// ---------- Fenster ----------
function createWindow() {
  const win = new BrowserWindow({
    width: 1100,
    height: 820,
    minWidth: 360,
    minHeight: 500,
    title: 'Hànzì Weg',
    icon: path.join(__dirname, 'icon.png'),
    autoHideMenuBar: true,
    backgroundColor: '#14120f',
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true },
  });
  win.removeMenu();
  // Links nach außen (z. B. GitHub-Token erstellen) im Standardbrowser öffnen
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) void shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('app://')) {
      e.preventDefault();
      if (/^https?:/.test(url)) void shell.openExternal(url);
    }
  });
  win.loadURL('app://hanzi/index.html');
}

app.on('second-instance', () => {
  const w = BrowserWindow.getAllWindows()[0];
  if (w) {
    if (w.isMinimized()) w.restore();
    w.focus();
  }
});

app.whenReady().then(() => {
  protocol.handle('app', (req) => {
    const u = new URL(req.url);
    let p = path.normalize(decodeURIComponent(u.pathname)).replace(/^([/\\])+/, '');
    let file = path.join(APP_DIR, p);
    if (!file.startsWith(APP_DIR) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(APP_DIR, 'index.html');
    return net.fetch(pathToFileURL(file).toString());
  });
  // Mikrofon für die Sprechübungen erlauben
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm === 'media' || perm === 'clipboard-sanitized-write'));
  createWindow();
  // Stimme im Hintergrund vorladen
  setTimeout(getTts, 300);
});

app.on('window-all-closed', () => app.quit());
