import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { LocalNotifications } from '@capacitor/local-notifications';
import { WORDS } from '../data';
import { getState, updateSettings } from './store';
import { dueWords, learnedWords } from './srs';
import { navigate } from './router';

/**
 * Tägliche Wort-Erinnerung (nur Android-App): Die Benachrichtigung zeigt ein Wort und fragt,
 * ob man es noch weiß. Erst überlegen, dann antippen: So wird schon der Blick aufs Handy zu einer kurzen Abfrage.
 * Weil Inhalte beim Planen feststehen, werden immer die nächsten 7 Tage im Voraus geplant und bei jedem Öffnen erneuert.
 */

export const remindersAvailable = Capacitor.isNativePlatform();

const BASE_ID = 7100;
const DAYS = 7;

function pickWords(n: number): string[] {
  const srs = getState().srs;
  const due = dueWords(Date.now() + DAYS * 86400000);
  const rest = learnedWords().filter((w) => !due.includes(w));
  // Fällige zuerst, dann die schwächsten
  rest.sort((a, b) => (srs[a].s ?? srs[a].ivl) - (srs[b].s ?? srs[b].ivl));
  return [...due, ...rest].slice(0, n);
}

export async function scheduleReminders(): Promise<void> {
  if (!remindersAvailable) return;
  const { reminder, reminderHour } = getState().settings;
  const pending = await LocalNotifications.getPending();
  const ours = pending.notifications.filter((n) => n.id >= BASE_ID && n.id < BASE_ID + DAYS);
  if (ours.length) await LocalNotifications.cancel({ notifications: ours.map((n) => ({ id: n.id })) });
  if (!reminder) return;

  const words = pickWords(DAYS);
  const now = new Date();
  const notifications = [];
  for (let d = 0; d < DAYS; d++) {
    const at = new Date(now);
    at.setDate(now.getDate() + d);
    at.setHours(reminderHour, 0, 0, 0);
    if (at.getTime() <= now.getTime() + 60000) continue;
    const id = words[d];
    const w = id ? WORDS[id] : undefined;
    notifications.push({
      id: BASE_ID + d,
      title: w ? `${w.h} – weißt du’s noch?` : 'Zeit für ein paar Minuten Chinesisch',
      body: w ? 'Erst kurz überlegen, dann antippen zum Auflösen.' : 'Eine kurze Lektion reicht schon für heute.',
      schedule: { at, allowWhileIdle: true },
      extra: w ? { word: id } : {},
    });
  }
  if (notifications.length) await LocalNotifications.schedule({ notifications });
}

/** Einschalten: fragt die Erlaubnis für Benachrichtigungen ab */
export async function enableReminders(hour: number): Promise<boolean> {
  if (!remindersAvailable) return false;
  let perm = await LocalNotifications.checkPermissions();
  if (perm.display !== 'granted') perm = await LocalNotifications.requestPermissions();
  const ok = perm.display === 'granted';
  updateSettings({ reminder: ok, reminderHour: hour });
  await scheduleReminders();
  return ok;
}

export function setupReminders() {
  if (!remindersAvailable) return;
  void LocalNotifications.addListener('localNotificationActionPerformed', (a) => {
    const id = a.notification.extra?.word as string | undefined;
    navigate(id && WORDS[id] ? `/word/${encodeURIComponent(id)}` : '/');
  });
  const refresh = () => void scheduleReminders().catch(() => undefined);
  refresh();
  void App.addListener('resume', refresh);
}
