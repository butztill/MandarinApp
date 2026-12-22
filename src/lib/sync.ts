/**
 * Synchronisierung des Lernstands über einen privaten GitHub-Gist.
 *
 * Jedes Gerät führt eine 3-Wege-Zusammenführung durch:
 *   base   = Stand, der beim letzten Sync auf beiden Seiten gleich war
 *   local  = aktueller Stand auf diesem Gerät
 *   remote = Stand im Gist (enthält Änderungen anderer Geräte)
 * So gehen weder Fortschritte verloren, die offline auf zwei Geräten entstanden sind,
 * noch tauchen gelöschte Einträge (z. B. erledigte Fehler) wieder auf.
 */
import { getState, setState, subscribe, type AppState } from './store';

const CFG_KEY = 'hanzi-weg-sync';
const BASE_KEY = 'hanzi-weg-sync-base';
const FILE = 'hanzi-weg-sync.json';
const API = 'https://api.github.com';

export interface SyncConfig {
  token: string;
  gistId: string;
  login?: string;
  lastSync?: number;
  lastError?: string;
  device: string;
}

/** Synchronisierte Daten: alles außer gerätespezifischen Einstellungen */
type SyncData = Omit<AppState, 'settings' | 'listenPausedUntil' | 'speakPausedUntil'>;

// ---------------------------------------------------------------------------
// Konfiguration (bewusst NICHT im AppState, damit der Token nie in Sicherungsdateien landet)

function readJson<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function writeJson(key: string, v: unknown) {
  try {
    if (v === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* Speicher voll / gesperrt */
  }
}

let cfg: SyncConfig | null = readJson<SyncConfig>(CFG_KEY);
let status: 'idle' | 'syncing' | 'error' | 'ok' = cfg?.lastError ? 'error' : 'idle';
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function onSyncChange(l: () => void) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}
export function syncInfo() {
  return { cfg, status };
}
function saveCfg(patch: Partial<SyncConfig> | null) {
  cfg = patch === null ? null : ({ ...(cfg || { device: deviceName() }), ...patch } as SyncConfig);
  writeJson(CFG_KEY, cfg);
  emit();
}

function deviceName() {
  const ua = typeof navigator !== 'undefined' ? navigator.userAgent : '';
  if (/Android/i.test(ua)) return 'Android';
  if (/Linux/i.test(ua)) return 'Linux';
  if (/Windows/i.test(ua)) return 'Windows';
  if (/Mac/i.test(ua)) return 'Mac';
  return 'Gerät';
}

/** Nach Zurücksetzen/Import: Basis vergessen → nächster Sync vereinigt statt zu löschen */
export function forgetSyncBase() {
  writeJson(BASE_KEY, null);
}

// ---------------------------------------------------------------------------
// GitHub-API

