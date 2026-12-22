import { useSyncExternalStore } from 'react';
import { registerPlugin, type PluginListenerHandle } from '@capacitor/core';
import { getState, saveNow } from './store';
import { isNativeApp } from './native';

/**
 * Hinweis auf neue Versionen und Updater für Android und Desktop.
 * Gesucht wird höchstens einmal am Tag und nur, wenn der Schalter an ist. Laden und Installieren passiert erst auf
 * Knopfdruck. Signatur und Prüfsumme prüft die Hülle (UpdatePlugin.java, updater.rs), nicht die Oberfläche.
 */

export const RELEASES_URL = 'https://github.com/butztill/MandarinApp/releases/latest';

export interface AppInfo {
  /** Build-Nummer, 0 = selbst gebaut */
  build: number;
  version: string;
  /** Paketart, z. B. „arch-kompakt“; null, wenn sich die Installation nicht selbst erneuern kann */
  target: string | null;
}

export interface AppUpdate {
  build: number;
  version: string;
  size: number;
}

interface Shell {
  info(): Promise<AppInfo>;
  check(): Promise<AppUpdate | null>;
  download(): Promise<AppUpdate>;
  install(): Promise<{ needsPermission?: boolean } | null>;
}

interface AndroidPlugin {
  info(): Promise<AppInfo>;
  check(): Promise<{ update?: AppUpdate }>;
  download(): Promise<AppUpdate>;
  install(): Promise<{ needsPermission?: boolean }>;
  addListener(event: 'progress', cb: (e: { share: number }) => void): Promise<PluginListenerHandle>;
}

function findShell(): Shell | undefined {
  if (isNativeApp) {
    const android = registerPlugin<AndroidPlugin>('HanziUpdate');
    void android.addListener('progress', (e) => set({ progress: e.share }));
    return {
      info: () => android.info(),
      check: async () => (await android.check()).update ?? null,
      download: () => android.download(),
      install: () => android.install(),
    };
  }
  const desktop = (window as unknown as { hanziDesktop?: { update?: Shell } }).hanziDesktop?.update;
  if (desktop) window.addEventListener('hanzi-update-progress', (e) => set({ progress: (e as CustomEvent<number>).detail }));
  return desktop;
}

export interface UpdateState {
  info: AppInfo | null;
  phase: 'idle' | 'checking' | 'loading' | 'ready' | 'installing';
  update: AppUpdate | null;
  /** 0..1 beim Laden */
  progress: number;
  /** Fehler oder Hinweis zum letzten Schritt */
  message: string;
  /** letzte erfolgreiche Suche (ms) */
  checked: number;
  snoozeUntil: number;
}

const KEY = 'hanzi-weg-update';
const HOUR = 3600000;
const CHECK_EVERY = 20 * HOUR;
const SNOOZE = 3 * 24 * HOUR;

let state: UpdateState = { info: null, phase: 'idle', update: null, progress: 0, message: '', checked: 0, snoozeUntil: 0 };
let shell: Shell | undefined;
let lastTry = 0;
const listeners = new Set<() => void>();

function set(patch: Partial<UpdateState>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

/** Gehört zu diesem Gerät, deshalb nicht im Lernstand (der wird synchronisiert) */
function remember() {
  const { checked, snoozeUntil, update } = state;
  localStorage.setItem(KEY, JSON.stringify({ checked, snoozeUntil, update }));
}

export function getUpdateState() {
  return state;
}

export function useUpdate(): UpdateState {
  return useSyncExternalStore((l) => {
    listeners.add(l);
    return () => listeners.delete(l);
  }, getUpdateState);
}

const text = (e: unknown) => (typeof e === 'string' ? e : (e as Error)?.message || 'Unbekannter Fehler');

export async function checkForUpdate(): Promise<void> {
  if (!shell || !state.info?.build || state.phase !== 'idle') return;
  lastTry = Date.now();
  set({ phase: 'checking', message: '' });
  try {
    set({ phase: 'idle', update: await shell.check(), checked: Date.now() });
    remember();
  } catch (e) {
    set({ phase: 'idle', message: text(e) });
  }
}

export async function downloadUpdate(): Promise<void> {
  if (!shell || state.phase !== 'idle') return;
  set({ phase: 'loading', progress: 0, message: '' });
  try {
    set({ update: await shell.download(), phase: 'ready' });
  } catch (e) {
    set({ phase: 'idle', message: text(e) });
  }
}

export async function installUpdate(): Promise<void> {
  if (!shell || state.phase !== 'ready') return;
  // Die App startet gleich neu: den Lernstand vorher sichern
  saveNow();
  set({ phase: 'installing', message: '' });
  try {
    const res = await shell.install();
    if (res?.needsPermission) set({ phase: 'ready', message: 'Erlaube Hànzì Weg, Apps zu installieren. Komm dann zurück und tippe noch einmal auf „Installieren“.' });
    // Android fragt jetzt selbst nach; wer dort abbricht, soll es noch einmal versuchen können
    else if (isNativeApp) set({ phase: 'ready' });
  } catch (e) {
    set({ phase: 'ready', message: text(e) });
  }
}

export function snoozeUpdate() {
  set({ snoozeUntil: Date.now() + SNOOZE });
  remember();
}

function autoCheck() {
  const now = Date.now();
  if (document.hidden || !getState().settings.updateCheck || now - state.checked < CHECK_EVERY || now - lastTry < HOUR) return;
  void checkForUpdate().then(() => {
    // Ohne Netz still bleiben, die App funktioniert ja offline
    if (state.phase === 'idle') set({ message: '' });
  });
}

/** Beim Start: gemerkten Stand laden und, wenn eingeschaltet, einmal am Tag nachsehen */
export async function setupUpdates(using: Shell | undefined = findShell()): Promise<void> {
  shell = using;
  if (!shell) return;
  try {
    const info = await shell.info();
    const saved = JSON.parse(localStorage.getItem(KEY) || '{}') as Partial<UpdateState>;
    // Nach dem Update ist der gemerkte Hinweis erledigt
    const update = saved.update && saved.update.build > info.build ? saved.update : null;
    set({ info, update, checked: saved.checked || 0, snoozeUntil: saved.snoozeUntil || 0 });
  } catch {
    return;
  }
  autoCheck();
  document.addEventListener('visibilitychange', autoCheck);
}