async function gh<T>(path: string, init: RequestInit = {}, token = cfg?.token): Promise<T> {
  const res = await fetch(API + path, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (res.status === 401) throw new Error('Token ungültig oder abgelaufen');
  if (res.status === 403 || res.status === 404) {
    const scopes = res.headers.get('x-oauth-scopes');
    if (scopes !== null && !scopes.split(/,\s*/).includes('gist')) throw new Error('Dem Token fehlt die Berechtigung „gist“');
    throw new Error(res.status === 404 ? 'Gist nicht gefunden' : 'Zugriff verweigert (Berechtigung „gist“ nötig)');
  }
  if (!res.ok) throw new Error(`GitHub antwortet mit Fehler ${res.status}`);
  return (await res.json()) as T;
}

interface GistFile {
  content?: string;
  truncated?: boolean;
  raw_url?: string;
}
interface Gist {
  id: string;
  files: Record<string, GistFile>;
  description?: string;
}

async function readGist(id: string): Promise<SyncData | null> {
  const g = await gh<Gist>(`/gists/${id}`);
  const f = g.files[FILE];
  if (!f) return null;
  let text = f.content || '';
  if (f.truncated && f.raw_url) text = await (await fetch(f.raw_url, { cache: 'no-store' })).text();
  if (!text.trim()) return null;
  const parsed = JSON.parse(text) as { data?: SyncData };
  return parsed.data || null;
}

async function writeGist(id: string, data: SyncData) {
  const content = JSON.stringify({ app: 'hanzi-weg', format: 1, updated: new Date().toISOString(), device: cfg?.device, data });
  await gh(`/gists/${id}`, { method: 'PATCH', body: JSON.stringify({ files: { [FILE]: { content } } }) });
}

/** Mit einem Token verbinden: vorhandenen Sync-Gist suchen oder neu anlegen */
export async function connect(token: string): Promise<void> {
  token = token.trim();
  if (!token) throw new Error('Bitte einen Token eingeben');
  const user = await gh<{ login: string }>('/user', {}, token);
  let gistId = '';
  for (let page = 1; page <= 10 && !gistId; page++) {
    const list = await gh<Gist[]>(`/gists?per_page=100&page=${page}`, {}, token);
    const hit = list.find((g) => g.files && FILE in g.files);
    if (hit) gistId = hit.id;
    if (list.length < 100) break;
  }
  if (!gistId) {
    const created = await gh<Gist>(
      '/gists',
      {
        method: 'POST',
        body: JSON.stringify({
          description: 'Hànzì Weg – Lernfortschritt (automatische Synchronisierung)',
          public: false,
          files: { [FILE]: { content: '{}' } },
        }),
      },
      token,
    );
    gistId = created.id;
  }
  forgetSyncBase();
  saveCfg({ token, gistId, login: user.login, lastError: undefined, device: deviceName() });
  await syncNow();
}

export function disconnect() {
  saveCfg(null);
  forgetSyncBase();
  status = 'idle';
  emit();
}

// ---------------------------------------------------------------------------
// Zusammenführen

type Rec<T> = Record<string, T>;

/** 3-Wege-Merge für Maps: gelöscht ist gelöscht, sonst gewinnt `pick` */
function mergeMap<T>(base: Rec<T> | undefined, a: Rec<T> | undefined, b: Rec<T> | undefined, pick: (x: T, y: T) => T): Rec<T> {
  a = a || {};
  b = b || {};
  const out: Rec<T> = {};
  for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const inA = k in a;
    const inB = k in b;
    if (inA && inB) out[k] = pick(a[k], b[k]);
    else if (base && k in base) continue; // auf einer Seite gelöscht
    else out[k] = inA ? a[k] : b[k];
  }
  return out;
}

/** Zähler: Zuwächse beider Seiten seit der Basis addieren */
function mergeCount(base: number | undefined, a: number, b: number): number {
  a = a || 0;
  b = b || 0;
  if (base === undefined) return Math.max(a, b);
  return Math.max(0, b + (a - base));
}

const newer = <T extends { last?: number }>(x: T, y: T) => ((y.last || 0) > (x.last || 0) ? y : x);
const minNum = (x: number, y: number) => Math.min(x, y);
const maxNum = (x: number, y: number) => Math.max(x, y);
const newerAt = <T extends { at: number }>(x: T, y: T) => (y.at > x.at ? y : x);

export function toSyncData(s: AppState): SyncData {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { settings, listenPausedUntil, speakPausedUntil, ...rest } = s;
  return rest;
}

export function mergeData(base: SyncData | null, a: SyncData, b: SyncData): SyncData {
  const bs = base || undefined;
  const daily: Rec<number> = {};
  for (const d of new Set([...Object.keys(a.daily || {}), ...Object.keys(b.daily || {})])) daily[d] = mergeCount(bs ? bs.daily?.[d] ?? 0 : undefined, a.daily?.[d] || 0, b.daily?.[d] || 0);
  const statKeys = ['answers', 'correct', 'seconds', 'sessions'] as const;
  const stats = { ...a.stats };
  for (const k of statKeys) stats[k] = mergeCount(bs ? bs.stats?.[k] ?? 0 : undefined, a.stats?.[k] || 0, b.stats?.[k] || 0);
  const streak = (a.streak?.lastDay || '') >= (b.streak?.lastDay || '') ? { ...a.streak } : { ...b.streak };
  streak.best = Math.max(a.streak?.best || 0, b.streak?.best || 0, streak.current);
  const today = a.today?.day === b.today?.day
    ? { day: a.today.day, review: a.today.review || b.today.review, lesson: a.today.lesson || b.today.lesson, story: a.today.story || b.today.story }
    : (a.today?.day || '') > (b.today?.day || '') ? a.today : b.today;
  return {
    ...a,
    version: Math.max(a.version || 1, b.version || 1),
    createdAt: Math.min(a.createdAt || Date.now(), b.createdAt || Date.now()),
    lessons: mergeMap(bs?.lessons, a.lessons, b.lessons, (x, y) => ({
      done: x.done || y.done,
      best: Math.max(x.best, y.best),
      count: Math.max(x.count, y.count),
      last: Math.max(x.last, y.last),
    })),
    srs: mergeMap(bs?.srs, a.srs, b.srs, (x, y) => (y.last > x.last || (y.last === x.last && y.reps > x.reps) ? y : x)),
    xp: mergeCount(bs?.xp, a.xp, b.xp),
    daily,
    streak,
    stats,
    achievements: mergeMap(undefined, a.achievements, b.achievements, minNum),
    readDialogues: mergeMap(undefined, a.readDialogues, b.readDialogues, maxNum),
    seenGrammar: mergeMap(undefined, a.seenGrammar, b.seenGrammar, maxNum),
    readStories: mergeMap(undefined, a.readStories, b.readStories, maxNum),
    favorites: mergeMap(bs?.favorites, a.favorites, b.favorites, maxNum),
    mistakes: mergeMap(bs?.mistakes, a.mistakes, b.mistakes, newer),
    exams: mergeMap(undefined, a.exams, b.exams, (x, y) => ({
      ...(y.date > x.date ? y : x),
      best: Math.max(x.best, y.best),
      passed: x.passed || y.passed,
      ...(x.passedAt || y.passedAt ? { passedAt: Math.min(x.passedAt || Infinity, y.passedAt || Infinity) } : {}),
    })),
    today,
    seenTips: mergeMap(undefined, a.seenTips, b.seenTips, minNum),
    seenGloss: mergeMap(undefined, a.seenGloss, b.seenGloss, (x) => x),
    seenChars: mergeMap(undefined, a.seenChars, b.seenChars, (x) => x),
    written: mergeMap(undefined, a.written, b.written, maxNum),
    lensTexts: mergeMap(bs?.lensTexts, a.lensTexts, b.lensTexts, newerAt),
    duels: mergeMap(bs?.duels, a.duels, b.duels, (x, y) => ({ ...x, ...y, me: x.me || y.me, them: newerAt(x, y).them || x.them || y.them, at: Math.max(x.at, y.at) })),
    revlog: mergeLog(a.revlog, b.revlog),
    confusions: mergeMap(undefined, a.confusions, b.confusions, (x, y) => mergeMap(undefined, x, y, maxNum)),
    notes: mergeMap(bs?.notes, a.notes, b.notes, (x, y) => (y.length > x.length ? y : x)),
    migrations: { ...(b.migrations || {}), ...(a.migrations || {}) },
  };
}

/** Bewertungsverläufe beider Geräte zusammenführen (ohne Doppelte, nach Zeit, höchstens 4000) */
function mergeLog(a: AppState['revlog'], b: AppState['revlog']): AppState['revlog'] {
  if (!a?.length) return b;
  if (!b?.length) return a;
  const seen = new Set<string>();
  const out = [...a, ...b].filter((e) => {
    const k = e[0] + '|' + e[1];
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
  return out.sort((x, y) => x[0] - y[0]).slice(-4000);
}

// ---------------------------------------------------------------------------
// Ablauf

let running: Promise<void> | null = null;
let again = false;

export function syncNow(): Promise<void> {
  if (!cfg?.token || !cfg.gistId) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    status = 'syncing';
    emit();
    try {
      const remote = await readGist(cfg!.gistId);
      const base = readJson<SyncData>(BASE_KEY);
      let merged: SyncData | null = null;
      setState((s) => {
        const local = toSyncData(s);
        merged = remote ? mergeData(base, local, remote) : local;
        return { ...s, ...merged };
      });
      await writeGist(cfg!.gistId, merged!);
      writeJson(BASE_KEY, merged);
      status = 'ok';
      saveCfg({ lastSync: Date.now(), lastError: undefined });
    } catch (e) {
      status = 'error';
      saveCfg({ lastError: e instanceof Error ? e.message : String(e) });
    } finally {
      running = null;
      if (again) {
        again = false;
        void syncNow();
      }
    }
  })();
  return running;
}

let timer: ReturnType<typeof setTimeout> | undefined;
let lastSeen: AppState | null = null;

/** Automatisch synchronisieren: beim Start, beim Zurückkehren in die App und kurz nach Änderungen */
export function initSync() {
  if (typeof window === 'undefined') return;
  const soon = (ms: number) => {
    if (!cfg?.token) return;
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), ms);
  };
  soon(1500);
  lastSeen = getState();
  subscribe(() => {
    const s = getState();
    if (s === lastSeen) return;
    lastSeen = s;
    if (!running) soon(20000);
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') soon(500);
    else if (cfg?.token) void syncNow(); // beim Verlassen sofort hochladen
  });
  window.addEventListener('online', () => soon(500));
}
